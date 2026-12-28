"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const stripe_1 = __importDefault(require("stripe"));
const zod_1 = require("zod");
const auth_1 = require("../../middleware/auth");
const funding_model_1 = require("./funding.model");
const router = (0, express_1.Router)();
const FUNDING_CURRENCY = "usd";
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const checkoutSchema = zod_1.z.object({
    amount: zod_1.z.coerce
        .number()
        .finite()
        .positive("Amount must be greater than 0"),
});
const confirmSchema = zod_1.z.object({
    sessionId: zod_1.z.string().trim().min(1, "sessionId is required"),
});
let stripeClient = null;
let stripeKeyUsed = null;
function getStripeClient() {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key || !key.startsWith("sk_test_")) {
        return null;
    }
    if (!stripeClient || stripeKeyUsed !== key) {
        stripeClient = new stripe_1.default(key);
        stripeKeyUsed = key;
    }
    return stripeClient;
}
function getClientUrl() {
    const clientUrl = process.env.CLIENT_URL?.trim();
    return clientUrl ? clientUrl.replace(/\/+$/, "") : null;
}
function parsePositiveInt(value, fallback, max) {
    const parsed = typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
    let result = Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    if (max && result > max)
        result = max;
    return result;
}
// Authenticated funding list + paid total.
router.get("/", auth_1.requireAuth, async (req, res) => {
    try {
        const page = parsePositiveInt(req.query.page, 1);
        const limit = parsePositiveInt(req.query.limit, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
        const skip = (page - 1) * limit;
        const [rows, total, totalFunding] = await Promise.all([
            funding_model_1.Funding.find()
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            funding_model_1.Funding.countDocuments(),
            (0, funding_model_1.getTotalPaidFunding)(),
        ]);
        const donations = rows.map((row) => ({
            name: row.donorName,
            amount: row.amount,
            date: row.createdAt,
            currency: row.currency,
        }));
        return res.status(200).json({
            success: true,
            data: donations,
            totalFunding,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    }
    catch (error) {
        console.error("GET /api/funding failed:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to load funding records",
        });
    }
});
// Create a Stripe Checkout Session in test mode.
router.post("/checkout", auth_1.requireAuth, async (req, res) => {
    try {
        const parsed = checkoutSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: parsed.error.issues[0]?.message || "Invalid funding amount",
            });
        }
        const stripe = getStripeClient();
        if (!stripe) {
            return res.status(500).json({
                success: false,
                message: "Stripe funding is not configured. Add a test STRIPE_SECRET_KEY (sk_test_...) to the server .env.",
            });
        }
        const clientUrl = getClientUrl();
        if (!clientUrl) {
            return res.status(500).json({
                success: false,
                message: "Stripe funding is not configured. Add CLIENT_URL to the server .env.",
            });
        }
        const amount = Number(parsed.data.amount.toFixed(2));
        const unitAmount = Math.round(amount * 100);
        if (unitAmount < 1) {
            return res.status(400).json({
                success: false,
                message: "Amount must be greater than 0",
            });
        }
        const authUserId = req.authSession?.userId || req.userProfile?.authUserId;
        if (!authUserId) {
            return res
                .status(401)
                .json({ success: false, message: "Authentication required" });
        }
        const donorName = req.userProfile?.name?.trim() ||
            req.authSession?.name?.trim() ||
            "PulseBridge Donor";
        const donorEmail = (req.userProfile?.email ||
            req.authSession?.email ||
            "").toLowerCase();
        const session = await stripe.checkout.sessions.create({
            mode: "payment",
            customer_email: donorEmail || undefined,
            client_reference_id: authUserId,
            line_items: [
                {
                    quantity: 1,
                    price_data: {
                        currency: FUNDING_CURRENCY,
                        unit_amount: unitAmount,
                        product_data: {
                            name: "PulseBridge Funding Donation",
                        },
                    },
                },
            ],
            success_url: `${clientUrl}/dashboard/funding?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${clientUrl}/dashboard/funding?canceled=1`,
            metadata: {
                authUserId,
                donorName,
                donorEmail,
            },
        });
        return res.status(200).json({ success: true, url: session.url });
    }
    catch (error) {
        console.error("POST /api/funding/checkout failed:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to create Stripe checkout session",
        });
    }
});
// Confirm a completed Stripe Checkout Session and upsert idempotently.
router.post("/confirm", auth_1.requireAuth, async (req, res) => {
    try {
        const parsed = confirmSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: parsed.error.issues[0]?.message || "Invalid sessionId",
            });
        }
        const stripe = getStripeClient();
        if (!stripe) {
            return res.status(500).json({
                success: false,
                message: "Stripe funding is not configured. Add a test STRIPE_SECRET_KEY (sk_test_...) to the server .env.",
            });
        }
        const sessionId = parsed.data.sessionId;
        let session;
        try {
            session = await stripe.checkout.sessions.retrieve(sessionId);
        }
        catch (error) {
            console.error("Stripe session retrieval failed:", error);
            return res.status(400).json({
                success: false,
                message: "Unable to verify the Stripe checkout session",
            });
        }
        if (session.payment_status !== "paid") {
            return res.status(400).json({
                success: false,
                message: "Payment has not been completed for this checkout session",
            });
        }
        const currentAuthUserId = req.authSession?.userId || req.userProfile?.authUserId;
        if (!currentAuthUserId) {
            return res
                .status(401)
                .json({ success: false, message: "Authentication required" });
        }
        const sessionAuthUserId = session.metadata?.authUserId || session.client_reference_id;
        if (sessionAuthUserId !== currentAuthUserId) {
            return res.status(403).json({
                success: false,
                message: "This checkout session does not belong to your account",
            });
        }
        const amount = Number(session.amount_total ?? 0) / 100;
        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({
                success: false,
                message: "Stripe checkout session has an invalid amount",
            });
        }
        const donorName = session.metadata?.donorName?.trim() ||
            session.customer_details?.name?.trim() ||
            req.userProfile?.name?.trim() ||
            "PulseBridge Donor";
        const donorEmail = (session.metadata?.donorEmail ||
            session.customer_details?.email ||
            req.userProfile?.email ||
            req.authSession?.email ||
            "").toLowerCase();
        const currency = (session.currency || FUNDING_CURRENCY).toLowerCase();
        let funding;
        try {
            funding = await funding_model_1.Funding.findOneAndUpdate({ stripeSessionId: session.id }, {
                $setOnInsert: {
                    authUserId: currentAuthUserId,
                    donorName,
                    donorEmail,
                    amount,
                    currency,
                    stripeSessionId: session.id,
                },
                $set: { status: "paid" },
            }, {
                upsert: true,
                returnDocument: "after",
                setDefaultsOnInsert: true,
                runValidators: true,
            });
        }
        catch (error) {
            // Concurrent confirm calls (e.g. React Strict Mode/retries) can race on
            // the unique stripeSessionId index. Treat the existing row as success.
            if (error.code !== 11000)
                throw error;
            funding = await funding_model_1.Funding.findOne({ stripeSessionId: session.id });
        }
        if (!funding) {
            return res.status(500).json({
                success: false,
                message: "Failed to persist confirmed funding",
            });
        }
        return res.status(200).json({
            success: true,
            data: {
                name: funding.donorName,
                amount: funding.amount,
                date: funding.createdAt,
                currency: funding.currency,
            },
        });
    }
    catch (error) {
        console.error("POST /api/funding/confirm failed:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to confirm funding",
        });
    }
});
exports.default = router;

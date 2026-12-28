"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleChatbot = handleChatbot;
const chatbot_validation_1 = require("./chatbot.validation");
const chatbot_service_1 = require("./chatbot.service");
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateLimitBuckets = new Map();
function checkRateLimit(key) {
    const now = Date.now();
    if (rateLimitBuckets.size > 1000) {
        for (const [bucketKey, bucket] of rateLimitBuckets) {
            if (bucket.resetAt <= now) {
                rateLimitBuckets.delete(bucketKey);
            }
        }
    }
    const current = rateLimitBuckets.get(key);
    if (!current || current.resetAt <= now) {
        rateLimitBuckets.set(key, {
            count: 1,
            resetAt: now + RATE_LIMIT_WINDOW_MS,
        });
        return true;
    }
    if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
        return false;
    }
    current.count += 1;
    return true;
}
async function handleChatbot(req, res) {
    const rateLimitKey = req.user
        ? `user:${req.user.authUserId}`
        : `ip:${req.ip || req.socket.remoteAddress || "unknown"}`;
    if (!checkRateLimit(rateLimitKey)) {
        return res.status(429).json({
            success: false,
            message: "Too many chat requests. Please wait a moment and try again.",
        });
    }
    const parsed = chatbot_validation_1.chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message || "Invalid chatbot request",
            errors: parsed.error.flatten().fieldErrors,
        });
    }
    const { message, history = [], context = {} } = parsed.data;
    const auth = req.user
        ? {
            role: req.user.role,
            status: req.user.status,
            bloodGroup: req.userProfile?.bloodGroup,
            district: req.userProfile?.district,
        }
        : undefined;
    try {
        const result = await (0, chatbot_service_1.generateChatbotReply)({
            message,
            history,
            context,
            auth,
        });
        return res.status(200).json({
            success: true,
            reply: result.reply,
            suggestedLinks: result.suggestedLinks,
        });
    }
    catch (error) {
        console.error("POST /api/chatbot failed:", error);
        const fallbackLinks = [
            { label: "Browse blood requests", href: "/requests" },
            { label: "Find donors", href: "/find-donor" },
            {
                label: "Create donation request",
                href: "/dashboard/create-donation-request",
            },
        ];
        return res.status(200).json({
            success: true,
            reply: "I can help with blood-group compatibility, donation eligibility and cooldowns, and using PulseBridge (/requests, /find-donor, /dashboard/create-donation-request, and /dashboard/funding). Final medical clearance is always decided by hospital/blood-bank staff.",
            suggestedLinks: fallbackLinks,
        });
    }
}

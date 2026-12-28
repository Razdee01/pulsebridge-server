"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../../middleware/auth");
const rbac_1 = require("../../middleware/rbac");
const user_model_1 = require("../users/user.model");
const request_model_1 = require("../requests/request.model");
const funding_model_1 = require("../funding/funding.model");
const router = (0, express_1.Router)();
const STATUS_PATTERNS = {
    pending: /^pending$/i,
    inprogress: /^in[\s_-]*progress$/i,
    done: /^(done|fulfilled)$/i,
    canceled: /^cancell?ed$/i,
};
// Dashboard statistics for volunteers and admins.
router.get("/stats", auth_1.requireAuth, (0, rbac_1.requireRole)("volunteer", "admin"), async (_req, res) => {
    try {
        const [totalDonors, totalRequests, pending, inprogress, done, canceled, totalFunding,] = await Promise.all([
            user_model_1.UserProfile.countDocuments({ role: "donor" }),
            request_model_1.DonationRequest.countDocuments(),
            request_model_1.DonationRequest.countDocuments({ status: STATUS_PATTERNS.pending }),
            request_model_1.DonationRequest.countDocuments({
                status: STATUS_PATTERNS.inprogress,
            }),
            request_model_1.DonationRequest.countDocuments({ status: STATUS_PATTERNS.done }),
            request_model_1.DonationRequest.countDocuments({ status: STATUS_PATTERNS.canceled }),
            (0, funding_model_1.getTotalPaidFunding)(),
        ]);
        return res.status(200).json({
            success: true,
            data: {
                totalDonors,
                totalFunding,
                totalRequests,
                statusCounts: { pending, inprogress, done, canceled },
            },
        });
    }
    catch (error) {
        console.error("GET /api/dashboard/stats failed:", error);
        return res
            .status(500)
            .json({ success: false, message: "Failed to load dashboard stats" });
    }
});
exports.default = router;

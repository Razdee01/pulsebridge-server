"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const user_model_1 = require("../users/user.model");
const router = (0, express_1.Router)();
const PUBLIC_DONOR_FIELDS = "_id authUserId name bloodGroup district upazila phone avatar role status";
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function queryString(value) {
    return typeof value === "string" ? value.trim() : "";
}
// Public donor search: active donors only, filtered case-insensitively.
router.get("/", async (req, res) => {
    try {
        const filter = { status: "active" };
        const bloodGroup = queryString(req.query.bloodGroup);
        if (bloodGroup) {
            filter.bloodGroup = new RegExp(`^${escapeRegex(bloodGroup)}$`, "i");
        }
        const district = queryString(req.query.district);
        if (district) {
            filter.district = new RegExp(escapeRegex(district), "i");
        }
        const upazila = queryString(req.query.upazila);
        if (upazila) {
            filter.upazila = new RegExp(escapeRegex(upazila), "i");
        }
        const donors = await user_model_1.UserProfile.find(filter)
            .select(PUBLIC_DONOR_FIELDS)
            .sort({ createdAt: -1 })
            .lean();
        return res.status(200).json({ success: true, data: donors });
    }
    catch (error) {
        console.error("GET /api/donors failed:", error);
        return res
            .status(500)
            .json({ success: false, message: "Failed to search donors" });
    }
});
exports.default = router;

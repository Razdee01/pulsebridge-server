"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const mongoose_1 = __importDefault(require("mongoose"));
const zod_1 = require("zod");
const user_model_1 = require("../users/user.model");
const auth_1 = require("../../middleware/auth");
const rbac_1 = require("../../middleware/rbac");
const router = (0, express_1.Router)();
const USER_ROLES = ["donor", "volunteer", "admin"];
const USER_STATUSES = ["active", "blocked"];
const SAFE_USER_FIELDS = {
    _id: 1,
    name: 1,
    email: 1,
    role: 1,
    status: 1,
    bloodGroup: 1,
    district: 1,
    upazila: 1,
    phone: 1,
    avatar: 1,
    createdAt: 1,
    updatedAt: 1,
};
const updateRoleSchema = zod_1.z.object({
    role: zod_1.z.enum(["donor", "volunteer", "admin"]),
});
const updateStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(["active", "blocked"]),
});
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function errorResponse(res, status, message, code) {
    return res.status(status).json({ success: false, message, code, status });
}
function isSelf(req, target) {
    const profile = req.userProfile;
    const currentAuthUserId = req.authSession?.userId || profile?.authUserId;
    return Boolean((target._id && profile?._id && String(target._id) === String(profile._id)) ||
        (target.authUserId &&
            currentAuthUserId &&
            target.authUserId === currentAuthUserId));
}
router.use(auth_1.requireAuth, rbac_1.adminOnly);
// List users with optional search/role/status filters. Only safe profile
// fields are returned; no auth/account secrets are projected.
router.get("/users", async (req, res) => {
    try {
        const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
        const role = typeof req.query.role === "string"
            ? req.query.role.trim().toLowerCase()
            : "";
        const status = typeof req.query.status === "string"
            ? req.query.status.trim().toLowerCase()
            : "";
        const filter = {};
        if (role && role !== "all") {
            if (!USER_ROLES.includes(role)) {
                return errorResponse(res, 400, "Invalid role filter", "INVALID_ROLE");
            }
            filter.role = role;
        }
        if (status && status !== "all") {
            if (!USER_STATUSES.includes(status)) {
                return errorResponse(res, 400, "Invalid status filter", "INVALID_STATUS");
            }
            filter.status = status;
        }
        if (search) {
            const pattern = new RegExp(escapeRegex(search), "i");
            filter.$or = [{ name: pattern }, { email: pattern }];
        }
        const users = await user_model_1.UserProfile.find(filter)
            .select(SAFE_USER_FIELDS)
            .sort({ createdAt: -1 })
            .lean();
        return res.status(200).json({
            success: true,
            data: users,
            users,
            count: users.length,
        });
    }
    catch (error) {
        console.error("GET /api/admin/users failed:", error);
        return errorResponse(res, 500, "Failed to load users", "USERS_LOAD_FAILED");
    }
});
// Update a user's role. Self-demotion is blocked so no admin can lock
// themselves out of the admin dashboard.
router.patch("/users/:id/role", async (req, res) => {
    try {
        if (!mongoose_1.default.isValidObjectId(req.params.id)) {
            return errorResponse(res, 400, "Invalid user id", "INVALID_USER_ID");
        }
        const parsed = updateRoleSchema.safeParse(req.body);
        if (!parsed.success) {
            return errorResponse(res, 400, "Role must be one of: donor, volunteer, admin", "INVALID_ROLE");
        }
        const target = await user_model_1.UserProfile.findById(req.params.id).select("_id authUserId role");
        if (!target) {
            return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
        }
        if (isSelf(req, target) && parsed.data.role !== "admin") {
            return errorResponse(res, 409, "You cannot demote your own admin account", "SELF_DEMOTION_NOT_ALLOWED");
        }
        const updated = await user_model_1.UserProfile.findByIdAndUpdate(req.params.id, { $set: { role: parsed.data.role } }, { new: true, runValidators: true })
            .select(SAFE_USER_FIELDS)
            .lean();
        return res.status(200).json({
            success: true,
            data: updated,
            message: `User role updated to ${parsed.data.role}`,
        });
    }
    catch (error) {
        console.error("PATCH /api/admin/users/:id/role failed:", error);
        if (error instanceof mongoose_1.default.Error.CastError) {
            return errorResponse(res, 400, "Invalid user id", "INVALID_USER_ID");
        }
        return errorResponse(res, 500, "Failed to update user role", "USER_ROLE_UPDATE_FAILED");
    }
});
// Toggle a user's active/blocked status. Self-blocking is blocked.
router.patch("/users/:id/status", async (req, res) => {
    try {
        if (!mongoose_1.default.isValidObjectId(req.params.id)) {
            return errorResponse(res, 400, "Invalid user id", "INVALID_USER_ID");
        }
        const parsed = updateStatusSchema.safeParse(req.body);
        if (!parsed.success) {
            return errorResponse(res, 400, "Status must be either active or blocked", "INVALID_STATUS");
        }
        const target = await user_model_1.UserProfile.findById(req.params.id).select("_id authUserId status");
        if (!target) {
            return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
        }
        if (isSelf(req, target) && parsed.data.status === "blocked") {
            return errorResponse(res, 409, "You cannot block your own admin account", "SELF_BLOCK_NOT_ALLOWED");
        }
        const updated = await user_model_1.UserProfile.findByIdAndUpdate(req.params.id, { $set: { status: parsed.data.status } }, { new: true, runValidators: true })
            .select(SAFE_USER_FIELDS)
            .lean();
        return res.status(200).json({
            success: true,
            data: updated,
            message: `User status updated to ${parsed.data.status}`,
        });
    }
    catch (error) {
        console.error("PATCH /api/admin/users/:id/status failed:", error);
        if (error instanceof mongoose_1.default.Error.CastError) {
            return errorResponse(res, 400, "Invalid user id", "INVALID_USER_ID");
        }
        return errorResponse(res, 500, "Failed to update user status", "USER_STATUS_UPDATE_FAILED");
    }
});
exports.default = router;

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const mongoose_1 = __importDefault(require("mongoose"));
const zod_1 = require("zod");
const user_model_1 = require("./user.model");
const auth_1 = require("../../middleware/auth");
const rbac_1 = require("../../middleware/rbac");
const router = (0, express_1.Router)();
const syncProfileSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).optional(),
    bloodGroup: zod_1.z
        .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
        .optional(),
    district: zod_1.z.string().trim().optional(),
    upazila: zod_1.z.string().trim().optional(),
    phone: zod_1.z.string().trim().optional(),
    avatar: zod_1.z.string().trim().optional(),
    image: zod_1.z.string().trim().optional(),
});
const SAFE_ADMIN_LIST_FIELDS = {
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
// Current user profile
router.get("/me", auth_1.requireAuth, async (req, res) => {
    return res.status(200).json({ success: true, data: req.userProfile });
});
// Update current user's profile fields (client-editable fields only).
// Better Auth's user record (name/image) is synced by the frontend via
// authClient.updateUser after this succeeds so the session stays in sync.
router.patch("/me", auth_1.requireAuth, async (req, res) => {
    try {
        const parsed = syncProfileSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid profile data",
                errors: parsed.error.flatten().fieldErrors,
            });
        }
        const authUserId = req.authSession?.userId || req.userProfile?.authUserId;
        if (!authUserId) {
            return res
                .status(401)
                .json({ success: false, message: "Authentication required" });
        }
        const updates = {};
        for (const key of [
            "name",
            "bloodGroup",
            "district",
            "upazila",
            "phone",
        ]) {
            const value = parsed.data[key];
            if (value !== undefined)
                updates[key] = value;
        }
        const avatar = parsed.data.avatar ?? parsed.data.image;
        if (avatar !== undefined)
            updates.avatar = avatar;
        if (Object.keys(updates).length === 0) {
            return res
                .status(400)
                .json({ success: false, message: "No profile fields to update" });
        }
        const updated = await user_model_1.UserProfile.findOneAndUpdate({ authUserId }, { $set: updates }, { new: true, runValidators: true });
        if (!updated) {
            return res
                .status(404)
                .json({ success: false, message: "User profile not found" });
        }
        return res.status(200).json({ success: true, data: updated });
    }
    catch (error) {
        console.error("PATCH /api/users/me failed:", error);
        if (error instanceof mongoose_1.default.Error.ValidationError) {
            return res.status(400).json({
                success: false,
                message: "Invalid profile data",
                errors: Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [
                    field,
                    err.message,
                ])),
            });
        }
        return res
            .status(500)
            .json({ success: false, message: "Failed to update profile" });
    }
});
// Sync / update current user's profile fields after Better Auth sign-up
router.post("/sync", auth_1.requireAuth, async (req, res) => {
    try {
        const parsed = syncProfileSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid profile data",
                errors: parsed.error.flatten().fieldErrors,
            });
        }
        const profile = req.userProfile;
        const authUserId = req.authSession?.userId || profile.authUserId;
        const email = (req.authSession?.email || profile.email).toLowerCase();
        // Whitelist only syncable fields; never allow role/status from client.
        const setFields = {};
        for (const key of [
            "name",
            "bloodGroup",
            "district",
            "upazila",
            "phone",
        ]) {
            const value = parsed.data[key];
            if (value !== undefined)
                setFields[key] = value;
        }
        const avatar = parsed.data.avatar ?? parsed.data.image;
        if (avatar !== undefined)
            setFields.avatar = avatar;
        const setOnInsert = {
            authUserId,
            email,
            role: "donor",
            status: "active",
        };
        // Only supply name on insert when the client did not already set it;
        // having the same path in $set and $setOnInsert makes MongoDB fail with
        // "Updating the path 'name' would create a conflict at 'name'".
        if (setFields.name === undefined) {
            setOnInsert.name =
                req.authSession?.name?.trim() || email.split("@")[0] || "User";
        }
        const update = {
            $setOnInsert: setOnInsert,
        };
        if (Object.keys(setFields).length > 0) {
            update.$set = setFields;
        }
        const synced = await user_model_1.UserProfile.findOneAndUpdate({ authUserId }, update, {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        });
        return res.status(200).json({ success: true, data: synced });
    }
    catch (error) {
        console.error("POST /api/users/sync failed:", error);
        if (error instanceof mongoose_1.default.Error.ValidationError) {
            return res.status(400).json({
                success: false,
                message: "Invalid profile data",
                errors: Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [
                    field,
                    err.message,
                ])),
            });
        }
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Profile conflict: duplicate auth user or email",
            });
        }
        return res
            .status(500)
            .json({ success: false, message: "Failed to sync profile" });
    }
});
// Admin: list all users (safe fields only). Prefer /api/admin/users for filters.
router.get("/", auth_1.requireAuth, rbac_1.adminOnly, async (_req, res) => {
    try {
        const users = await user_model_1.UserProfile.find()
            .select(SAFE_ADMIN_LIST_FIELDS)
            .sort({ createdAt: -1 })
            .lean();
        return res.status(200).json({ success: true, data: users });
    }
    catch {
        return res
            .status(500)
            .json({ success: false, message: "Failed to load users" });
    }
});
exports.default = router;

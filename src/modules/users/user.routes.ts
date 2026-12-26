import { Router, Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { UserProfile } from "./user.model";
import { AuthRequest, requireAuth } from "../../middleware/auth";
import { requireRole } from "../../middleware/rbac";

const router = Router();

const syncProfileSchema = z.object({
  name: z.string().trim().min(1).optional(),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .optional(),
  district: z.string().trim().optional(),
  upazila: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  avatar: z.string().trim().optional(),
});

const adminUpdateUserSchema = z.object({
  role: z.enum(["donor", "volunteer", "admin"]).optional(),
  status: z.enum(["active", "blocked"]).optional(),
});

// Current user profile
router.get("/me", requireAuth, async (req: AuthRequest, res: Response) => {
  return res.status(200).json({ success: true, data: req.userProfile });
});

// Update current user's profile fields (client-editable fields only).
// Better Auth's user record (name/image) is synced by the frontend via
// authClient.updateUser after this succeeds so the session stays in sync.
router.patch("/me", requireAuth, async (req: AuthRequest, res: Response) => {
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

    const updates: Record<string, unknown> = {};
    for (const key of [
      "name",
      "bloodGroup",
      "district",
      "upazila",
      "phone",
      "avatar",
    ] as const) {
      const value = parsed.data[key];
      if (value !== undefined) updates[key] = value;
    }

    if (Object.keys(updates).length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "No profile fields to update" });
    }

    const updated = await UserProfile.findOneAndUpdate(
      { authUserId },
      { $set: updates },
      { new: true, runValidators: true },
    );

    if (!updated) {
      return res
        .status(404)
        .json({ success: false, message: "User profile not found" });
    }

    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error("PATCH /api/users/me failed:", error);

    if (error instanceof mongoose.Error.ValidationError) {
      return res.status(400).json({
        success: false,
        message: "Invalid profile data",
        errors: Object.fromEntries(
          Object.entries(error.errors).map(([field, err]) => [
            field,
            err.message,
          ]),
        ),
      });
    }

    return res
      .status(500)
      .json({ success: false, message: "Failed to update profile" });
  }
});

// Sync / update current user's profile fields after Better Auth sign-up
router.post("/sync", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = syncProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid profile data",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const profile = req.userProfile!;
    const authUserId = req.authSession?.userId || profile.authUserId;
    const email = (req.authSession?.email || profile.email).toLowerCase();

    // Whitelist only syncable fields; never allow role/status from client.
    const setFields: Record<string, unknown> = {};
    for (const key of [
      "name",
      "bloodGroup",
      "district",
      "upazila",
      "phone",
      "avatar",
    ] as const) {
      const value = parsed.data[key];
      if (value !== undefined) setFields[key] = value;
    }

    const setOnInsert: Record<string, unknown> = {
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

    const update: { $set?: Record<string, unknown>; $setOnInsert: Record<string, unknown> } = {
      $setOnInsert: setOnInsert,
    };
    if (Object.keys(setFields).length > 0) {
      update.$set = setFields;
    }

    const synced = await UserProfile.findOneAndUpdate(
      { authUserId },
      update,
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );

    return res.status(200).json({ success: true, data: synced });
  } catch (error) {
    console.error("POST /api/users/sync failed:", error);

    if (error instanceof mongoose.Error.ValidationError) {
      return res.status(400).json({
        success: false,
        message: "Invalid profile data",
        errors: Object.fromEntries(
          Object.entries(error.errors).map(([field, err]) => [
            field,
            err.message,
          ]),
        ),
      });
    }

    if ((error as { code?: number }).code === 11000) {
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

// Admin: list all users
router.get(
  "/",
  requireAuth,
  requireRole("admin"),
  async (_req, res: Response) => {
    try {
      const users = await UserProfile.find().sort({ createdAt: -1 });
      return res.status(200).json({ success: true, data: users });
    } catch {
      return res
        .status(500)
        .json({ success: false, message: "Failed to load users" });
    }
  },
);

// Admin: update role or active/blocked status
router.patch(
  "/:id/admin",
  requireAuth,
  requireRole("admin"),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = adminUpdateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid role/status update" });
      }

      const updated = await UserProfile.findByIdAndUpdate(
        req.params.id,
        parsed.data,
        {
          new: true,
          runValidators: true,
        },
      );

      if (!updated) {
        return res
          .status(404)
          .json({ success: false, message: "User profile not found" });
      }

      return res.status(200).json({ success: true, data: updated });
    } catch {
      return res
        .status(500)
        .json({ success: false, message: "Failed to update user" });
    }
  },
);

export default router;

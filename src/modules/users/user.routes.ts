import { Router, Response } from "express";
import { z } from "zod";
import { UserProfile } from "./user.model";
import { AuthRequest, requireAuth } from "../../middleware/auth";
import { requireRole } from "../../middleware/rbac";

const router = Router();

const syncProfileSchema = z.object({
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .optional(),
  district: z.string().trim().optional(),
  upazila: z.string().trim().optional(),
  avatar: z.string().trim().optional(),
  name: z.string().trim().min(1).optional(),
});

const adminUpdateUserSchema = z.object({
  role: z.enum(["donor", "volunteer", "admin"]).optional(),
  status: z.enum(["active", "blocked"]).optional(),
});

// Current user profile
router.get("/me", requireAuth, async (req: AuthRequest, res: Response) => {
  return res.status(200).json({ success: true, data: req.userProfile });
});

// Sync / update current user's profile fields after Better Auth sign-up
router.post("/sync", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = syncProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid profile data" });
    }

    const profile = req.userProfile!;
    Object.assign(profile, parsed.data);
    await profile.save();

    return res.status(200).json({ success: true, data: profile });
  } catch {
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

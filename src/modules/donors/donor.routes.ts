import { Router, Request, Response } from "express";
import { UserProfile } from "../users/user.model";

const router = Router();

const PUBLIC_DONOR_FIELDS =
  "_id authUserId name bloodGroup district upazila phone avatar role status";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function queryString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Public donor search: active donors only, filtered case-insensitively.
router.get("/", async (req: Request, res: Response) => {
  try {
    const filter: Record<string, unknown> = { status: "active" };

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

    const donors = await UserProfile.find(filter)
      .select(PUBLIC_DONOR_FIELDS)
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, data: donors });
  } catch (error) {
    console.error("GET /api/donors failed:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to search donors" });
  }
});

export default router;

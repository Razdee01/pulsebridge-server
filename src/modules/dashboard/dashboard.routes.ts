import { Router, Response } from "express";
import { AuthRequest, requireAuth } from "../../middleware/auth";
import { requireRole } from "../../middleware/rbac";
import { UserProfile } from "../users/user.model";
import { DonationRequest } from "../requests/request.model";
import { getTotalPaidFunding } from "../funding/funding.model";

const router = Router();

const STATUS_PATTERNS = {
  pending: /^pending$/i,
  inprogress: /^in[\s_-]*progress$/i,
  done: /^(done|fulfilled)$/i,
  canceled: /^cancell?ed$/i,
};

// Dashboard statistics for volunteers and admins.
router.get(
  "/stats",
  requireAuth,
  requireRole("volunteer", "admin"),
  async (_req: AuthRequest, res: Response) => {
    try {
      const [
        totalDonors,
        totalRequests,
        pending,
        inprogress,
        done,
        canceled,
        totalFunding,
      ] = await Promise.all([
        UserProfile.countDocuments({ role: "donor" }),
        DonationRequest.countDocuments(),
        DonationRequest.countDocuments({ status: STATUS_PATTERNS.pending }),
        DonationRequest.countDocuments({
          status: STATUS_PATTERNS.inprogress,
        }),
        DonationRequest.countDocuments({ status: STATUS_PATTERNS.done }),
        DonationRequest.countDocuments({ status: STATUS_PATTERNS.canceled }),
        getTotalPaidFunding(),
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
    } catch (error) {
      console.error("GET /api/dashboard/stats failed:", error);
      return res
        .status(500)
        .json({ success: false, message: "Failed to load dashboard stats" });
    }
  },
);

export default router;

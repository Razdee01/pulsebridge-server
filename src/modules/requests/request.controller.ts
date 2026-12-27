import { Response } from "express";
import mongoose from "mongoose";
import { DonationRequest, RequestStatus } from "./request.model";
import { createRequestSchema, updateStatusSchema } from "./request.validation";
import { AuthRequest } from "../../middleware/auth";

const ALLOWED_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  pending: ["inprogress", "canceled"],
  inprogress: ["done", "canceled"],
  done: [],
  canceled: [],
};

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const VALID_BLOOD_GROUPS = new Set([
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
]);
const VALID_STATUSES = new Set<RequestStatus>([
  "pending",
  "inprogress",
  "done",
  "canceled",
]);
const STATUS_ALIASES: Record<string, RequestStatus> = {
  in_progress: "inprogress",
  fulfilled: "done",
  cancelled: "canceled",
};

function parsePositiveInt(
  value: unknown,
  fallback: number,
  max?: number,
): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number.parseInt(typeof raw === "string" ? raw : "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return max ? Math.min(parsed, max) : parsed;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function getPublicRequests(_req: AuthRequest, res: Response) {
  try {
    const requests = await DonationRequest.find({ status: "pending" }).sort({
      createdAt: -1,
    });
    return res.status(200).json({ success: true, data: requests });
  } catch {
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch public requests" });
  }
}

export async function getRequests(req: AuthRequest, res: Response) {
  try {
    const page = parsePositiveInt(req.query.page, 1);
    const limit = parsePositiveInt(
      req.query.limit,
      DEFAULT_PAGE_SIZE,
      MAX_PAGE_SIZE,
    );
    const filter: Record<string, unknown> = {};

    const bloodGroup =
      typeof req.query.bloodGroup === "string"
        ? req.query.bloodGroup.trim()
        : "";
    if (bloodGroup && bloodGroup !== "ALL") {
      if (!VALID_BLOOD_GROUPS.has(bloodGroup)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid bloodGroup filter" });
      }
      filter.bloodGroup = bloodGroup;
    }

    const rawStatus =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    if (rawStatus && rawStatus !== "ALL") {
      const status = STATUS_ALIASES[rawStatus] ?? rawStatus;
      if (!VALID_STATUSES.has(status as RequestStatus)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid status filter" });
      }
      filter.status = status;
    }

    const location =
      typeof req.query.district === "string"
        ? req.query.district.trim()
        : "";
    if (location) {
      const pattern = new RegExp(escapeRegex(location), "i");
      filter.$or = [
        { district: pattern },
        { upazila: pattern },
        { hospitalName: pattern },
      ];
    }
    const mine = req.query.mine === "true";
    if (mine) {
      const profile = req.userProfile;
      const authUserId = req.authSession?.userId || profile?.authUserId;

      if (!profile?._id && !authUserId) {
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });
      }

      const ownerOr = [
        ...(profile?._id ? [{ requesterProfileId: profile._id }] : []),
        ...(authUserId ? [{ requesterAuthUserId: authUserId }] : []),
      ];

      if (filter.$or) {
        filter.$and = [
          { $or: filter.$or as Record<string, unknown>[] },
          { $or: ownerOr },
        ];
        delete filter.$or;
      } else {
        filter.$or = ownerOr;
      }
    }
    const skip = (page - 1) * limit;
    const [requests, total] = await Promise.all([
      DonationRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      DonationRequest.countDocuments(filter),
    ]);
    const totalPages = Math.ceil(total / limit);

    return res.status(200).json({
      success: true,
      requests,
      data: requests,
      pagination: { page, limit, total, totalPages },
    });
  } catch (error) {
    console.error("GET /api/requests failed:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch requests" });
  }
}

export async function getRequestById(req: AuthRequest, res: Response) {
  try {
    const requestDoc = await DonationRequest.findById(req.params.id);
    if (!requestDoc) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found" });
    }

    return res.status(200).json({ success: true, data: requestDoc });
  } catch (error) {
    if (error instanceof mongoose.Error.CastError) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid request id" });
    }

    console.error("GET /api/requests/:id failed:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch request" });
  }
}

export async function createRequest(req: AuthRequest, res: Response) {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const profile = req.userProfile;
    const requesterAuthUserId =
      req.authSession?.userId || profile?.authUserId;

    if (!profile || !requesterAuthUserId) {
      return res
        .status(401)
        .json({ success: false, message: "Authentication required" });
    }

    const created = await DonationRequest.create({
      ...parsed.data,
      requesterProfileId: profile._id,
      requesterAuthUserId,
      status: "pending",
    });

    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    console.error("POST /api/requests failed:", error);

    if (error instanceof mongoose.Error.ValidationError) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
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
      .json({ success: false, message: "Failed to create donation request" });
  }
}

export async function commitToRequest(req: AuthRequest, res: Response) {
  try {
    const requestDoc = await DonationRequest.findById(req.params.id);
    if (!requestDoc) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found" });
    }

    if (requestDoc.status !== "pending") {
      return res.status(409).json({
        success: false,
        message: `Cannot commit to a request in '${requestDoc.status}' state`,
      });
    }

    const profile = req.userProfile!;
    requestDoc.status = "inprogress";
    requestDoc.donorProfileId = profile._id;
    requestDoc.donorName = profile.name;
    requestDoc.donorEmail = profile.email;
    await requestDoc.save();

    return res.status(200).json({ success: true, data: requestDoc });
  } catch {
    return res
      .status(500)
      .json({
        success: false,
        message: "Failed to update donation commitment",
      });
  }
}

export async function updateRequestStatus(req: AuthRequest, res: Response) {
  try {
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid status payload" });
    }

    const requestDoc = await DonationRequest.findById(req.params.id);
    if (!requestDoc) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found" });
    }

    const profile = req.userProfile!;
    const isOwner = requestDoc.requesterAuthUserId === profile.authUserId;
    const isStaff = profile.role === "admin" || profile.role === "volunteer";

    if (!isOwner && !isStaff) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized to update status" });
    }

    const nextStatus = parsed.data.status;
    if (
      !ALLOWED_TRANSITIONS[requestDoc.status].includes(nextStatus) &&
      profile.role !== "admin"
    ) {
      return res.status(400).json({
        success: false,
        message: `Invalid transition from '${requestDoc.status}' to '${nextStatus}'`,
      });
    }

    requestDoc.status = nextStatus;
    await requestDoc.save();

    return res.status(200).json({ success: true, data: requestDoc });
  } catch {
    return res
      .status(500)
      .json({ success: false, message: "Failed to update request status" });
  }
}

export async function deleteRequest(req: AuthRequest, res: Response) {
  try {
    const requestDoc = await DonationRequest.findById(req.params.id);
    if (!requestDoc) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found" });
    }

    const profile = req.userProfile!;
    const isOwner = requestDoc.requesterAuthUserId === profile.authUserId;
    if (!isOwner && profile.role !== "admin") {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized to delete request" });
    }

    await requestDoc.deleteOne();
    return res.status(200).json({ success: true, message: "Request deleted" });
  } catch {
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete request" });
  }
}

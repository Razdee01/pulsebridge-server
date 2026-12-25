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

export async function getRequests(_req: AuthRequest, res: Response) {
  try {
    const requests = await DonationRequest.find().sort({ createdAt: -1 });
    return res.status(200).json({ success: true, data: requests });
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

    const profile = req.userProfile!;
    const created = await DonationRequest.create({
      ...parsed.data,
      requesterProfileId: profile._id,
      requesterAuthUserId: profile.authUserId,
      status: "pending",
    });

    return res.status(201).json({ success: true, data: created });
  } catch {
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

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPublicRequests = getPublicRequests;
exports.getRequests = getRequests;
exports.getRequestById = getRequestById;
exports.createRequest = createRequest;
exports.updateRequest = updateRequest;
exports.commitToRequest = commitToRequest;
exports.updateRequestStatus = updateRequestStatus;
exports.deleteRequest = deleteRequest;
const mongoose_1 = __importDefault(require("mongoose"));
const request_model_1 = require("./request.model");
const request_validation_1 = require("./request.validation");
const user_model_1 = require("../users/user.model");
const ALLOWED_TRANSITIONS = {
    pending: ["inprogress", "done", "canceled"],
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
const STATUS_FILTER_PATTERNS = {
    pending: /^pending$/i,
    inprogress: /^in[\s_-]*progress$/i,
    done: /^(done|fulfilled)$/i,
    canceled: /^cancell?ed$/i,
};
function parsePositiveInt(value, fallback, max) {
    const raw = Array.isArray(value) ? value[0] : value;
    const parsed = Number.parseInt(typeof raw === "string" ? raw : "", 10);
    if (!Number.isFinite(parsed) || parsed < 1)
        return fallback;
    return max ? Math.min(parsed, max) : parsed;
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
async function getPublicRequests(_req, res) {
    try {
        const requests = await request_model_1.DonationRequest.find({ status: "pending" }).sort({
            createdAt: -1,
        });
        return res.status(200).json({ success: true, data: requests });
    }
    catch {
        return res
            .status(500)
            .json({ success: false, message: "Failed to fetch public requests" });
    }
}
async function getRequests(req, res) {
    try {
        const page = parsePositiveInt(req.query.page, 1);
        const limit = parsePositiveInt(req.query.limit, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
        const filter = {};
        const bloodGroup = typeof req.query.bloodGroup === "string"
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
        const rawStatus = typeof req.query.status === "string" ? req.query.status.trim() : "";
        if (rawStatus && rawStatus.toUpperCase() !== "ALL") {
            const status = (0, request_validation_1.normalizeRequestStatus)(rawStatus);
            if (!status) {
                return res
                    .status(400)
                    .json({ success: false, message: "Invalid status filter" });
            }
            filter.status = STATUS_FILTER_PATTERNS[status];
        }
        const location = typeof req.query.district === "string"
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
                    { $or: filter.$or },
                    { $or: ownerOr },
                ];
                delete filter.$or;
            }
            else {
                filter.$or = ownerOr;
            }
        }
        const skip = (page - 1) * limit;
        const [requests, total] = await Promise.all([
            request_model_1.DonationRequest.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit),
            request_model_1.DonationRequest.countDocuments(filter),
        ]);
        const totalPages = Math.ceil(total / limit);
        const profileIdSet = new Set();
        for (const request of requests) {
            if (request.requesterProfileId) {
                profileIdSet.add(String(request.requesterProfileId));
            }
            if (request.donorProfileId) {
                profileIdSet.add(String(request.donorProfileId));
            }
        }
        const relatedProfiles = profileIdSet.size
            ? await user_model_1.UserProfile.find({ _id: { $in: Array.from(profileIdSet) } })
                .select("_id name email")
                .lean()
            : [];
        const profileById = new Map(relatedProfiles.map((profile) => [
            String(profile._id),
            { name: profile.name, email: profile.email },
        ]));
        const enrichedRequests = requests.map((request) => {
            const plain = request.toObject();
            const requester = plain.requesterProfileId
                ? profileById.get(String(plain.requesterProfileId))
                : undefined;
            const donor = plain.donorProfileId
                ? profileById.get(String(plain.donorProfileId))
                : undefined;
            return {
                ...plain,
                requesterName: requester?.name ?? plain.requesterName ?? null,
                requesterEmail: requester?.email ?? plain.requesterEmail ?? null,
                donorName: donor?.name ?? plain.donorName ?? null,
                donorEmail: donor?.email ?? plain.donorEmail ?? null,
            };
        });
        return res.status(200).json({
            success: true,
            requests: enrichedRequests,
            data: enrichedRequests,
            pagination: { page, limit, total, totalPages },
        });
    }
    catch (error) {
        console.error("GET /api/requests failed:", error);
        return res
            .status(500)
            .json({ success: false, message: "Failed to fetch requests" });
    }
}
async function getRequestById(req, res) {
    try {
        const requestDoc = await request_model_1.DonationRequest.findById(req.params.id);
        if (!requestDoc) {
            return res
                .status(404)
                .json({ success: false, message: "Request not found" });
        }
        const profileIds = [requestDoc.requesterProfileId, requestDoc.donorProfileId]
            .filter(Boolean)
            .map(String);
        const relatedProfiles = profileIds.length
            ? await user_model_1.UserProfile.find({ _id: { $in: profileIds } })
                .select("_id name email")
                .lean()
            : [];
        const profileById = new Map(relatedProfiles.map((profile) => [
            String(profile._id),
            { name: profile.name, email: profile.email },
        ]));
        const plain = requestDoc.toObject();
        const requester = plain.requesterProfileId
            ? profileById.get(String(plain.requesterProfileId))
            : undefined;
        const donor = plain.donorProfileId
            ? profileById.get(String(plain.donorProfileId))
            : undefined;
        return res.status(200).json({
            success: true,
            data: {
                ...plain,
                requesterName: requester?.name ?? plain.requesterName ?? null,
                requesterEmail: requester?.email ?? plain.requesterEmail ?? null,
                donorName: donor?.name ?? plain.donorName ?? null,
                donorEmail: donor?.email ?? plain.donorEmail ?? null,
            },
        });
    }
    catch (error) {
        if (error instanceof mongoose_1.default.Error.CastError) {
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
async function createRequest(req, res) {
    try {
        const parsed = request_validation_1.createRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: parsed.error.flatten().fieldErrors,
            });
        }
        const profile = req.userProfile;
        const requesterAuthUserId = req.authSession?.userId || profile?.authUserId;
        if (!profile || !requesterAuthUserId) {
            return res
                .status(401)
                .json({ success: false, message: "Authentication required" });
        }
        const created = await request_model_1.DonationRequest.create({
            ...parsed.data,
            requesterProfileId: profile._id,
            requesterAuthUserId,
            requesterName: profile.name,
            requesterEmail: profile.email,
            status: "pending",
        });
        return res.status(201).json({ success: true, data: created });
    }
    catch (error) {
        console.error("POST /api/requests failed:", error);
        if (error instanceof mongoose_1.default.Error.ValidationError) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [
                    field,
                    err.message,
                ])),
            });
        }
        return res
            .status(500)
            .json({ success: false, message: "Failed to create donation request" });
    }
}
async function updateRequest(req, res) {
    try {
        if (!mongoose_1.default.isValidObjectId(req.params.id)) {
            return res
                .status(400)
                .json({ success: false, message: "Invalid request id" });
        }
        const parsed = request_validation_1.updateRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: parsed.error.flatten().fieldErrors,
            });
        }
        const requestDoc = await request_model_1.DonationRequest.findById(req.params.id);
        if (!requestDoc) {
            return res
                .status(404)
                .json({ success: false, message: "Request not found" });
        }
        const profile = req.userProfile;
        if (!profile) {
            return res
                .status(401)
                .json({ success: false, message: "Authentication required" });
        }
        const isOwner = (requestDoc.requesterProfileId &&
            String(requestDoc.requesterProfileId) === String(profile._id)) ||
            Boolean(requestDoc.requesterAuthUserId &&
                (requestDoc.requesterAuthUserId === profile.authUserId ||
                    requestDoc.requesterAuthUserId === req.authSession?.userId));
        if (!isOwner && profile.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Not authorized to edit this request",
            });
        }
        const updated = await request_model_1.DonationRequest.findByIdAndUpdate(req.params.id, { $set: { ...parsed.data } }, { new: true, runValidators: true });
        return res.status(200).json({ success: true, data: updated });
    }
    catch (error) {
        console.error("PATCH /api/requests/:id failed:", error);
        if (error instanceof mongoose_1.default.Error.ValidationError) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [
                    field,
                    err.message,
                ])),
            });
        }
        return res
            .status(500)
            .json({ success: false, message: "Failed to update request" });
    }
}
async function commitToRequest(req, res) {
    try {
        const requestDoc = await request_model_1.DonationRequest.findById(req.params.id);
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
        const profile = req.userProfile;
        requestDoc.status = "inprogress";
        requestDoc.donorProfileId = profile._id;
        requestDoc.donorName = profile.name;
        requestDoc.donorEmail = profile.email;
        await requestDoc.save();
        return res.status(200).json({ success: true, data: requestDoc });
    }
    catch {
        return res
            .status(500)
            .json({
            success: false,
            message: "Failed to update donation commitment",
        });
    }
}
async function updateRequestStatus(req, res) {
    try {
        if (!mongoose_1.default.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request id",
                code: "INVALID_REQUEST_ID",
                status: 400,
            });
        }
        const parsed = request_validation_1.updateStatusSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid status payload",
                code: "INVALID_STATUS_PAYLOAD",
                status: 400,
            });
        }
        const requestDoc = await request_model_1.DonationRequest.findById(req.params.id);
        if (!requestDoc) {
            return res.status(404).json({
                success: false,
                message: "Request not found",
                code: "REQUEST_NOT_FOUND",
                status: 404,
            });
        }
        const profile = req.userProfile;
        if (!profile) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
                code: "AUTH_REQUIRED",
                status: 401,
            });
        }
        const isPrivileged = profile.role === "admin" || profile.role === "volunteer";
        const isOwner = (requestDoc.requesterProfileId &&
            String(requestDoc.requesterProfileId) === String(profile._id)) ||
            Boolean(requestDoc.requesterAuthUserId &&
                (requestDoc.requesterAuthUserId === profile.authUserId ||
                    requestDoc.requesterAuthUserId === req.authSession?.userId));
        if (!isPrivileged && !isOwner) {
            return res.status(403).json({
                success: false,
                message: "Not authorized to update this request",
                code: "FORBIDDEN",
                status: 403,
            });
        }
        const nextStatus = parsed.data.status;
        const currentStatus = (0, request_validation_1.normalizeRequestStatus)(requestDoc.status);
        if (profile.role !== "admin" &&
            (!currentStatus ||
                !ALLOWED_TRANSITIONS[currentStatus].includes(nextStatus))) {
            return res.status(409).json({
                success: false,
                message: currentStatus
                    ? `Invalid transition from '${currentStatus}' to '${nextStatus}'`
                    : `Cannot update request from unsupported status '${requestDoc.status}'`,
                code: "INVALID_STATUS_TRANSITION",
                status: 409,
            });
        }
        // Update only status and skip full-document validation so legacy seed
        // documents missing newer required fields can still be transitioned.
        const updated = await request_model_1.DonationRequest.findByIdAndUpdate(req.params.id, { $set: { status: nextStatus } }, { new: true, runValidators: false });
        if (!updated) {
            return res.status(404).json({
                success: false,
                message: "Request not found",
                code: "REQUEST_NOT_FOUND",
                status: 404,
            });
        }
        return res.status(200).json({ success: true, data: updated });
    }
    catch (error) {
        console.error("PATCH /api/requests/:id/status failed:", error);
        if (error instanceof mongoose_1.default.Error.CastError) {
            return res.status(400).json({
                success: false,
                message: "Invalid request id",
                code: "INVALID_REQUEST_ID",
                status: 400,
            });
        }
        if (error instanceof mongoose_1.default.Error.ValidationError) {
            return res.status(400).json({
                success: false,
                message: error.message,
                code: "VALIDATION_ERROR",
                status: 400,
            });
        }
        return res.status(500).json({
            success: false,
            message: "Failed to update request status",
            code: "STATUS_UPDATE_FAILED",
            status: 500,
        });
    }
}
async function deleteRequest(req, res) {
    try {
        if (!mongoose_1.default.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request id",
                code: "INVALID_REQUEST_ID",
                status: 400,
            });
        }
        const requestDoc = await request_model_1.DonationRequest.findById(req.params.id);
        if (!requestDoc) {
            return res.status(404).json({
                success: false,
                message: "Request not found",
                code: "REQUEST_NOT_FOUND",
                status: 404,
            });
        }
        const profile = req.userProfile;
        if (!profile) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
                code: "AUTH_REQUIRED",
                status: 401,
            });
        }
        const isOwner = (requestDoc.requesterProfileId &&
            String(requestDoc.requesterProfileId) === String(profile._id)) ||
            Boolean(requestDoc.requesterAuthUserId &&
                (requestDoc.requesterAuthUserId === profile.authUserId ||
                    requestDoc.requesterAuthUserId === req.authSession?.userId));
        if (!isOwner && profile.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Not authorized to delete request",
                code: "FORBIDDEN",
                status: 403,
            });
        }
        await requestDoc.deleteOne();
        return res.status(200).json({ success: true, message: "Request deleted" });
    }
    catch (error) {
        console.error("DELETE /api/requests/:id failed:", error);
        if (error instanceof mongoose_1.default.Error.CastError) {
            return res.status(400).json({
                success: false,
                message: "Invalid request id",
                code: "INVALID_REQUEST_ID",
                status: 400,
            });
        }
        return res.status(500).json({
            success: false,
            message: "Failed to delete request",
            code: "DELETE_FAILED",
            status: 500,
        });
    }
}

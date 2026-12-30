"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateStatusSchema = exports.updateRequestSchema = exports.createRequestSchema = void 0;
exports.normalizeRequestStatus = normalizeRequestStatus;
const zod_1 = require("zod");
const REQUEST_STATUSES = ["pending", "inprogress", "done", "canceled"];
const STATUS_ALIASES = {
    pending: "pending",
    inprogress: "inprogress",
    in_progress: "inprogress",
    done: "done",
    fulfilled: "done",
    canceled: "canceled",
    cancelled: "canceled",
};
function normalizeRequestStatus(value) {
    if (typeof value !== "string")
        return null;
    const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
    return STATUS_ALIASES[key] ?? null;
}
exports.createRequestSchema = zod_1.z
    .object({
    recipientName: zod_1.z
        .string()
        .trim()
        .min(2, "Recipient name is required"),
    hospitalName: zod_1.z.string().trim().min(2, "Hospital name is required"),
    addressLine: zod_1.z.string().trim().optional(),
    district: zod_1.z.string().trim().min(2, "District is required"),
    upazila: zod_1.z.string().trim().optional(),
    bloodGroup: zod_1.z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
    donationDate: zod_1.z.string().trim().min(4, "Donation date is required"),
    donationTime: zod_1.z.string().trim().min(2, "Donation time is required"),
    contactPhone: zod_1.z.string().trim().optional(),
    notes: zod_1.z.string().trim().optional(),
    message: zod_1.z.string().trim().optional(),
})
    .refine((data) => (data.notes || data.message || "").trim().length >= 5, {
    message: "Please include brief clinical/dispatch details",
    path: ["notes"],
});
exports.updateRequestSchema = exports.createRequestSchema;
exports.updateStatusSchema = zod_1.z.object({
    status: zod_1.z.preprocess((value) => normalizeRequestStatus(value) ?? value, zod_1.z.enum(REQUEST_STATUSES)),
});

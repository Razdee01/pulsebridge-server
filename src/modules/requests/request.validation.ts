import { z } from "zod";
import type { RequestStatus } from "./request.model";

const REQUEST_STATUSES = ["pending", "inprogress", "done", "canceled"] as const;

const STATUS_ALIASES: Record<string, RequestStatus> = {
  pending: "pending",
  inprogress: "inprogress",
  in_progress: "inprogress",
  done: "done",
  fulfilled: "done",
  canceled: "canceled",
  cancelled: "canceled",
};

export function normalizeRequestStatus(value: unknown): RequestStatus | null {
  if (typeof value !== "string") return null;

  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return STATUS_ALIASES[key] ?? null;
}

export const createRequestSchema = z
  .object({
    recipientName: z
      .string()
      .trim()
      .min(2, "Recipient name is required"),
    hospitalName: z.string().trim().min(2, "Hospital name is required"),
    addressLine: z.string().trim().optional(),
    district: z.string().trim().min(2, "District is required"),
    upazila: z.string().trim().optional(),
    bloodGroup: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
    donationDate: z.string().trim().min(4, "Donation date is required"),
    donationTime: z.string().trim().min(2, "Donation time is required"),
    contactPhone: z.string().trim().optional(),
    notes: z.string().trim().optional(),
    message: z.string().trim().optional(),
  })
  .refine(
    (data) => (data.notes || data.message || "").trim().length >= 5,
    {
      message: "Please include brief clinical/dispatch details",
      path: ["notes"],
    },
  );

export const updateRequestSchema = createRequestSchema;

export const updateStatusSchema = z.object({
  status: z.preprocess(
    (value) => normalizeRequestStatus(value) ?? value,
    z.enum(REQUEST_STATUSES),
  ),
});





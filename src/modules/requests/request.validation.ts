import { z } from "zod";

export const createRequestSchema = z
  .object({
    recipientName: z
      .string()
      .trim()
      .min(2, "Recipient name is required"),
    hospitalName: z.string().trim().min(2, "Hospital name is required"),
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

export const updateStatusSchema = z.object({
  status: z.enum(["pending", "inprogress", "done", "canceled"]),
});





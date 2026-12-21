import { z } from "zod";

export const createRequestSchema = z.object({
  recipientName: z.string().min(2, "Recipient name is required"),
  hospitalName: z.string().min(2, "Hospital name is required"),
  district: z.string().min(2, "District is required"),
  upazila: z.string().min(2, "Upazila is required"),
  bloodGroup: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
  donationDate: z.string().min(4, "Donation date is required"),
  donationTime: z.string().min(2, "Donation time is required"),
  message: z.string().min(5, "Please include brief clinical/dispatch details"),
});

export const updateStatusSchema = z.object({
  status: z.enum(["pending", "inprogress", "done", "canceled"]),
});





import mongoose, { Schema, Document, Types } from "mongoose";

export type BloodGroup =
  | "A+"
  | "A-"
  | "B+"
  | "B-"
  | "AB+"
  | "AB-"
  | "O+"
  | "O-";
export type RequestStatus = "pending" | "inprogress" | "done" | "canceled"

export interface IDonationRequest extends Document {
  requesterProfileId: Types.ObjectId;
  requesterAuthUserId: string;
  requesterName?: string;
  requesterEmail?: string;
  recipientName: string;
  hospitalName: string;
  addressLine?: string;
  district: string;
  upazila?: string;
  bloodGroup: BloodGroup;
  donationDate: string;
  donationTime: string;
  contactPhone?: string;
  notes?: string;
  message?: string;
  status: RequestStatus;
  donorProfileId?: Types.ObjectId;
  donorName?: string;
  donorEmail?: string;
  createdAt: Date;
  updatedAt: Date;
}

const donationRequestSchema = new Schema<IDonationRequest>(
  {
    requesterProfileId: {
      type: Schema.Types.ObjectId,
      ref: "UserProfile",
      required: true,
      index: true,
    },
    requesterAuthUserId: { type: String, required: true, index: true },
    requesterName: { type: String, trim: true },
    requesterEmail: { type: String, lowercase: true, trim: true },
    recipientName: { type: String, required: true, trim: true },
    hospitalName: { type: String, required: true, trim: true },
    addressLine: { type: String, trim: true },
    district: { type: String, required: true, trim: true },
    upazila: { type: String, trim: true },
    bloodGroup: {
      type: String,
      enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
      required: true,
    },
    donationDate: { type: String, required: true, trim: true },
    donationTime: { type: String, required: true, trim: true },
    contactPhone: { type: String, trim: true },
    notes: { type: String, trim: true },
    message: { type: String, trim: true },
    status: {
      type: String,
      enum: ["pending", "inprogress", "done", "canceled"],
      default: "pending",
      index: true,
    },
    donorProfileId: { type: Schema.Types.ObjectId, ref: "UserProfile" },
    donorName: { type: String, trim: true },
    donorEmail: { type: String, lowercase: true, trim: true },
  },
  { timestamps: true, collection: "donationrequests" },
);

export const DonationRequest = mongoose.model<IDonationRequest>(
  "DonationRequest",
  donationRequestSchema,
);

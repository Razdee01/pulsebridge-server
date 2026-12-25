import mongoose, { Schema, Document } from "mongoose";

export type UserRole = "donor" | "volunteer" | "admin";
export type UserStatus = "active" | "blocked";
export type BloodGroup =
  | "A+"
  | "A-"
  | "B+"
  | "B-"
  | "AB+"
  | "AB-"
  | "O+"
  | "O-";

export interface IUserProfile extends Document {
  authUserId: string;
  name: string;
  email: string;
  bloodGroup?: BloodGroup;
  district?: string;
  upazila?: string;
  phone?: string;
  avatar?: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

const userProfileSchema = new Schema<IUserProfile>(
  {
    authUserId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    bloodGroup: {
      type: String,
      enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
    },
    district: { type: String, trim: true },
    upazila: { type: String, trim: true },
    phone: { type: String, trim: true },
    avatar: { type: String, default: "" },
    role: {
      type: String,
      enum: ["donor", "volunteer", "admin"],
      default: "donor",
    },
    status: {
      type: String,
      enum: ["active", "blocked"],
      default: "active",
    },
  },
  { timestamps: true, collection: "userprofiles" },
);

export const UserProfile = mongoose.model<IUserProfile>(
  "UserProfile",
  userProfileSchema,
);

import mongoose, { Document, Schema } from "mongoose";

export type FundingStatus = "paid" | "pending";

export interface IFunding extends Document {
  authUserId: string;
  donorName: string;
  donorEmail: string;
  amount: number;
  currency: string;
  stripeSessionId: string;
  status: FundingStatus;
  createdAt: Date;
  updatedAt: Date;
}

const fundingSchema = new Schema<IFunding>(
  {
    authUserId: { type: String, required: true, index: true, trim: true },
    donorName: { type: String, required: true, trim: true },
    donorEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      validate: {
        validator: (value: number) =>
          typeof value === "number" && Number.isFinite(value) && value > 0,
        message: "Amount must be greater than 0",
      },
    },
    currency: {
      type: String,
      required: true,
      enum: ["usd", "bdt"],
      default: "usd",
      lowercase: true,
      trim: true,
    },
    stripeSessionId: {
      type: String,
      required: true,
      unique: true,
      sparse: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["paid", "pending"],
      default: "pending",
      index: true,
    },
  },
  { timestamps: true, collection: "fundings" },
);

export const Funding = mongoose.model<IFunding>("Funding", fundingSchema);

export async function getTotalPaidFunding(): Promise<number> {
  const rows = await Funding.aggregate<{ total: number }>([
    { $match: { status: "paid" } },
    {
      $group: {
        _id: null,
        total: { $sum: "$amount" },
      },
    },
  ]);

  const total = Number(rows[0]?.total ?? 0);
  return Number.isFinite(total) ? Math.round(total * 100) / 100 : 0;
}

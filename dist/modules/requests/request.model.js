"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DonationRequest = void 0;
const mongoose_1 = __importStar(require("mongoose"));
const donationRequestSchema = new mongoose_1.Schema({
    requesterProfileId: {
        type: mongoose_1.Schema.Types.ObjectId,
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
    donorProfileId: { type: mongoose_1.Schema.Types.ObjectId, ref: "UserProfile" },
    donorName: { type: String, trim: true },
    donorEmail: { type: String, lowercase: true, trim: true },
}, { timestamps: true, collection: "donationrequests" });
exports.DonationRequest = mongoose_1.default.model("DonationRequest", donationRequestSchema);

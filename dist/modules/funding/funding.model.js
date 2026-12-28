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
exports.Funding = void 0;
exports.getTotalPaidFunding = getTotalPaidFunding;
const mongoose_1 = __importStar(require("mongoose"));
const fundingSchema = new mongoose_1.Schema({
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
            validator: (value) => typeof value === "number" && Number.isFinite(value) && value > 0,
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
}, { timestamps: true, collection: "fundings" });
exports.Funding = mongoose_1.default.model("Funding", fundingSchema);
async function getTotalPaidFunding() {
    const rows = await exports.Funding.aggregate([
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

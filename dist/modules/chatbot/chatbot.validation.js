"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chatRequestSchema = exports.chatHistoryItemSchema = exports.chatContextSchema = exports.MAX_CHAT_HISTORY_CONTENT_LENGTH = exports.MAX_CHAT_HISTORY_ITEMS = exports.MAX_CHAT_MESSAGE_LENGTH = void 0;
const zod_1 = require("zod");
exports.MAX_CHAT_MESSAGE_LENGTH = 1000;
exports.MAX_CHAT_HISTORY_ITEMS = 12;
exports.MAX_CHAT_HISTORY_CONTENT_LENGTH = 2000;
exports.chatContextSchema = zod_1.z.object({
    bloodGroup: zod_1.z.string().trim().max(20).optional(),
    district: zod_1.z.string().trim().max(100).optional(),
    route: zod_1.z.string().trim().max(300).optional(),
});
exports.chatHistoryItemSchema = zod_1.z.object({
    role: zod_1.z.enum(["user", "assistant"]),
    content: zod_1.z
        .string()
        .trim()
        .min(1, "History content cannot be empty")
        .max(exports.MAX_CHAT_HISTORY_CONTENT_LENGTH),
});
exports.chatRequestSchema = zod_1.z.object({
    message: zod_1.z
        .string()
        .trim()
        .min(1, "Message is required")
        .max(exports.MAX_CHAT_MESSAGE_LENGTH, `Message must be ${exports.MAX_CHAT_MESSAGE_LENGTH} characters or fewer`),
    history: zod_1.z
        .array(exports.chatHistoryItemSchema)
        .max(exports.MAX_CHAT_HISTORY_ITEMS)
        .optional(),
    context: exports.chatContextSchema.optional(),
});

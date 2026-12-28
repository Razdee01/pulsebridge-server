import { z } from "zod";

export const MAX_CHAT_MESSAGE_LENGTH = 1000;
export const MAX_CHAT_HISTORY_ITEMS = 12;
export const MAX_CHAT_HISTORY_CONTENT_LENGTH = 2000;

export const chatContextSchema = z.object({
  bloodGroup: z.string().trim().max(20).optional(),
  district: z.string().trim().max(100).optional(),
  route: z.string().trim().max(300).optional(),
});

export const chatHistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z
    .string()
    .trim()
    .min(1, "History content cannot be empty")
    .max(MAX_CHAT_HISTORY_CONTENT_LENGTH),
});

export const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message is required")
    .max(
      MAX_CHAT_MESSAGE_LENGTH,
      `Message must be ${MAX_CHAT_MESSAGE_LENGTH} characters or fewer`,
    ),
  history: z
    .array(chatHistoryItemSchema)
    .max(MAX_CHAT_HISTORY_ITEMS)
    .optional(),
  context: chatContextSchema.optional(),
});

export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
export type ChatHistoryItem = z.infer<typeof chatHistoryItemSchema>;
export type ChatContext = z.infer<typeof chatContextSchema>;

import { Router } from "express";
import { optionalAuth } from "../../middleware/auth";
import { handleChatbot } from "./chatbot.controller";

const router = Router();

// Public chat endpoint: guests get general guidance, signed-in users may get
// non-PII role/profile context via the optional JWT.
router.post("/", optionalAuth, handleChatbot);

export default router;

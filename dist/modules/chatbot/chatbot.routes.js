"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../../middleware/auth");
const chatbot_controller_1 = require("./chatbot.controller");
const router = (0, express_1.Router)();
// Public chat endpoint: guests get general guidance, signed-in users may get
// non-PII role/profile context via the optional JWT.
router.post("/", auth_1.optionalAuth, chatbot_controller_1.handleChatbot);
exports.default = router;

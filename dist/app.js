"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const auth_routes_1 = __importDefault(require("./modules/auth/auth.routes"));
const chatbot_routes_1 = __importDefault(require("./modules/chatbot/chatbot.routes"));
const user_routes_1 = __importDefault(require("./modules/users/user.routes"));
const admin_routes_1 = __importDefault(require("./modules/admin/admin.routes"));
const donor_routes_1 = __importDefault(require("./modules/donors/donor.routes"));
const dashboard_routes_1 = __importDefault(require("./modules/dashboard/dashboard.routes"));
const funding_routes_1 = __importDefault(require("./modules/funding/funding.routes"));
const request_routes_1 = __importDefault(require("./modules/requests/request.routes"));
const db_1 = require("./config/db");
const app = (0, express_1.default)();
// Core middleware
app.use((0, cors_1.default)({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
}));
app.use(express_1.default.json());
app.use((0, cookie_parser_1.default)());
// Health check
app.get("/api/health", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "PulseBridge API is running",
        timestamp: new Date().toISOString(),
    });
});
// Ensure MongoDB is connected before any DB-backed API route runs (serverless-safe).
app.use("/api", db_1.ensureDatabase);
// Public health + JWT mint (exchanges Better Auth session for a JWT).
app.use("/api/auth", auth_routes_1.default);
app.use("/api/users", user_routes_1.default);
app.use("/api/admin", admin_routes_1.default);
app.use("/api/donors", donor_routes_1.default);
app.use("/api/dashboard", dashboard_routes_1.default);
app.use("/api/requests", request_routes_1.default);
app.use("/api/funding", funding_routes_1.default);
app.use("/api/chatbot", chatbot_routes_1.default);
// 404 handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.originalUrl}`,
    });
});
// Global error handler
app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({
        success: false,
        message: err.message || "Internal server error",
    });
});
exports.default = app;

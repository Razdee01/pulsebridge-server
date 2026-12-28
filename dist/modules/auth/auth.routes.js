"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const auth_1 = require("../../middleware/auth");
const jwt_1 = require("./jwt");
const router = (0, express_1.Router)();
// Exchange a valid Better Auth browser session for a short-lived JWT.
router.post("/jwt", async (req, res) => {
    if (!(0, jwt_1.getJwtSecret)()) {
        return res.status(500).json({
            success: false,
            message: jwt_1.JWT_NOT_CONFIGURED_MESSAGE,
        });
    }
    try {
        const authenticated = await (0, auth_1.resolveBetterAuthSession)(req);
        if (!authenticated || !req.userProfile) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired session",
            });
        }
        const profile = req.userProfile;
        const token = (0, jwt_1.signJwtToken)({
            authUserId: profile.authUserId,
            email: profile.email,
            role: profile.role,
            status: profile.status,
        });
        const decoded = jsonwebtoken_1.default.decode(token);
        return res.status(200).json({
            success: true,
            token,
            expiresAt: typeof decoded?.exp === "number"
                ? new Date(decoded.exp * 1000).toISOString()
                : undefined,
            user: {
                id: String(profile._id),
                authUserId: profile.authUserId,
                name: profile.name,
                email: profile.email,
                role: profile.role,
                status: profile.status,
            },
        });
    }
    catch (error) {
        if (error instanceof jwt_1.JwtConfigurationError) {
            return res.status(500).json({
                success: false,
                message: jwt_1.JWT_NOT_CONFIGURED_MESSAGE,
            });
        }
        console.error("POST /api/auth/jwt failed:", error);
        return res.status(401).json({
            success: false,
            message: "Session verification failed",
        });
    }
});
exports.default = router;

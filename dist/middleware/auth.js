"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = void 0;
exports.resolveBetterAuthSession = resolveBetterAuthSession;
exports.verifyJwt = verifyJwt;
exports.optionalAuth = optionalAuth;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const user_model_1 = require("../modules/users/user.model");
const jwt_1 = require("../modules/auth/jwt");
function extractBearerToken(req) {
    const header = req.headers.authorization;
    if (typeof header !== "string") {
        return null;
    }
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    return token ? token : null;
}
function applyAuthenticatedUser(req, profile, payload) {
    req.jwtPayload = payload;
    req.user = {
        id: String(profile._id),
        authUserId: profile.authUserId,
        email: profile.email,
        name: profile.name,
        role: profile.role,
        status: profile.status,
    };
    req.userProfile = profile;
    req.authSession = {
        userId: profile.authUserId,
        email: profile.email,
        name: profile.name,
    };
}
// Authenticates a caller against Better Auth (session cookie or passed auth
// header) and ensures a matching MongoDB profile exists. Used only by the
// JWT mint endpoint and public optional-auth helpers.
async function resolveBetterAuthSession(req) {
    const cookieHeader = req.headers.cookie || "";
    const authHeader = req.headers.authorization || "";
    if (!cookieHeader && !authHeader) {
        return false;
    }
    const authUrl = process.env.BETTER_AUTH_URL ||
        process.env.CLIENT_URL ||
        "http://localhost:3000";
    const response = await fetch(`${authUrl}/api/auth/get-session`, {
        method: "GET",
        headers: {
            ...(cookieHeader ? { cookie: cookieHeader } : {}),
            ...(authHeader ? { authorization: authHeader } : {}),
        },
    });
    if (!response.ok) {
        return false;
    }
    const data = (await response.json());
    const authUser = data?.user;
    if (!authUser?.id || !authUser?.email) {
        return false;
    }
    const authImage = typeof authUser.image === "string" ? authUser.image.trim() : "";
    let profile = await user_model_1.UserProfile.findOne({ authUserId: authUser.id });
    if (!profile) {
        const email = authUser.email.toLowerCase();
        const insertFields = {
            authUserId: authUser.id,
            email,
            name: authUser.name?.trim() || email.split("@")[0] || "User",
            role: "donor",
            status: "active",
        };
        if (authImage)
            insertFields.avatar = authImage;
        profile = await user_model_1.UserProfile.findOneAndUpdate({ authUserId: authUser.id }, { $setOnInsert: insertFields }, {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        });
    }
    else if (!profile.avatar?.trim() && authImage) {
        profile.avatar = authImage;
        await user_model_1.UserProfile.updateOne({ _id: profile._id }, { $set: { avatar: authImage } });
    }
    if (!profile) {
        throw new Error("Failed to load or create user profile");
    }
    req.authSession = {
        userId: authUser.id,
        email: authUser.email,
        name: authUser.name,
    };
    req.userProfile = profile;
    return true;
}
// Verifies an Authorization: Bearer <jwt> token, then re-reads the user
// profile so role/status changes take effect immediately.
async function verifyJwt(req, res, next) {
    if (!(0, jwt_1.getJwtSecret)()) {
        return res.status(500).json({
            success: false,
            message: jwt_1.JWT_NOT_CONFIGURED_MESSAGE,
        });
    }
    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication required: missing Bearer token",
        });
    }
    let payload;
    try {
        payload = (0, jwt_1.verifyJwtToken)(token);
    }
    catch (error) {
        if (error instanceof jwt_1.JwtConfigurationError) {
            return res.status(500).json({
                success: false,
                message: error.message,
            });
        }
        if (error instanceof jsonwebtoken_1.default.TokenExpiredError) {
            return res.status(401).json({
                success: false,
                message: "Authentication token has expired",
            });
        }
        return res.status(401).json({
            success: false,
            message: "Invalid authentication token",
        });
    }
    try {
        const authUserId = payload.sub || payload.userId;
        if (!authUserId) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token",
            });
        }
        const profile = await user_model_1.UserProfile.findOne({ authUserId });
        if (!profile) {
            return res.status(401).json({
                success: false,
                message: "User account not found. Please sign in again.",
            });
        }
        applyAuthenticatedUser(req, profile, payload);
        return next();
    }
    catch (error) {
        console.error("verifyJwt failed:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to verify authentication token",
        });
    }
}
exports.requireAuth = verifyJwt;
// Public endpoints can receive an optional Bearer token. When it is valid,
// the fresh user profile is attached; otherwise the request stays public.
async function optionalAuth(req, _res, next) {
    try {
        const token = extractBearerToken(req);
        if (!token || !(0, jwt_1.getJwtSecret)()) {
            return next();
        }
        let payload;
        try {
            payload = (0, jwt_1.verifyJwtToken)(token);
        }
        catch {
            return next();
        }
        const authUserId = payload.sub || payload.userId;
        if (!authUserId) {
            return next();
        }
        const profile = await user_model_1.UserProfile.findOne({ authUserId });
        if (profile) {
            applyAuthenticatedUser(req, profile, payload);
        }
    }
    catch (error) {
        console.error("optionalAuth failed:", error);
    }
    return next();
}

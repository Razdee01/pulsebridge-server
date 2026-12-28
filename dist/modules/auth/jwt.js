"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JwtConfigurationError = exports.JWT_NOT_CONFIGURED_MESSAGE = void 0;
exports.getJwtSecret = getJwtSecret;
exports.signJwtToken = signJwtToken;
exports.verifyJwtToken = verifyJwtToken;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
exports.JWT_NOT_CONFIGURED_MESSAGE = "JWT authentication is not configured. Add JWT_SECRET to the server .env.";
class JwtConfigurationError extends Error {
    constructor(message = exports.JWT_NOT_CONFIGURED_MESSAGE) {
        super(message);
        this.name = "JwtConfigurationError";
    }
}
exports.JwtConfigurationError = JwtConfigurationError;
function getJwtSecret() {
    const secret = process.env.JWT_SECRET?.trim();
    return secret ? secret : null;
}
function getJwtExpiresIn() {
    const configured = process.env.JWT_EXPIRES_IN?.trim();
    return (configured || "2h");
}
function signJwtToken(input) {
    const secret = getJwtSecret();
    if (!secret) {
        throw new JwtConfigurationError();
    }
    return jsonwebtoken_1.default.sign({
        sub: input.authUserId,
        userId: input.authUserId,
        email: input.email,
        role: input.role,
        status: input.status,
    }, secret, { expiresIn: getJwtExpiresIn() });
}
function verifyJwtToken(token) {
    const secret = getJwtSecret();
    if (!secret) {
        throw new JwtConfigurationError();
    }
    const decoded = jsonwebtoken_1.default.verify(token, secret);
    const subject = typeof decoded === "string" ? undefined : (decoded.sub ?? decoded.userId);
    if (typeof subject !== "string" || !subject.trim()) {
        throw new jsonwebtoken_1.default.JsonWebTokenError("Invalid token payload");
    }
    return decoded;
}

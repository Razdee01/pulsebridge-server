"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectDB = connectDB;
exports.ensureDatabase = ensureDatabase;
const mongoose_1 = __importDefault(require("mongoose"));
const cached = globalThis.__pulsebridgeMongooseCache ??
    (globalThis.__pulsebridgeMongooseCache = { conn: null, promise: null });
mongoose_1.default.connection.on("disconnected", () => {
    cached.conn = null;
    cached.promise = null;
});
/**
 * Connect to MongoDB using a cached promise stored on globalThis so that
 * serverless invocations and hot reloads reuse the same connection instead of
 * opening a new pool per request.
 */
async function connectDB() {
    const mongoUri = process.env.MONGO_URI?.trim();
    if (!mongoUri) {
        throw new Error("MONGO_URI is missing in environment variables. Add MONGO_URI to .env (or the serverless environment) before starting the server.");
    }
    if (cached.conn && mongoose_1.default.connection.readyState === 1) {
        return cached.conn;
    }
    if (!cached.promise) {
        const dbName = process.env.DB_NAME?.trim() || "pulsebridge";
        cached.promise = mongoose_1.default
            .connect(mongoUri, { dbName, bufferCommands: false })
            .then((instance) => {
            cached.conn = instance;
            return instance;
        })
            .catch((error) => {
            cached.conn = null;
            cached.promise = null;
            throw error;
        });
    }
    return cached.promise;
}
/**
 * Express middleware that guarantees the MongoDB connection is established
 * before any route handler runs a query.
 */
async function ensureDatabase(_req, _res, next) {
    try {
        await connectDB();
        next();
    }
    catch (error) {
        next(error);
    }
}

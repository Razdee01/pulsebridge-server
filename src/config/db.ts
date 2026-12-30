import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __pulsebridgeMongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache =
  globalThis.__pulsebridgeMongooseCache ??
  (globalThis.__pulsebridgeMongooseCache = { conn: null, promise: null });

mongoose.connection.on("disconnected", () => {
  cached.conn = null;
  cached.promise = null;
});

/**
 * Connect to MongoDB using a cached promise stored on globalThis so that
 * serverless invocations and hot reloads reuse the same connection instead of
 * opening a new pool per request.
 */
export async function connectDB(): Promise<typeof mongoose> {
  const mongoUri = process.env.MONGO_URI?.trim();
  if (!mongoUri) {
    throw new Error(
      "MONGO_URI is missing in environment variables. Add MONGO_URI to .env (or the serverless environment) before starting the server.",
    );
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const dbName = process.env.DB_NAME?.trim() || "pulsebridge";

    cached.promise = mongoose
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
export async function ensureDatabase(
  _req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
}

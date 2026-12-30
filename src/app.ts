import express, { Application, Request, Response, NextFunction } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoutes from "./modules/auth/auth.routes";
import chatbotRoutes from "./modules/chatbot/chatbot.routes";
import userRoutes from "./modules/users/user.routes";
import adminRoutes from "./modules/admin/admin.routes";
import donorRoutes from "./modules/donors/donor.routes";
import dashboardRoutes from "./modules/dashboard/dashboard.routes";
import fundingRoutes from "./modules/funding/funding.routes";
import requestRoutes from "./modules/requests/request.routes";
import { ensureDatabase } from "./config/db";


const app: Application = express();

// Core middleware
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

// Health check
app.get("/api/health", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "PulseBridge API is running",
    timestamp: new Date().toISOString(),
  });
});

// Ensure MongoDB is connected before any DB-backed API route runs (serverless-safe).
app.use("/api", ensureDatabase);

// Public health + JWT mint (exchanges Better Auth session for a JWT).
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/donors", donorRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/funding", fundingRoutes);
app.use("/api/chatbot", chatbotRoutes);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({
    success: false,
    message: err.message || "Internal server error",
  });
});

export default app;

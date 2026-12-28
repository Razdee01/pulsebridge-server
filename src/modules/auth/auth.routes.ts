import { Router, Response } from "express";
import jwt from "jsonwebtoken";
import { AuthRequest, resolveBetterAuthSession } from "../../middleware/auth";
import {
  JWT_NOT_CONFIGURED_MESSAGE,
  JwtConfigurationError,
  getJwtSecret,
  signJwtToken,
} from "./jwt";

const router = Router();

// Exchange a valid Better Auth browser session for a short-lived JWT.
router.post("/jwt", async (req: AuthRequest, res: Response) => {
  if (!getJwtSecret()) {
    return res.status(500).json({
      success: false,
      message: JWT_NOT_CONFIGURED_MESSAGE,
    });
  }

  try {
    const authenticated = await resolveBetterAuthSession(req);
    if (!authenticated || !req.userProfile) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired session",
      });
    }

    const profile = req.userProfile;
    const token = signJwtToken({
      authUserId: profile.authUserId,
      email: profile.email,
      role: profile.role,
      status: profile.status,
    });
    const decoded = jwt.decode(token) as { exp?: number } | null;

    return res.status(200).json({
      success: true,
      token,
      expiresAt:
        typeof decoded?.exp === "number"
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
  } catch (error) {
    if (error instanceof JwtConfigurationError) {
      return res.status(500).json({
        success: false,
        message: JWT_NOT_CONFIGURED_MESSAGE,
      });
    }

    console.error("POST /api/auth/jwt failed:", error);
    return res.status(401).json({
      success: false,
      message: "Session verification failed",
    });
  }
});

export default router;

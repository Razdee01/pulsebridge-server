import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UserProfile, IUserProfile } from "../modules/users/user.model";
import type { UserRole, UserStatus } from "../modules/users/user.model";
import {
  JWT_NOT_CONFIGURED_MESSAGE,
  JwtConfigurationError,
  JwtTokenPayload,
  getJwtSecret,
  verifyJwtToken,
} from "../modules/auth/jwt";

export interface AuthenticatedUser {
  id: string;
  authUserId: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  jwtPayload?: JwtTokenPayload;
  userProfile?: IUserProfile;
  authSession?: {
    userId: string;
    email: string;
    name?: string;
  };
}

interface BetterAuthSessionResponse {
  user?: {
    id: string;
    email: string;
    name?: string;
    image?: string | null;
  };
  session?: {
    userId: string;
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string") {
    return null;
  }

  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token ? token : null;
}

function applyAuthenticatedUser(
  req: AuthRequest,
  profile: IUserProfile,
  payload: JwtTokenPayload,
): void {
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
export async function resolveBetterAuthSession(
  req: AuthRequest,
): Promise<boolean> {
  const cookieHeader = req.headers.cookie || "";
  const authHeader = req.headers.authorization || "";

  if (!cookieHeader && !authHeader) {
    return false;
  }

  const authUrl =
    process.env.BETTER_AUTH_URL ||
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

  const data = (await response.json()) as BetterAuthSessionResponse | null;
  const authUser = data?.user;

  if (!authUser?.id || !authUser?.email) {
    return false;
  }

  const authImage =
    typeof authUser.image === "string" ? authUser.image.trim() : "";

  let profile = await UserProfile.findOne({ authUserId: authUser.id });
  if (!profile) {
    const email = authUser.email.toLowerCase();
    const insertFields: Record<string, unknown> = {
      authUserId: authUser.id,
      email,
      name: authUser.name?.trim() || email.split("@")[0] || "User",
      role: "donor",
      status: "active",
    };
    if (authImage) insertFields.avatar = authImage;

    profile = await UserProfile.findOneAndUpdate(
      { authUserId: authUser.id },
      { $setOnInsert: insertFields },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );
  } else if (!profile.avatar?.trim() && authImage) {
    profile.avatar = authImage;
    await UserProfile.updateOne(
      { _id: profile._id },
      { $set: { avatar: authImage } },
    );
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
export async function verifyJwt(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (!getJwtSecret()) {
    return res.status(500).json({
      success: false,
      message: JWT_NOT_CONFIGURED_MESSAGE,
    });
  }

  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required: missing Bearer token",
    });
  }

  let payload: JwtTokenPayload;
  try {
    payload = verifyJwtToken(token);
  } catch (error) {
    if (error instanceof JwtConfigurationError) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
    if (error instanceof jwt.TokenExpiredError) {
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

    const profile = await UserProfile.findOne({ authUserId });
    if (!profile) {
      return res.status(401).json({
        success: false,
        message: "User account not found. Please sign in again.",
      });
    }

    applyAuthenticatedUser(req, profile, payload);
    return next();
  } catch (error) {
    console.error("verifyJwt failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to verify authentication token",
    });
  }
}

export const requireAuth = verifyJwt;

// Public endpoints can receive an optional Bearer token. When it is valid,
// the fresh user profile is attached; otherwise the request stays public.
export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) {
  try {
    const token = extractBearerToken(req);
    if (!token || !getJwtSecret()) {
      return next();
    }

    let payload: JwtTokenPayload;
    try {
      payload = verifyJwtToken(token);
    } catch {
      return next();
    }

    const authUserId = payload.sub || payload.userId;
    if (!authUserId) {
      return next();
    }

    const profile = await UserProfile.findOne({ authUserId });
    if (profile) {
      applyAuthenticatedUser(req, profile, payload);
    }
  } catch (error) {
    console.error("optionalAuth failed:", error);
  }

  return next();
}

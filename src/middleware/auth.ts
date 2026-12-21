import { Request, Response, NextFunction } from "express";
import { UserProfile, IUserProfile } from "../modules/users/user.model";

export interface AuthRequest extends Request {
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
  };
  session?: {
    userId: string;
  };
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const authUrl =
      process.env.BETTER_AUTH_URL ||
      process.env.CLIENT_URL ||
      "http://localhost:3000";
    const cookieHeader = req.headers.cookie || "";
    const authHeader = req.headers.authorization || "";

    const response = await fetch(`${authUrl}/api/auth/get-session`, {
      method: "GET",
      headers: {
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(authHeader ? { authorization: authHeader } : {}),
      },
    });

    if (!response.ok) {
      return res
        .status(401)
        .json({ success: false, message: "Authentication required" });
    }

    const data = (await response.json()) as BetterAuthSessionResponse;
    const authUser = data.user;

    if (!authUser?.id || !authUser?.email) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired session" });
    }

    let profile = await UserProfile.findOne({ authUserId: authUser.id });
    if (!profile) {
      profile = await UserProfile.create({
        authUserId: authUser.id,
        email: authUser.email.toLowerCase(),
        name: authUser.name || authUser.email.split("@")[0],
        role: "donor",
        status: "active",
      });
    }

    req.authSession = {
      userId: authUser.id,
      email: authUser.email,
      name: authUser.name,
    };
    req.userProfile = profile;

    next();
  } catch {
    return res
      .status(401)
      .json({ success: false, message: "Session verification failed" });
  }
}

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

async function resolveAuth(req: AuthRequest): Promise<boolean> {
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

  let profile = await UserProfile.findOne({ authUserId: authUser.id });
  if (!profile) {
    const email = authUser.email.toLowerCase();
    profile = await UserProfile.findOneAndUpdate(
      { authUserId: authUser.id },
      {
        $setOnInsert: {
          authUserId: authUser.id,
          email,
          name: authUser.name?.trim() || email.split("@")[0] || "User",
          role: "donor",
          status: "active",
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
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

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const authenticated = await resolveAuth(req);
    if (!authenticated) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired session" });
    }

    next();
  } catch (error) {
    console.error("requireAuth failed:", error);
    return res
      .status(401)
      .json({ success: false, message: "Session verification failed" });
  }
}

// Attaches the user profile when a valid session is present, but lets
// unauthenticated requests continue (used by the public request feed).
export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) {
  try {
    await resolveAuth(req);
  } catch (error) {
    console.error("optionalAuth failed:", error);
  }

  next();
}

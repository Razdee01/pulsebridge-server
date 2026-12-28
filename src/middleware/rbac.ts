import { Response, NextFunction } from "express";
import { AuthRequest } from "./auth";
import { UserRole } from "../modules/users/user.model";

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.userProfile) {
      return res
        .status(401)
        .json({ success: false, message: "Authentication required" });
    }

    if (!allowedRoles.includes(req.userProfile.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied for role: ${req.userProfile.role}`,
      });
    }

    next();
  };
}

export function adminOnly(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (!req.userProfile) {
    return res
      .status(401)
      .json({ success: false, message: "Authentication required" });
  }

  if (req.userProfile.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Admin access required",
    });
  }

  next();
}

export function blockBlockedUsers(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (!req.userProfile) {
    return res
      .status(401)
      .json({ success: false, message: "Authentication required" });
  }

  if (req.userProfile.status === "blocked") {
    return res.status(403).json({
      success: false,
      message: "Your account is blocked and cannot perform this action",
    });
  }

  next();
}

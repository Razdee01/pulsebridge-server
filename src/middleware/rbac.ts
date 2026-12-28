import { Response, NextFunction } from "express";
import { AuthRequest } from "./auth";
import { UserRole } from "../modules/users/user.model";

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.user?.role ?? req.userProfile?.role;
    if (!role) {
      return res
        .status(401)
        .json({ success: false, message: "Authentication required" });
    }

    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied for role: ${role}`,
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
  const role = req.user?.role ?? req.userProfile?.role;
  if (!role) {
    return res
      .status(401)
      .json({ success: false, message: "Authentication required" });
  }

  if (role !== "admin") {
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
  const status = req.user?.status ?? req.userProfile?.status;
  if (!status) {
    return res
      .status(401)
      .json({ success: false, message: "Authentication required" });
  }

  if (status === "blocked") {
    return res.status(403).json({
      success: false,
      message: "Your account is blocked and cannot perform this action",
    });
  }

  next();
}

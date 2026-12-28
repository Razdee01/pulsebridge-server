"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireRole = requireRole;
exports.adminOnly = adminOnly;
exports.blockBlockedUsers = blockBlockedUsers;
function requireRole(...allowedRoles) {
    return (req, res, next) => {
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
function adminOnly(req, res, next) {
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
function blockBlockedUsers(req, res, next) {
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

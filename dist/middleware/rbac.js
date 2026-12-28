"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireRole = requireRole;
exports.adminOnly = adminOnly;
exports.blockBlockedUsers = blockBlockedUsers;
function requireRole(...allowedRoles) {
    return (req, res, next) => {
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
function adminOnly(req, res, next) {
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
function blockBlockedUsers(req, res, next) {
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

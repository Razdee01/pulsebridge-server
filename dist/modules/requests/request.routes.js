"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../../middleware/auth");
const rbac_1 = require("../../middleware/rbac");
const db_1 = require("../../config/db");
const request_controller_1 = require("./request.controller");
const router = (0, express_1.Router)();
// Guarantee a live MongoDB connection before any request query runs.
router.use(db_1.ensureDatabase);
router.get("/public", request_controller_1.getPublicRequests);
router.get("/", auth_1.optionalAuth, request_controller_1.getRequests);
router.get("/:id", auth_1.requireAuth, request_controller_1.getRequestById);
router.post("/", auth_1.requireAuth, rbac_1.blockBlockedUsers, request_controller_1.createRequest);
router.patch("/:id", auth_1.requireAuth, rbac_1.blockBlockedUsers, request_controller_1.updateRequest);
router.patch("/:id/donate", auth_1.requireAuth, rbac_1.blockBlockedUsers, request_controller_1.commitToRequest);
router.patch("/:id/status", auth_1.requireAuth, request_controller_1.updateRequestStatus);
router.delete("/:id", auth_1.requireAuth, request_controller_1.deleteRequest);
exports.default = router;

import { Router } from "express";
import { optionalAuth, requireAuth } from "../../middleware/auth";
import { blockBlockedUsers } from "../../middleware/rbac";
import { ensureDatabase } from "../../config/db";

import {
  commitToRequest,
  createRequest,
  deleteRequest,
  getPublicRequests,
  getRequestById,
  getRequests,
  updateRequest,
  updateRequestStatus,
} from "./request.controller";

const router = Router();

// Guarantee a live MongoDB connection before any request query runs.
router.use(ensureDatabase);

router.get("/public", getPublicRequests);
router.get("/", optionalAuth, getRequests);
router.get("/:id", requireAuth, getRequestById);
router.post("/", requireAuth, blockBlockedUsers, createRequest);
router.patch("/:id", requireAuth, blockBlockedUsers, updateRequest);
router.patch("/:id/donate", requireAuth, blockBlockedUsers, commitToRequest);
router.patch("/:id/status", requireAuth, updateRequestStatus);
router.delete("/:id", requireAuth, deleteRequest);

export default router;

import { Router } from "express";
import {
  getMigrationStatus,
  getState,
  migrateIndexedDb,
  patchInquiry,
  putState,
} from "../controllers/stateController.js";
import { requireAuthentication, requirePermission, requireSameSiteRequest } from "../middleware/auth.js";

const router = Router();

router.get("/", requireAuthentication, getState);
router.put("/", requireAuthentication, requireSameSiteRequest, putState);
router.patch(
  "/inquiries/:id",
  requireAuthentication,
  requirePermission("inquiries"),
  requireSameSiteRequest,
  patchInquiry,
);
router.get("/migration", requireAuthentication, getMigrationStatus);
router.post("/migration", requireAuthentication, requireSameSiteRequest, migrateIndexedDb);

export default router;

import { Router } from "express";
import {
  getMigrationStatus,
  getState,
  migrateIndexedDb,
  putState,
} from "../controllers/stateController.js";
import { requireAuthentication, requireSameSiteRequest } from "../middleware/auth.js";

const router = Router();

router.get("/", requireAuthentication, getState);
router.put("/", requireAuthentication, requireSameSiteRequest, putState);
router.get("/migration", requireAuthentication, getMigrationStatus);
router.post("/migration", requireAuthentication, requireSameSiteRequest, migrateIndexedDb);

export default router;

import { Router } from "express";
import { currentUser, login, logout } from "../controllers/authController.js";
import { requireAuthentication, requireSameSiteRequest } from "../middleware/auth.js";

const router = Router();

router.post("/login", login);
router.get("/me", requireAuthentication, currentUser);
router.post("/logout", requireAuthentication, requireSameSiteRequest, logout);

export default router;

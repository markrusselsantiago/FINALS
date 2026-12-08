import { Router } from "express";
import { currentUser, login, logout } from "../controllers/authController.js";
import { optionalAuthentication, requireAuthentication, requireSameSiteRequest } from "../middleware/auth.js";
import { loginRateLimit } from "../middleware/rateLimit.js";

const router = Router();

router.post("/login", requireSameSiteRequest, loginRateLimit, login);
router.get("/me", requireAuthentication, currentUser);
router.post("/logout", requireSameSiteRequest, optionalAuthentication, logout);

export default router;

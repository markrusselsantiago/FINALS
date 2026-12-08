import { Router } from "express";
import express from "express";
import multer from "multer";
import { createSubmissionController } from "../controllers/submissionController.js";
import { requireAuthentication, requirePermission } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { createInquiryReplyController } from "../controllers/inquiryReplyController.js";
import { sendInquiryReplyEmail } from "../services/mailService.js";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: 1,
    fields: 13,
    fieldSize: 8192,
    parts: 14,
  },
  fileFilter(_request, file, callback) {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return callback(null, true);
    }
    const error = new Error("Quote photo must be a JPG, PNG, or WEBP image.");
    error.statusCode = 400;
    return callback(error);
  },
});

function parseQuoteUpload(request, response, next) {
  upload.single("photo")(request, response, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      return response.status(tooLarge ? 413 : 400).json({
        error: tooLarge ? "Quote photo must be 5 MB or smaller." : "Quote request has too many or unexpected form fields.",
      });
    }
    if (error.statusCode >= 400 && error.statusCode < 500) {
      return response.status(error.statusCode).json({ error: error.message });
    }
    if (error.message === "Unexpected end of form" || error.message === "Multipart: Boundary not found") {
      return response.status(400).json({ error: "Quote request form data is malformed." });
    }
    return next(error);
  });
}

const submissionRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyFn: (request) => request.ip,
  message: "Too many submissions. Please try again later.",
});

export function createSubmissionRoutes({ poolProvider, sendEmail = sendInquiryReplyEmail } = {}) {
  const router = Router();
  const controller = createSubmissionController(poolProvider);
  const replyController = createInquiryReplyController({ poolProvider, sendEmail });

  router.post(
    "/inquiries",
    submissionRateLimit,
    express.json({ limit: "32kb" }),
    controller.createInquiry,
  );
  router.post(
    "/quote-requests",
    submissionRateLimit,
    parseQuoteUpload,
    controller.createQuoteRequest,
  );
  router.get(
    "/inquiries/:id/photo",
    requireAuthentication,
    requirePermission("inquiries"),
    controller.downloadInquiryPhoto,
  );
  router.get(
    "/inquiries/:id/replies",
    requireAuthentication,
    requirePermission("inquiries"),
    replyController.list,
  );
  router.post(
    "/inquiries/:id/replies",
    requireAuthentication,
    requirePermission("inquiries"),
    express.json({ limit: "16kb" }),
    replyController.send,
  );

  return router;
}

export default createSubmissionRoutes();

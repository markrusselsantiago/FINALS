import { getPool } from "../config/database.js";
import {
  createInquirySubmission,
  createQuoteSubmission,
  getInquiryPhoto,
} from "../services/submissionService.js";

export function createSubmissionController(poolProvider = getPool) {
  return {
    async createInquiry(request, response, next) {
      try {
        const id = await createInquirySubmission(request.body, poolProvider());
        response.status(201).json({ id });
      } catch (error) {
        next(error);
      }
    },
    async createQuoteRequest(request, response, next) {
      try {
        const id = await createQuoteSubmission(request.body, request.file, poolProvider());
        response.status(201).json({ id });
      } catch (error) {
        next(error);
      }
    },
    async downloadInquiryPhoto(request, response, next) {
      try {
        const photo = await getInquiryPhoto(request.params.id, poolProvider());
        if (!photo) return response.status(404).json({ error: "No photo is attached to this inquiry." });
        response.set({
          "Content-Type": photo.content_type,
          "Content-Length": String(photo.file_data.length),
          "Content-Disposition": `attachment; filename="${photo.file_name}"`,
          "X-Content-Type-Options": "nosniff",
        });
        return response.status(200).send(photo.file_data);
      } catch (error) {
        return next(error);
      }
    },
  };
}

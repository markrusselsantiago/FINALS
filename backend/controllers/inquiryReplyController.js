import { getPool } from "../config/database.js";
import { listInquiryReplies, sendInquiryReply } from "../services/inquiryReplyService.js";
import { sendInquiryReplyEmail } from "../services/mailService.js";

export function createInquiryReplyController({
  poolProvider = getPool,
  sendEmail = sendInquiryReplyEmail,
} = {}) {
  return {
    list: async (request, response, next) => {
      try {
        const replies = await listInquiryReplies(request.params.id, poolProvider());
        response.status(200).json({ replies });
      } catch (error) {
        next(error);
      }
    },
    send: async (request, response, next) => {
      try {
        const result = await sendInquiryReply(
          request.params.id,
          request.body,
          request.user,
          { pool: poolProvider(), sendEmail },
        );
        response.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },
  };
}

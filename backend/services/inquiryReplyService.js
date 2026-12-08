import { getPool } from "../config/database.js";
import { sendInquiryReplyEmail } from "./mailService.js";

function serviceError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validInquiryId(value) {
  const id = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(id) || id < 1) {
    throw serviceError(400, "Inquiry ID is invalid.");
  }
  return id;
}

function validateReply(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw serviceError(400, "Reply must be a JSON object.");
  }
  if (typeof input.message !== "string") {
    throw serviceError(400, "Reply message must be text.");
  }
  const message = input.message.trim();
  if (!message) throw serviceError(400, "Reply message is required.");
  if (message.length > 10000) {
    throw serviceError(400, "Reply message must be 10,000 characters or fewer.");
  }
  return message;
}

function mapReply(row) {
  return {
    id: Number(row.id),
    senderName: row.sender_name,
    recipientEmail: row.recipient_email,
    subject: row.subject,
    message: row.message,
    deliveryStatus: row.delivery_status,
    createdAt: row.created_at,
    sentAt: row.sent_at,
  };
}

function replySubject(subject) {
  const cleanSubject = String(subject).replace(/[\r\n]+/g, " ").trim();
  return /^re\s*:/i.test(cleanSubject) ? cleanSubject : `Re: ${cleanSubject}`;
}

export async function listInquiryReplies(inquiryId, pool = getPool()) {
  const id = validInquiryId(inquiryId);
  const [rows] = await pool.execute(
    `SELECT id, sender_name, recipient_email, subject, message,
            delivery_status, created_at, sent_at
     FROM customer_inquiry_replies
     WHERE inquiry_id = ?
     ORDER BY created_at, id`,
    [id],
  );
  return rows.map(mapReply);
}

export async function sendInquiryReply(
  inquiryId,
  input,
  sender,
  { pool = getPool(), sendEmail = sendInquiryReplyEmail } = {},
) {
  const id = validInquiryId(inquiryId);
  const message = validateReply(input);
  const [inquiryRows] = await pool.execute(
    `SELECT id, customer_name, email, subject
     FROM customer_inquiries
     WHERE id = ?
     LIMIT 1`,
    [id],
  );
  const inquiry = inquiryRows[0];
  if (!inquiry) throw serviceError(404, "Inquiry not found.");
  if (!inquiry.email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(inquiry.email)) {
    throw serviceError(400, "This inquiry does not have a valid customer email address.");
  }

  const subject = replySubject(inquiry.subject);
  const senderName = String(sender?.name || "FINALS staff").slice(0, 120);
  const [insertedRows] = await pool.execute(
    `INSERT INTO customer_inquiry_replies
       (inquiry_id, sender_user_id, sender_name, recipient_email, subject, message, delivery_status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')
     RETURNING id, sender_name, recipient_email, subject, message,
               delivery_status, created_at, sent_at`,
    [id, sender?.id || null, senderName, inquiry.email, subject, message],
  );
  const replyId = insertedRows[0]?.id;
  if (!replyId) throw new Error("The database did not return the saved reply.");

  let delivery;
  try {
    delivery = await sendEmail({
      to: inquiry.email,
      subject,
      text: `Hello ${inquiry.customer_name},\n\n${message}\n\nRegards,\nNick's Glass and Aluminum Fabricator`,
    });
  } catch (error) {
    const configFailure = error.statusCode === 503;
    if (!configFailure) {
      console.error("Inquiry reply email delivery failed.", {
        code: error.code || "UNKNOWN",
        command: error.command || "unknown",
        responseCode: error.responseCode || null,
      });
    }
    await pool.execute(
      `UPDATE customer_inquiry_replies
       SET delivery_status = 'failed', failure_message = ?
       WHERE id = ?`,
      [
        configFailure
          ? error.message
          : "Email delivery failed. Check the backend email configuration and try again.",
        replyId,
      ],
    );
    throw serviceError(
      503,
      configFailure
        ? error.message
        : "Email delivery failed. Check the backend email configuration and try again.",
    );
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [migrationRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1' FOR UPDATE",
    );
    if (migrationRows[0]?.setting_value !== "complete") {
      throw new Error("The application data migration is incomplete.");
    }

    const [revisionRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'state_revision' FOR UPDATE",
    );
    const currentRevision = Number(revisionRows[0]?.setting_value || 0);
    if (!Number.isSafeInteger(currentRevision) || currentRevision < 0 || currentRevision === Number.MAX_SAFE_INTEGER) {
      throw new Error("The management system revision is not initialized.");
    }

    const [lockedInquiryRows] = await connection.execute(
      "SELECT inquiry_type FROM customer_inquiries WHERE id = ? FOR UPDATE",
      [id],
    );
    if (!lockedInquiryRows[0]) throw new Error("Inquiry was removed after the email was sent.");

    const status = lockedInquiryRows[0].inquiry_type === "quotation" ? "Quoted" : "Contacted";
    const [updatedInquiryRows] = await connection.execute(
      `UPDATE customer_inquiries
       SET status = ?, updated_at = CURRENT_TIMESTAMP, updated_by_user_id = ?
       WHERE id = ?
       RETURNING status, updated_at`,
      [status, sender?.id || null, id],
    );
    if (!updatedInquiryRows[0]) throw new Error("Inquiry status could not be updated after sending the email.");

    const [sentRows] = await connection.execute(
      `UPDATE customer_inquiry_replies
       SET delivery_status = 'sent', provider_message_id = ?, sent_at = CURRENT_TIMESTAMP
       WHERE id = ?
       RETURNING id, sender_name, recipient_email, subject, message,
                 delivery_status, created_at, sent_at`,
      [delivery?.messageId || null, replyId],
    );
    if (!sentRows[0]) throw new Error("Email reply history could not be updated after sending.");

    await connection.execute(
      `INSERT INTO activity_logs (created_by_user_id, user_name, action, detail)
       VALUES (?, ?, 'INQUIRY_UPDATE', ?)`,
      [sender?.id || null, senderName, `#${id} -> ${status} (email sent)`],
    );
    const revision = currentRevision + 1;
    await connection.execute(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES ('state_revision', ?)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
      [String(revision)],
    );
    await connection.commit();
    transactionStarted = false;

    return {
      reply: mapReply(sentRows[0]),
      inquiry: { status, updatedAt: updatedInquiryRows[0].updated_at },
      revision,
    };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    console.error("Email was sent but the inquiry update transaction failed.", {
      code: error.code || "UNKNOWN",
    });
    throw serviceError(
      503,
      "The email was sent, but inquiry status and reply history could not be updated. Refresh before sending again.",
    );
  } finally {
    connection?.release();
  }
}

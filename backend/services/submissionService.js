import { getPool } from "../config/database.js";

const IMAGE_TYPES = new Map([
  ["image/jpeg", { extension: "jpg", matches: (data) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff }],
  ["image/png", { extension: "png", matches: (data) => data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) }],
  ["image/webp", { extension: "webp", matches: (data) => data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP" }],
]);

function invalid(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function text(value, field, maximum, { required = true } = {}) {
  if (typeof value !== "string") throw invalid(`${field} must be text.`);
  const result = value.trim();
  if (required && !result) throw invalid(`${field} is required.`);
  if (result.length > maximum) throw invalid(`${field} must be at most ${maximum} characters.`);
  return result;
}

function email(value) {
  const result = text(value, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(result)) throw invalid("Enter a valid email address.");
  return result;
}

function phone(value) {
  const result = text(value, "Phone", 30);
  if (!/^[+()\d.\-\s]+$/.test(result) || result.replace(/\D/g, "").length < 7) {
    throw invalid("Enter a valid phone number.");
  }
  return result;
}

export function validateInquiry(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("Request body must be a JSON object.");
  }

  return {
    name: text(input.name, "Name", 120),
    email: email(input.email),
    phone: phone(input.phone),
    subject: text(input.subject, "Subject", 200),
    message: text(input.message, "Message", 10000),
  };
}

export function validateQuoteRequest(input, photo) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("Quote request fields are required.");
  }

  const data = {
    name: text(input.name, "Name", 120),
    email: email(input.email),
    phone: phone(input.phone),
    category: text(input.category, "Category", 100),
    service: text(input.service, "Service", 120),
    customService: text(input.customService ?? "", "Custom service", 120, { required: false }),
    unitNumber: text(input.unitNumber ?? "", "Unit number", 80, { required: false }),
    streetName: text(input.streetName, "Street name", 160),
    barangay: text(input.barangay, "Barangay", 120),
    municipality: text(input.municipality, "Municipality", 120),
    province: text(input.province, "Province", 120),
    postalCode: text(input.postalCode, "Postal code", 20),
    description: text(input.description, "Description", 10000),
  };

  if (!photo) return { data, photo: null };
  const type = IMAGE_TYPES.get(photo.mimetype);
  if (!type || !Buffer.isBuffer(photo.buffer) || !type.matches(photo.buffer)) {
    throw invalid("Quote photo must be a valid JPG, PNG, or WEBP image.");
  }

  return {
    data,
    photo: {
      contentType: photo.mimetype,
      fileName: `quote-photo.${type.extension}`,
      buffer: photo.buffer,
    },
  };
}

async function insertSubmission(pool, { name, email: address, phone: contact, subject, message, type, details, photo }) {
  const connection = await pool.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [migrationRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1' FOR UPDATE",
    );
    if (migrationRows[0]?.setting_value !== "complete") {
      const error = new Error("The management system must finish its initial data migration before receiving submissions.");
      error.statusCode = 503;
      throw error;
    }

    const [revisionRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'state_revision' FOR UPDATE",
    );
    const currentRevision = Number(revisionRows[0]?.setting_value);
    if (!Number.isSafeInteger(currentRevision) || currentRevision < 0 || currentRevision === Number.MAX_SAFE_INTEGER) {
      const error = new Error("The management system revision is not initialized.");
      error.statusCode = 503;
      throw error;
    }

    const [idRows] = await connection.execute(
      "SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM customer_inquiries",
    );
    const inquiryId = Number(idRows[0]?.next_id);
    if (!Number.isSafeInteger(inquiryId) || inquiryId < 1) {
      throw new Error("The database did not return a valid inquiry ID.");
    }

    const [inquiryRows] = await connection.execute(
      `INSERT INTO customer_inquiries
       (id, customer_name, contact, subject, message, inquiry_type, status, notes, email, submission_data)
       VALUES (?, ?, ?, ?, ?, ?, 'New', '', ?, ?::jsonb)
       RETURNING id`,
      [inquiryId, name, contact, subject, message, type, address, details ? JSON.stringify(details) : null],
    );
    if (Number(inquiryRows[0]?.id) !== inquiryId) throw new Error("The database returned an unexpected inquiry ID.");

    if (photo) {
      await connection.execute(
        `INSERT INTO customer_inquiry_attachments
         (inquiry_id, content_type, file_name, file_size, file_data)
         VALUES (?, ?, ?, ?, ?)`,
        [inquiryId, photo.contentType, photo.fileName, photo.buffer.length, photo.buffer],
      );
    }

    await connection.execute(
      "UPDATE app_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = 'state_revision'",
      [String(currentRevision + 1)],
    );
    await connection.commit();
    transactionStarted = false;
    return inquiryId;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function createInquirySubmission(input, pool = getPool()) {
  const data = validateInquiry(input);
  return insertSubmission(pool, {
    ...data,
    subject: data.subject,
    message: data.message,
    type: "inquiry",
    details: null,
    photo: null,
  });
}

export async function createQuoteSubmission(input, photo, pool = getPool()) {
  const { data, photo: attachment } = validateQuoteRequest(input, photo);
  const serviceName = data.customService || data.service;
  return insertSubmission(pool, {
    name: data.name,
    email: data.email,
    phone: data.phone,
    subject: `Quote request: ${serviceName}`.slice(0, 200),
    message: data.description,
    type: "quotation",
    details: data,
    photo: attachment,
  });
}

export async function getInquiryPhoto(inquiryId, pool = getPool()) {
  if (!/^\d+$/.test(String(inquiryId)) || !Number.isSafeInteger(Number(inquiryId)) || Number(inquiryId) < 1) {
    throw invalid("Inquiry ID is invalid.");
  }
  const [rows] = await pool.execute(
    `SELECT content_type, file_name, file_data
     FROM customer_inquiry_attachments WHERE inquiry_id = ?`,
    [Number(inquiryId)],
  );
  return rows[0] || null;
}

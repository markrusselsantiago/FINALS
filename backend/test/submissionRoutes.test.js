import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { errorHandler } from "../middleware/errorHandler.js";
import { createSubmissionRoutes } from "../routes/submissionRoutes.js";
import { sendInquiryReply } from "../services/inquiryReplyService.js";
import { updateInquiryRecord } from "../services/stateService.js";

function createTestPool({ migration = "complete", failInquiryInsert = false } = {}) {
  const state = {
    migration,
    revision: "4",
    nextInquiryId: 41,
    inquiryParams: [],
    attachmentParams: [],
    committed: 0,
    rolledBack: 0,
    released: 0,
    connectionCount: 0,
  };

  const pool = {
    async getConnection() {
      state.connectionCount += 1;
      return {
        async beginTransaction() {},
        async execute(sql, params = []) {
          const normalized = sql.toLowerCase().replace(/\s+/g, " ");
          if (normalized.includes("idb_migration_v1")) {
            return [[{ setting_value: state.migration }]];
          }
          if (normalized.includes("state_revision") && normalized.startsWith("select")) {
            return [[{ setting_value: state.revision }]];
          }
          if (normalized.includes("max(id)")) return [[{ next_id: state.nextInquiryId }]];
          if (normalized.startsWith("insert into customer_inquiries")) {
            if (failInquiryInsert) throw new Error("simulated database failure");
            state.inquiryParams = params;
            return [[{ id: params[0] }]];
          }
          if (normalized.startsWith("insert into customer_inquiry_attachments")) {
            state.attachmentParams = params;
            return [[], {}];
          }
          if (normalized.startsWith("update app_settings")) {
            state.revision = params[0];
            return [[], {}];
          }
          throw new Error(`Unexpected SQL in submission test: ${sql}`);
        },
        async commit() {
          state.committed += 1;
        },
        async rollback() {
          state.rolledBack += 1;
        },
        release() {
          state.released += 1;
        },
      };
    },
  };

  return { pool, state };
}

async function startTestServer(t, pool) {
  const app = express();
  app.use("/api", createSubmissionRoutes({ poolProvider: () => pool }));
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function quoteFields() {
  return {
    name: "Pat Customer",
    email: "pat@example.com",
    phone: "+63 912 345 6789",
    category: "aluminum-glass",
    service: "Window installation",
    customService: "",
    unitNumber: "Unit 4",
    streetName: "Main Street",
    barangay: "San Isidro",
    municipality: "Quezon City",
    province: "Metro Manila",
    postalCode: "1100",
    description: "Please provide a quotation.",
  };
}

test("creates an inquiry and increments the shared state revision", async (t) => {
  const { pool, state } = createTestPool();
  const baseUrl = await startTestServer(t, pool);
  const response = await fetch(`${baseUrl}/api/inquiries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Pat Customer",
      email: "PAT@example.com",
      phone: "+63 912 345 6789",
      subject: "Window inquiry",
      message: "I would like to know more.",
    }),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: 41 });
  assert.equal(state.inquiryParams[0], 41);
  assert.equal(state.inquiryParams[1], "Pat Customer");
  assert.equal(state.inquiryParams[5], "inquiry");
  assert.equal(state.inquiryParams[6], "pat@example.com");
  assert.equal(state.revision, "5");
  assert.equal(state.committed, 1);
  assert.equal(state.rolledBack, 0);
  assert.equal(state.released, 1);
});

test("rejects malformed inquiry input before opening a database transaction", async (t) => {
  const { pool, state } = createTestPool();
  const baseUrl = await startTestServer(t, pool);
  const response = await fetch(`${baseUrl}/api/inquiries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Pat Customer",
      email: "not-an-email",
      phone: "+63 912 345 6789",
      subject: "Question",
      message: "Hello",
    }),
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /valid email/i);
  assert.equal(state.connectionCount, 0);
});

test("creates a quote request without a photo and preserves its fields", async (t) => {
  const { pool, state } = createTestPool();
  const baseUrl = await startTestServer(t, pool);
  const form = new FormData();
  for (const [key, value] of Object.entries(quoteFields())) form.append(key, value);
  const response = await fetch(`${baseUrl}/api/quote-requests`, { method: "POST", body: form });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: 41 });
  assert.equal(state.inquiryParams[5], "quotation");
  assert.equal(state.inquiryParams[1], "Pat Customer");
  assert.equal(state.inquiryParams[6], "pat@example.com");
  assert.equal(JSON.parse(state.inquiryParams[7]).service, "Window installation");
  assert.match(state.inquiryParams[3], /Window installation/);
  assert.equal(state.attachmentParams.length, 0);
  assert.equal(state.revision, "5");
});

test("stores an optional photo only when its MIME type and signature match", async (t) => {
  const { pool, state } = createTestPool();
  const baseUrl = await startTestServer(t, pool);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=",
    "base64",
  );
  const form = new FormData();
  for (const [key, value] of Object.entries(quoteFields())) form.append(key, value);
  form.append("photo", new Blob([png], { type: "image/png" }), "quote.png");
  const response = await fetch(`${baseUrl}/api/quote-requests`, { method: "POST", body: form });

  assert.equal(response.status, 201);
  assert.equal(state.attachmentParams[1], "image/png");
  assert.equal(state.attachmentParams[2], "quote-photo.png");
  assert.deepEqual(state.attachmentParams[4], png);
  assert.equal(state.committed, 1);
});

test("rejects a photo whose bytes do not match its declared image type", async (t) => {
  const { pool, state } = createTestPool();
  const baseUrl = await startTestServer(t, pool);
  const form = new FormData();
  for (const [key, value] of Object.entries(quoteFields())) form.append(key, value);
  form.append("photo", new Blob(["not a PNG"], { type: "image/png" }), "fake.png");
  const response = await fetch(`${baseUrl}/api/quote-requests`, { method: "POST", body: form });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /valid JPG, PNG, or WEBP/i);
  assert.equal(state.connectionCount, 0);
});

test("does not accept public submissions before the initial state migration completes", async (t) => {
  const { pool, state } = createTestPool({ migration: "pending" });
  const baseUrl = await startTestServer(t, pool);
  const response = await fetch(`${baseUrl}/api/inquiries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Pat Customer",
      email: "pat@example.com",
      phone: "+63 912 345 6789",
      subject: "Question",
      message: "Hello",
    }),
  });

  assert.equal(response.status, 503);
  assert.equal(state.rolledBack, 1);
  assert.equal(state.committed, 0);
});

test("rolls back a failed database insert and reports a non-success response", async (t) => {
  const { pool, state } = createTestPool({ failInquiryInsert: true });
  const baseUrl = await startTestServer(t, pool);
  const response = await fetch(`${baseUrl}/api/inquiries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Pat Customer",
      email: "pat@example.com",
      phone: "+63 912 345 6789",
      subject: "Question",
      message: "Hello",
    }),
  });

  assert.equal(response.status, 500);
  assert.equal(state.rolledBack, 1);
  assert.equal(state.committed, 0);
  assert.equal(state.released, 1);
});

test("keeps inquiry photo retrieval behind staff authentication", async (t) => {
  const { pool, state } = createTestPool();
  const baseUrl = await startTestServer(t, pool);
  const photoResponse = await fetch(`${baseUrl}/api/inquiries/41/photo`);
  const repliesResponse = await fetch(`${baseUrl}/api/inquiries/41/replies`);
  const sendReplyResponse = await fetch(`${baseUrl}/api/inquiries/41/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "A private reply" }),
  });

  assert.equal(photoResponse.status, 401);
  assert.equal(repliesResponse.status, 401);
  assert.equal(sendReplyResponse.status, 401);
  assert.equal(state.connectionCount, 0);
});

function createReplyPool({ inquiryEmail = "pat@example.com", inquiryType = "inquiry" } = {}) {
  const state = {
    reply: null,
    deliveryStatus: null,
    failureMessage: null,
    inquiryType,
    inquiryStatus: "New",
    revision: "4",
    activity: null,
    committed: 0,
    rolledBack: 0,
  };
  async function execute(sql, params = []) {
      const normalized = sql.toLowerCase().replace(/\s+/g, " ");
      if (normalized.includes("from customer_inquiries")) {
        return [[{
          id: 41,
          customer_name: "Pat Customer",
          email: inquiryEmail,
          subject: "Window inquiry",
          inquiry_type: inquiryType,
        }]];
      }
      if (normalized.startsWith("insert into customer_inquiry_replies")) {
        state.reply = {
          id: 91,
          sender_name: params[2],
          recipient_email: params[3],
          subject: params[4],
          message: params[5],
          delivery_status: "pending",
          created_at: "2026-12-08T09:00:00.000Z",
          sent_at: null,
        };
        return [[state.reply]];
      }
      if (normalized.startsWith("update customer_inquiry_replies") && normalized.includes("delivery_status = 'sent'")) {
        state.reply.delivery_status = "sent";
        state.reply.sent_at = "2026-12-08T09:01:00.000Z";
        state.reply.provider_message_id = params[0];
        state.deliveryStatus = "sent";
        return [[state.reply]];
      }
      if (normalized.startsWith("update customer_inquiry_replies") && normalized.includes("delivery_status = 'failed'")) {
        state.reply.delivery_status = "failed";
        state.failureMessage = params[0];
        state.deliveryStatus = "failed";
        return [[], {}];
      }
      throw new Error(`Unexpected SQL in inquiry reply test: ${sql}`);
  }
  const pool = {
    execute,
    async getConnection() {
      return {
        async beginTransaction() {},
        async execute(sql, params = []) {
          const normalized = sql.toLowerCase().replace(/\s+/g, " ");
          if (normalized.includes("idb_migration_v1")) return [[{ setting_value: "complete" }]];
          if (normalized.includes("state_revision") && normalized.startsWith("select")) {
            return [[{ setting_value: state.revision }]];
          }
          if (normalized.startsWith("select inquiry_type from customer_inquiries")) {
            return [[{ inquiry_type: state.inquiryType }]];
          }
          if (normalized.startsWith("update customer_inquiries")) {
            state.inquiryStatus = params[0];
            return [[{ status: params[0], updated_at: "2026-12-08T09:01:00.000Z" }]];
          }
          if (normalized.startsWith("update customer_inquiry_replies") && normalized.includes("delivery_status = 'sent'")) {
            state.reply.delivery_status = "sent";
            state.reply.sent_at = "2026-12-08T09:01:00.000Z";
            state.reply.provider_message_id = params[0];
            state.deliveryStatus = "sent";
            return [[state.reply]];
          }
          if (normalized.startsWith("insert into activity_logs")) {
            state.activity = params;
            return [[], {}];
          }
          if (normalized.startsWith("insert into app_settings")) {
            state.revision = params[0];
            return [[], {}];
          }
          throw new Error(`Unexpected transaction SQL in inquiry reply test: ${sql}`);
        },
        async commit() {
          state.committed += 1;
        },
        async rollback() {
          state.rolledBack += 1;
        },
        release() {},
      };
    },
  };
  return { pool, state };
}

test("sends and records an inquiry reply using the stored customer email", async () => {
  const { pool, state } = createReplyPool();
  const result = await sendInquiryReply(
    41,
    { message: "We can provide the requested quotation." },
    { id: 7, name: "Staff Member" },
    {
      pool,
      sendEmail: async (message) => {
        assert.equal(message.to, "pat@example.com");
        assert.equal(message.subject, "Re: Window inquiry");
        assert.match(message.text, /Hello Pat Customer/);
        assert.match(message.text, /Regards,\nNick's Glass and Aluminum Fabricator$/);
        return { messageId: "mail-91" };
      },
    },
  );

  assert.equal(result.reply.deliveryStatus, "sent");
  assert.equal(result.reply.senderName, "Staff Member");
  assert.equal(result.reply.message, "We can provide the requested quotation.");
  assert.equal(result.inquiry.status, "Contacted");
  assert.equal(result.revision, 5);
  assert.equal(state.deliveryStatus, "sent");
  assert.equal(state.inquiryStatus, "Contacted");
  assert.equal(state.revision, "5");
  assert.equal(state.reply.provider_message_id, "mail-91");
});

test("automatically marks a quotation as quoted after a successful email", async () => {
  const { pool, state } = createReplyPool({ inquiryType: "quotation" });
  const result = await sendInquiryReply(
    41,
    { message: "Your quotation is attached." },
    { id: 7, name: "Staff Member" },
    { pool, sendEmail: async () => ({ messageId: "quote-mail-91" }) },
  );

  assert.equal(result.inquiry.status, "Quoted");
  assert.equal(state.inquiryStatus, "Quoted");
  assert.match(state.activity[2], /Quoted/);
});

test("records an email delivery failure and reports it to staff", async () => {
  const { pool, state } = createReplyPool();
  const configurationError = new Error("Email is not configured.");
  configurationError.statusCode = 503;

  await assert.rejects(
    sendInquiryReply(
      41,
      { message: "Your quotation is ready." },
      { id: 7, name: "Staff Member" },
      { pool, sendEmail: async () => { throw configurationError; } },
    ),
    (error) => error.statusCode === 503 && /not configured/i.test(error.message),
  );

  assert.equal(state.deliveryStatus, "failed");
  assert.match(state.failureMessage, /not configured/i);
  assert.equal(state.inquiryStatus, "New");
  assert.equal(state.revision, "4");
});

test("does not send a reply when the inquiry has no valid email", async () => {
  const { pool, state } = createReplyPool({ inquiryEmail: null });
  let sendAttempted = false;

  await assert.rejects(
    sendInquiryReply(
      41,
      { message: "A response" },
      { id: 7, name: "Staff Member" },
      {
        pool,
        sendEmail: async () => {
          sendAttempted = true;
        },
      },
    ),
    (error) => error.statusCode === 400 && /valid customer email/i.test(error.message),
  );

  assert.equal(sendAttempted, false);
  assert.equal(state.reply, null);
});

function createInquiryUpdatePool({ revision = "8", notes = "Original note" } = {}) {
  const state = {
    revision,
    notes,
    update: null,
    activity: null,
    committed: 0,
    rolledBack: 0,
    queries: [],
  };
  const pool = {
    async getConnection() {
      return {
        async beginTransaction() {},
        async execute(sql, params = []) {
          const normalized = sql.toLowerCase().replace(/\s+/g, " ");
          state.queries.push(normalized);
          if (normalized.includes("idb_migration_v1")) {
            return [[{ setting_value: "complete" }]];
          }
          if (normalized.includes("state_revision") && normalized.startsWith("select")) {
            return [[{ setting_value: state.revision }]];
          }
          if (normalized.startsWith("select notes from customer_inquiries")) {
            return [[{ notes: state.notes }]];
          }
          if (normalized.startsWith("update customer_inquiries")) {
            state.update = {
              status: params[0],
              notes: params[1],
              updatedBy: params[2],
              id: params[3],
            };
            state.notes = params[1];
            return [[{
              status: params[0],
              notes: params[1],
              updated_at: "2026-12-08T09:00:00.000Z",
            }]];
          }
          if (normalized.startsWith("insert into activity_logs")) {
            state.activity = params;
            return [[], {}];
          }
          if (normalized.startsWith("insert into app_settings")) {
            state.revision = params[0];
            return [[], {}];
          }
          throw new Error(`Unexpected SQL in inquiry update test: ${sql}`);
        },
        async commit() {
          state.committed += 1;
        },
        async rollback() {
          state.rolledBack += 1;
        },
        release() {},
      };
    },
  };
  return { pool, state };
}

test("saves inquiry status and notes without syncing the full application state", async () => {
  const { pool, state } = createInquiryUpdatePool();
  const result = await updateInquiryRecord(
    { id: 7, name: "Staff Member", role: "owner", perms: [] },
    41,
    { status: "Quoted", note: "Sent the quotation.", expectedRevision: 8 },
    pool,
  );

  assert.equal(result.revision, 9);
  assert.equal(result.inquiry.status, "Quoted");
  assert.match(result.inquiry.notes, /Original note/);
  assert.match(result.inquiry.notes, /Staff Member.*Sent the quotation\./);
  assert.equal(state.revision, "9");
  assert.equal(state.committed, 1);
  assert.equal(state.rolledBack, 0);
  assert.equal(state.activity[2], "#41 -> Quoted");
  assert.equal(state.queries.some((sql) => sql.includes("inventory_items")), false);
  assert.equal(state.queries.some((sql) => sql.includes("payroll_runs")), false);
});

test("rejects a stale inquiry save without writing changes", async () => {
  const { pool, state } = createInquiryUpdatePool();

  await assert.rejects(
    updateInquiryRecord(
      { id: 7, name: "Staff Member", role: "owner", perms: [] },
      41,
      { status: "Quoted", note: "", expectedRevision: 7 },
      pool,
    ),
    (error) => error.statusCode === 409,
  );

  assert.equal(state.update, null);
  assert.equal(state.committed, 0);
  assert.equal(state.rolledBack, 1);
});

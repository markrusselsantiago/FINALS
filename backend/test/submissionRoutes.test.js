import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { errorHandler } from "../middleware/errorHandler.js";
import { createSubmissionRoutes } from "../routes/submissionRoutes.js";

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
  const response = await fetch(`${baseUrl}/api/inquiries/41/photo`);

  assert.equal(response.status, 401);
  assert.equal(state.connectionCount, 0);
});

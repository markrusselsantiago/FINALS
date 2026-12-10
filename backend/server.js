import "dotenv/config";
import cors from "cors";
import express from "express";
import { closePool } from "./config/database.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import authRoutes from "./routes/authRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import submissionRoutes from "./routes/submissionRoutes.js";
import stateRoutes from "./routes/stateRoutes.js";

const app = express();
const port = Number(process.env.PORT || 4000);
const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

if (process.env.TRUST_PROXY) {
  // e.g. TRUST_PROXY=1 when the API runs behind one reverse proxy, so rate limiting sees real client IPs.
  const hops = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isInteger(hops) ? hops : process.env.TRUST_PROXY);
}
app.disable("x-powered-by");
app.use((_request, response, next) => {
  response.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  });
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      const error = new Error("Origin is not allowed by CORS.");
      error.statusCode = 403;
      return callback(error);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }),
);
app.use("/api", submissionRoutes);
app.use(express.json({ limit: "20mb" }));

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/state", stateRoutes);
app.get("/", (_request, response) => {
  response.json({
    service: "glass-aluminum-api",
    health: "/api/health",
  });
});
app.get("/api", (_request, response) => {
  response.redirect(307, "/api/health");
});
app.use(notFound);
app.use(errorHandler);

const server = app.listen(port, () => {
  console.log(`Glass & Aluminum API listening on http://localhost:${port}`);
});

function shutdown(signal) {
  console.log(`${signal} received; closing API server.`);
  server.close(async (serverError) => {
    if (serverError) {
      console.error("Could not close the API server cleanly:", serverError);
      process.exitCode = 1;
    }
    try {
      await closePool();
    } catch (error) {
      console.error("Could not close the PostgreSQL connection pool:", error);
      process.exitCode = 1;
    }
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

// ==========================================
// AI Support Service: main entry file (port 5001)
// ==========================================
// Express (REST API) + Socket.IO (live chat) share ONE http server.
// dotenv MUST be loaded first because the other files read process.env.
require("dotenv").config();

const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const { loadEnv } = require("./config/env");
const { notFound, errorHandler } = require("./middleware/errorHandler");

// Builds the Express app. Tests call this directly (no database, no port needed).
function createApp(env) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.clientUrls || true }));
  app.use(express.json({ limit: "50kb" }));

  app.use("/api/support", require("./routes/supportRoutes"));
  app.use("/api/staff", require("./routes/staffRoutes"));
  app.use("/internal", require("./routes/internalRoutes"));

  app.get("/", (req, res) => {
    res.send("AI Support Service is running");
  });

  // Used by Docker health checks.
  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      database:
        mongoose.connection.readyState === 1 ? "connected" : "not connected",
    });
  });

  // These two MUST stay last: unknown URLs -> 404, and every error -> one JSON reply.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}



async function start() {
  const env = loadEnv();

  await mongoose.connect(env.mongoUri);
  console.log("AI Support Service: MongoDB connected");

  const app = createApp(env);
  const server = http.createServer(app);

  require("./sockets/supportSocket").initSocket(server, env.clientUrls);
  console.log("AI Support Service: Socket.IO live chat is on");

  server.listen(env.port, () => {
    console.log(`AI Support Service running on http://localhost:${env.port}`);
  });
}



if (require.main === module) {
  start().catch((error) => {
    console.error("AI Support Service could not start:", error.message);
    process.exit(1);
  });
}

module.exports = { createApp };

// ==========================================
// E-Commerce backend: main entry file
// ==========================================
// Express (REST API) + Socket.IO (live support chat) share ONE http server.
// dotenv MUST be loaded before the routes, because middleware/auth.js reads JWT_SECRET.

const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();

const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const cartRoutes = require("./routes/cartRoutes");
const orderRoutes = require("./routes/orderRoutes");
const supportRoutes = require("./routes/supportRoutes");
const refundRoutes = require("./routes/refundRoutes");
const adminRoutes = require("./routes/adminRoutes");
const staffRoutes = require("./routes/staffRoutes");
const internalRoutes = require("./routes/internalRoutes");
const { notFound, errorHandler } = require("./errors/errorHandler");

const app = express();
app.use(helmet());

// CLIENT_URL in .env (comma separated) limits which websites may call this API.
const allowedOrigins = process.env.CLIENT_URL
  ? process.env.CLIENT_URL.split(",").map((s) => {
      return s.trim();
    })
  : null;
if (!allowedOrigins && process.env.NODE_ENV === "production") {
  throw new Error(
    "CLIENT_URL must be set in production (the website address allowed to call this API)."
  );
}
app.use(cors({ origin: allowedOrigins || true }));
app.use(express.json({ limit: "50kb" }));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);

// When AI_SERVICE_URL is set, customer support (chat, tickets, live chat) is served by the
// ai-support-service on port 5001, so the OLD built-in support routes are switched off.
const useAiService = Boolean(process.env.AI_SERVICE_URL);
if (!useAiService) {
  app.use("/api/support", supportRoutes);
}
app.use("/api/refunds", refundRoutes); // admin refund approvals
app.use("/api/admin", adminRoutes); // admin: staff invitations, staff accounts, monitoring
app.use("/api/staff", staffRoutes); // staff: refund verification (+ old AI help when no AI service)
app.use("/internal", internalRoutes); // ONLY for the ai-support-service (service key + user JWT)

app.get("/", (req, res) => {
  res.send("E-Commerce API is running");
});

// These two MUST stay last: unknown URLs -> 404, and every error -> one JSON reply.
app.use(notFound);
app.use(errorHandler);

// Only start listening when this file is run directly (tests import `app` without starting a server).
if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/ecommerceDB")
    .then(() => {
      return console.log("MongoDB connected successfully");
    })
    .catch((err) => {
      return console.error("MongoDB connection error:", err.message);
    });

  const server = http.createServer(app);
  if (useAiService) {
    console.log(
      `Live chat and AI support are served by ${process.env.AI_SERVICE_URL}`
    );
  } else {
    try {
      require("./sockets/supportSocket").initSocket(server);
      console.log("Socket.IO live chat is on (legacy built-in mode)");
    } catch (err) {
      console.error(
        "Live chat is OFF. Run `npm install` in backend/ (socket.io is missing):",
        err.message
      );
    }
  }

  const PORT = process.env.PORT || 5000;
  server.listen(PORT, () => {
    return console.log(
      `E-Commerce backend running on http://localhost:${PORT}`
    );
  });
}

module.exports = app;

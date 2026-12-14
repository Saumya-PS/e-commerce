// Internal routes: ONLY the main backend may call these (secret AI_INTERNAL_KEY).
// They let the backend push live events and manage staff presence.
const express = require("express");
const router = express.Router();
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const { serviceAuth } = require("../middleware/serviceAuth");
const { forgetUser } = require("../middleware/auth");
const { emitTo, disconnectUser } = require("../utils/realtime");
const handoffService = require("../services/handoffService");
const { requireId } = require("../utils/validate");

// The backend may only push these events, and only to the staff room.
const ALLOWED_EVENTS = ["refund:updated"];

router.use(serviceAuth);

router.post("/emit", (req, res) => {
  const { room, event, payload } = req.body;

  if (room !== "staff" || !ALLOWED_EVENTS.includes(event)) {
    throw new AppError("This live event is not allowed.", 400);
  }

  emitTo(room, event, payload || {});
  res.json({ sent: true });
});

router.post("/disconnect-user", (req, res) => {
  requireId(req.body.userId, "user id");

  forgetUser(req.body.userId);
  disconnectUser(req.body.userId);
  res.json({ disconnected: true });
});

router.post(
  "/release-agent-chats",
  asyncHandler(async (req, res) => {
    requireId(req.body.agentId, "agent id");

    const released = await handoffService.releaseAgentChats(
      req.body.agentId,
      String(req.body.reason || "Agent access removed.").slice(0, 200)
    );

    res.json({ released });
  })
);

module.exports = router;

// Staff tools (agents and admins): refund verification area and AI help.
const express = require("express");
const router = express.Router();
const { verifyToken, isStaff } = require("../middleware/auth");
const { aiStaffLimiter } = require("../middleware/rateLimit");
const tools = require("../controllers/staffToolsController");
const staffController = require("../controllers/staffController");

router.use(verifyToken, isStaff);

router.get("/refunds", tools.listRefunds);
router.get("/refunds/:id", tools.refundDetail);
router.post("/refunds/:id/verify", aiStaffLimiter, tools.verifyRefund);

// Staff AI help moved to the ai-support-service. These old routes only exist in legacy mode.
if (!process.env.AI_SERVICE_URL) {
  router.post("/tickets/:id/ai-summary", aiStaffLimiter, tools.summary);
  router.post("/tickets/:id/ai-suggest", aiStaffLimiter, tools.suggestion);
}

// The audit log stays in this backend (it was also reachable at /api/support/audit-logs).
router.get("/audit-logs", staffController.auditLogs);

module.exports = router;

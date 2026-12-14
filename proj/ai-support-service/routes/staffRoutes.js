// Staff AI help (same paths as the old backend: /api/staff/tickets/:id/ai-...).
const express = require("express");
const router = express.Router();
const { verifyToken, isStaff } = require("../middleware/auth");
const { aiStaffLimiter } = require("../middleware/rateLimit");
const staff = require("../controllers/staffController");

router.use(verifyToken, isStaff);

router.post("/tickets/:id/ai-summary", aiStaffLimiter, staff.summary);
router.post("/tickets/:id/ai-suggest", aiStaffLimiter, staff.suggestion);

module.exports = router;

// Support routes. Each route is one line: path -> (permissions) -> controller function.
const express = require("express");
const router = express.Router();
const { verifyToken, isStaff } = require("../middleware/auth");
const { chatLimiter, otpLimiter } = require("../middleware/rateLimit");
const customer = require("../controllers/supportController");
const staff = require("../controllers/staffController");

router.use(verifyToken);

// ----- customer -----
router.post("/chat", chatLimiter, customer.chat);
router.get("/conversation/:id", customer.getConversation);
router.post("/handoff", customer.handoff);
router.post("/verify-otp", otpLimiter, customer.verifyOtp);
router.post("/resend-otp", otpLimiter, customer.resendOtp);
router.post("/confirm", customer.confirm);
router.get("/tickets/my", customer.myTickets);
router.get("/refunds/my", customer.myRefunds);

// ----- staff (agent or admin) -----
router.get("/action-logs", isStaff, staff.actionLogs);
router.get("/audit-logs", isStaff, staff.auditLogs);
router.get("/tickets", isStaff, staff.listTickets);
router.patch("/tickets/:id", isStaff, staff.updateTicket);
router.get("/tickets/:id/orders", isStaff, staff.customerOrders);
router.post("/tickets/:id/accept", isStaff, staff.acceptChat);
router.post("/tickets/:id/reply", isStaff, staff.replyToTicket);

// customer OR staff (controller checks who is allowed to see which ticket)
router.get("/tickets/:id", customer.getTicket);

module.exports = router;

// Internal routes: ONLY for the ai-support-service (never called by the browser).
//   1. serviceAuth   -> the secret service key must be correct
//   2. verifyToken   -> the customer's forwarded JWT must be valid (user still active)
//   3. isStaff       -> extra check for staff-only routes
const express = require("express");
const router = express.Router();
const { verifyToken, isStaff } = require("../middleware/auth");
const { serviceAuth } = require("../middleware/serviceAuth");
const internal = require("../controllers/internalController");

router.use(serviceAuth);

// Audit events do not need a user token (the service key is enough).
router.post("/audit", internal.writeAudit);

// Everything below needs the forwarded user token.
router.use(verifyToken);

router.get("/auth/me", internal.authMe);
router.get("/orders/my", internal.myOrders);
router.get("/orders/lookup/:ref", internal.lookupOrder);
router.get("/refunds/my", internal.myRefunds);
router.get("/products/search", internal.searchProducts);

router.post("/actions/prepare", internal.prepareAction);
router.post("/actions/verify-otp", internal.verifyActionOtp);
router.post("/actions/resend-otp", internal.resendActionOtp);
router.post("/actions/execute", internal.executeAction);

router.get("/staff/customers/:userId/orders", isStaff, internal.customerOrders);

module.exports = router;

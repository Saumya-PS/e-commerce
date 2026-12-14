// Refund requests: list, approve, reject, mark refunded. Staff (agents AND admins) may do this.
const express = require("express");
const router = express.Router();
const { verifyToken, isStaff } = require("../middleware/auth");
const refunds = require("../controllers/refundController");

router.use(verifyToken, isStaff);
router.get("/", refunds.list);
router.get("/:id", refunds.detail);
router.post("/:id/approve", refunds.approve);
router.post("/:id/reject", refunds.reject);
router.post("/:id/mark-refunded", refunds.markRefunded);

module.exports = router;

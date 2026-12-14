// Admin refund queue: list, view details, approve, reject.
const RefundRequest = require("../models/RefundRequest");
const Order = require("../models/Order");
const AuditLog = require("../models/AuditLog");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const refundService = require("../services/refundService");

const list = asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: String(req.query.status) } : {};
  const refunds = await RefundRequest.find(filter)
    .populate("user", "name email")
    .sort({ createdAt: 1 })
    .limit(200);
  // pending first, high priority first
  refunds.sort((a, b) => {
    return (
      (a.status === "pending_admin" ? 0 : 1) -
        (b.status === "pending_admin" ? 0 : 1) ||
      (a.priority === "high" ? 0 : 1) - (b.priority === "high" ? 0 : 1) ||
      a.createdAt - b.createdAt
    );
  });
  res.json(refunds);
});

// Everything an admin needs to decide.
const detail = asyncHandler(async (req, res) => {
  requireId(req.params.id, "refund id");
  const refund = await RefundRequest.findById(req.params.id)
    .populate("user", "name email")
    .populate("decidedBy", "name")
    .populate("approvals.admin", "name");
  if (!refund) {
    throw new AppError("Refund request not found.", 404);
  }
  const order = await Order.findById(refund.order).lean();
  const history = await RefundRequest.find({
    user: refund.user._id,
    _id: { $ne: refund._id },
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .select("amount status createdAt order");
  const audit = await AuditLog.find({
    targetType: "refund",
    targetId: String(refund._id),
  }).sort({ createdAt: 1 });
  res.json({
    refund,
    order,
    history,
    audit,
  });
});

const decide = (approve) => {
  return asyncHandler(async (req, res) => {
    const result = await refundService.adminDecision({
      refundId: req.params.id,
      admin: req.currentUser,
      approve,
      reason: req.body.reason,
    });
    res.json({
      message: result.message,
      refund: result.refund,
    });
  });
};



const markRefunded = asyncHandler(async (req, res) => {
  const result = await refundService.markRefunded({
    refundId: req.params.id,
    admin: req.currentUser,
    note: req.body.note,
  });
  res.json({
    message: result.message,
    refund: result.refund,
  });
});

module.exports = {
  list,
  detail,
  approve: decide(true),
  reject: decide(false),
  markRefunded,
};

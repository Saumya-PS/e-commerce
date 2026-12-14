// ==========================================
// Internal API (used ONLY by the ai-support-service)
// ==========================================
// Every function here is a thin wrapper around an EXISTING service.
// No business rule is written again in this file.
// The customer id always comes from the forwarded, verified JWT (req.currentUser),
// never from the request body.
const Order = require("../models/Order");
const Product = require("../models/Product");
const RefundRequest = require("../models/RefundRequest");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const { shortRef, summariseOrder } = require("../utils/orderSummary");
const orderService = require("../services/orderService");
const supportActions = require("../services/supportActionService");
const { audit } = require("../services/auditService");

// Only these audit events may be written by the AI service.
const ALLOWED_AUDIT_ACTIONS = [
  "handoff_requested",
  "chat_accepted",
  "chat_released",
  "ticket_status_changed",
  "ai_summary_requested",
  "ai_reply_suggested",
];

// Who is this token? Role and active flag are read from the DATABASE.
const authMe = asyncHandler(async (req, res) => {
  const user = req.currentUser;

  res.json({
    id: String(user._id),
    name: user.name,
    email: user.email,
    isAdmin: Boolean(user.isAdmin),
    isAgent: Boolean(user.isAgent),
    isActive: user.isActive !== false,
  });
});

const myOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.currentUser._id })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  res.json(orders.map(summariseOrder));
});

// One order of the signed-in customer, found by short reference.
const lookupOrder = asyncHandler(async (req, res) => {
  const orderId = await orderService.resolveOrderId(
    req.currentUser._id,
    req.params.ref
  );

  if (!orderId) {
    throw new AppError("I could not find that order in your account.", 404);
  }

  const order = await Order.findOne({
    _id: orderId,
    user: req.currentUser._id,
  }).lean();

  if (!order) {
    throw new AppError("I could not find that order in your account.", 404);
  }

  res.json(summariseOrder(order));
});

const myRefunds = asyncHandler(async (req, res) => {
  const refunds = await RefundRequest.find({ user: req.currentUser._id })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  res.json(
    refunds.map((refund) => {
      return {
        orderRef: shortRef(refund.order),
        amount: refund.amount,
        status: refund.status,
        decisionReason: refund.decisionReason,
      };
    })
  );
});

const searchProducts = asyncHandler(async (req, res) => {
  // Escape special characters so the text cannot act as a regular expression.
  const query = String(req.query.q || "")
    .trim()
    .slice(0, 100)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  if (!query) {
    return res.json([]);
  }

  const products = await Product.find({
    $or: [
      {
        name: {
          $regex: query,
          $options: "i",
        },
      },
      {
        description: {
          $regex: query,
          $options: "i",
        },
      },
      {
        category: {
          $regex: query,
          $options: "i",
        },
      },
    ],
  })
    .limit(6)
    .lean();

  res.json(
    products.map((product) => {
      return {
        name: product.name,
        price: product.price,
        stock: product.stock,
        category: product.category,
      };
    })
  );
});

// ----- OTP + sensitive actions (rules live in supportActionService) -----

// Turns the order reference the AI gave into a real id inside THIS customer's orders.
async function realOrderId(req) {
  const orderId = await orderService.resolveOrderId(
    req.currentUser._id,
    req.body.orderRef || req.body.orderId
  );

  if (!orderId) {
    throw new AppError(
      "I could not find that order in your account. Please check the order reference.",
      404
    );
  }

  return orderId;
}



const prepareAction = asyncHandler(async (req, res) => {
  const orderId = await realOrderId(req);

  const prepared = await supportActions.prepare({
    userId: req.currentUser._id,
    type: req.body.type,
    orderId,
    field: req.body.field,
    newValue: req.body.newValue,
    reason: req.body.reason,
  });

  res.json(prepared);
});

const verifyActionOtp = asyncHandler(async (req, res) => {
  requireId(req.body.orderId, "order id");

  await supportActions.verifyOtp({
    userId: req.currentUser._id,
    type: req.body.type,
    orderId: req.body.orderId,
    code: req.body.code,
  });

  res.json({ verified: true });
});

const resendActionOtp = asyncHandler(async (req, res) => {
  requireId(req.body.orderId, "order id");

  const otpSentTo = await supportActions.resendOtp({
    userId: req.currentUser._id,
    type: req.body.type,
    orderId: req.body.orderId,
  });

  res.json({ otpSentTo });
});

const executeAction = asyncHandler(async (req, res) => {
  requireId(req.body.orderId, "order id");

  const message = await supportActions.execute({
    userId: req.currentUser._id,
    type: req.body.type,
    orderId: req.body.orderId,
    field: req.body.field,
    newValue: req.body.newValue,
    reason: req.body.reason,
    conversationId: req.body.conversationId,
  });

  res.json({ message });
});

// ----- staff only -----

// Read-only order list of the customer behind a ticket (staff dashboard + staff AI).
const customerOrders = asyncHandler(async (req, res) => {
  requireId(req.params.userId, "user id");

  const orders = await Order.find({ user: req.params.userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json(
    orders.map((order) => {
      return {
        id: String(order._id),
        shortId: shortRef(order._id),
        status: order.status,
        paymentStatus: order.paymentStatus,
        totalAmount: order.totalAmount,
        refundedAmount: order.refundedAmount || 0,
        createdAt: order.createdAt,
        items: (order.items || []).map((item) => {
          return `${item.quantity}x ${item.name}`;
        }),
      };
    })
  );
});

// ----- audit log (the audit log stays in the main database) -----

const writeAudit = asyncHandler(async (req, res) => {
  const { action, actor, actorType, targetType, targetId, details } = req.body;

  if (!ALLOWED_AUDIT_ACTIONS.includes(action)) {
    throw new AppError("This audit action is not allowed.", 400);
  }

  await audit({
    actor: actor || undefined,
    actorType:
      actorType === "staff" || actorType === "system" ? actorType : "customer",
    action,
    targetType,
    targetId,
    details,
  });

  res.status(201).json({ saved: true });
});

module.exports = {
  authMe,
  myOrders,
  lookupOrder,
  myRefunds,
  searchProducts,
  prepareAction,
  verifyActionOtp,
  resendActionOtp,
  executeAction,
  customerOrders,
  writeAudit,
};

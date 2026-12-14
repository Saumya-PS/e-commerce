// ==========================================
// Order Routes
// ==========================================
// "checkout" turns the user's current cart into an Order, then empties the cart.
// Users can view their own past orders.
// Admins can view ALL orders from every user (for the admin dashboard).

const express = require("express");
const router = express.Router();
const User = require("../models/User");
const Order = require("../models/Order");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const { verifyToken, isAdmin } = require("../middleware/auth");
const { audit } = require("../services/auditService");
const checkoutService = require("../services/checkoutService");

// The only statuses an order may have (typos would break refund and cancel rules).
const ORDER_STATUSES = ["placed", "shipped", "delivered", "cancelled"];

// POST - checkout (create an order from the current cart; see services/checkoutService.js)
// Returns { order }.
router.post(
  "/checkout",
  verifyToken,
  asyncHandler(async (req, res) => {
    res.status(201).json(await checkoutService.startCheckout(req.user.userId));
  })
);

// GET - logged in user's own orders
router.get(
  "/my-orders",
  verifyToken,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ user: req.user.userId }).sort({
      createdAt: -1,
    });
    res.status(200).json(orders);
  })
);

// GET - ALL orders from every user (admin only, for the admin dashboard)
router.get(
  "/all",
  verifyToken,
  isAdmin,
  asyncHandler(async (req, res) => {
    const orders = await Order.find()
      .populate("user", "name email")
      .sort({ createdAt: -1 });
    res.status(200).json(orders);
  })
);

// PUT - update order status (admin only), e.g. mark as "shipped"
router.put(
  "/:id/status",
  verifyToken,
  isAdmin,
  asyncHandler(async (req, res) => {
    requireId(req.params.id, "order id");
    const status = String(req.body.status || "").toLowerCase();
    if (!ORDER_STATUSES.includes(status)) {
      throw new AppError(
        `Status must be one of: ${ORDER_STATUSES.join(", ")}.`,
        400
      );
    }

    const before = await Order.findById(req.params.id);
    if (!before) {
      throw new AppError("Order not found", 404);
    }
    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );

    await audit({
      actor: req.currentUser._id,
      actorType: "staff",
      action: "order_status_changed",
      targetType: "order",
      targetId: before._id,
      before: { status: before.status },
      after: { status },
    });
    res.status(200).json(updatedOrder);
  })
);

module.exports = router;

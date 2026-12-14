// ==========================================
// Order Model
// ==========================================
// When a user checks out their cart, we create an Order.
// We save a snapshot of the items (name + price at the time of order),
// so if the product price changes later, old orders still show the
// price the user actually paid.

const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
  },
  name: String,
  price: Number,
  quantity: Number,
});

const orderSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  items: [orderItemSchema],
  totalAmount: {
    type: Number,
    required: true,
  },
  status: {
    type: String,
    default: "placed", // could be: placed, shipped, delivered, cancelled
  },
  // paid or refunded (there is no online payment gateway, checkout saves the order as paid)
  paymentStatus: {
    type: String,
    default: "paid",
  },
  paymentMethod: {
    type: String,
    default: "none",
  },
  paidAt: Date,
  refundedAmount: {
    type: Number,
    default: 0,
  },
  // The only fields the AI assistant is allowed to edit (see config/settings.js)
  shippingAddress: {
    type: String,
    default: "",
  },
  note: {
    type: String,
    default: "",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("Order", orderSchema);

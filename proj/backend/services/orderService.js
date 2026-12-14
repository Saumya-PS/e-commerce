// Order cancel / edit rules. Everything is checked against the database + config.
const Order = require("../models/Order");
const AppError = require("../errors/AppError");
const settings = require("../config/settings");
const { requireId, cleanText } = require("../utils/validate");
const { audit } = require("./auditService");

async function findMyOrder(userId, orderId) {
  requireId(orderId, "order id");
  const order = await Order.findOne({
    _id: orderId,
    user: userId,
  }); // ownership check
  if (!order) {
    throw new AppError("I could not find that order in your account.", 404);
  }
  return order;
}



const statusOf = (order) => {
  return String(order.status).toLowerCase();
};



async function checkCancel(userId, orderId) {
  const order = await findMyOrder(userId, orderId);
  if (!settings.order.cancellableStatuses.includes(statusOf(order))) {
    throw new AppError(
      `This order cannot be cancelled because its status is "${order.status}".`,
      409
    );
  }
  return order;
}



async function checkEdit(userId, orderId, field, newValue) {
  if (!settings.order.editableFields.includes(field)) {
    throw new AppError(
      `You can only change: ${settings.order.editableFields.join(", ")}.`,
      400
    );
  }
  const value = cleanText(newValue, settings.order.maxFieldLength, "New value");
  const order = await findMyOrder(userId, orderId);
  if (!settings.order.editableStatuses.includes(statusOf(order))) {
    throw new AppError(
      `This order can no longer be edited because its status is "${order.status}".`,
      409
    );
  }
  return {
    order,
    value,
  };
}



async function cancelOrder(userId, orderId) {
  const order = await checkCancel(userId, orderId);
  const before = order.status;
  order.status = "cancelled";
  await order.save();
  await audit({
    actor: userId,
    action: "order_cancelled",
    targetType: "order",
    targetId: order._id,
    before: { status: before },
    after: { status: "cancelled" },
  });
  return order;
}



async function editOrder(userId, orderId, field, newValue) {
  const { order, value } = await checkEdit(userId, orderId, field, newValue);
  const before = order[field];
  order[field] = value;
  await order.save();
  await audit({
    actor: userId,
    action: "order_edited",
    targetType: "order",
    targetId: order._id,
    before: { [field]: before },
    after: { [field]: value },
  });
  return order;
}



// The AI may pass a short reference (last characters) or a full id.
// It is ALWAYS resolved inside THIS customer's own orders, so another
// customer's order can never be reached. Returns the full id or null.
async function resolveOrderId(userId, ref) {
  const text = String(ref || "").trim();

  if (/^[a-fA-F0-9]{24}$/.test(text)) {
    return text;
  }

  if (!/^[a-fA-F0-9]{4,24}$/.test(text)) {
    return null;
  }

  const orders = await Order.find({ user: userId }).select("_id").lean();
  const matches = orders.filter((order) => {
    return String(order._id).toUpperCase().endsWith(text.toUpperCase());
  });

  return matches.length === 1 ? String(matches[0]._id) : null;
}



module.exports = {
  resolveOrderId,
  findMyOrder,
  checkCancel,
  checkEdit,
  cancelOrder,
  editOrder,
};

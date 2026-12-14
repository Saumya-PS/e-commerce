// ==========================================
// Order summary helpers
// ==========================================
// Turns an order into a small plain object that is safe to show to a customer
// or to the AI: products, quantities and amounts only. No internal ids.

// Short, customer-friendly order reference (last 8 characters of the id).
function shortRef(id) {
  return String(id).slice(-8).toUpperCase();
}



// Turns an order into a small plain object.
function summariseOrder(order) {
  return {
    orderRef: shortRef(order._id),
    status: order.status,
    paymentStatus: order.paymentStatus,
    placedOn: order.createdAt,
    products: order.items.map((item) => {
      return {
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        lineTotal: Math.round(item.price * item.quantity * 100) / 100,
      };
    }),
    orderTotal: order.totalAmount,
    refundedAmount: order.refundedAmount || 0,
  };
}



module.exports = {
  shortRef,
  summariseOrder,
};

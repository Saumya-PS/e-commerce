// ==========================================
// Checkout
// ==========================================
// There is no online payment gateway. When the customer checks out, the cart becomes an order
// and the order is saved as "paid" (the shop records the payment itself).
// The price is ALWAYS calculated here from the stored product prices, never taken from the browser.
const User = require("../models/User");
const Order = require("../models/Order");
const AppError = require("../errors/AppError");
const { audit } = require("./auditService");

async function startCheckout(userId) {
  const user = await User.findById(userId).populate("cart.product");

  // Skip products that were deleted after being added to the cart.
  const cartItems = user.cart.filter((item) => {
    return item.product;
  });
  if (cartItems.length === 0) {
    throw new AppError("Your cart is empty", 400);
  }

  const items = cartItems.map((item) => {
    return {
      product: item.product._id,
      name: item.product.name,
      price: item.product.price,
      quantity: item.quantity,
    };
  });

  // Add up price x quantity, rounded to 2 decimals.
  const total = items.reduce((sum, item) => {
    return sum + item.price * item.quantity;
  }, 0);
  const totalAmount = Math.round(total * 100) / 100;

  const order = await Order.create({
    user: user._id,
    items,
    totalAmount,
    paymentStatus: "paid",
    paymentMethod: "none",
    paidAt: new Date(),
  });

  // The order now holds the items, so the cart is emptied.
  user.cart = [];
  await user.save();

  await audit({
    actor: user._id,
    action: "checkout_completed",
    targetType: "order",
    targetId: order._id,
    after: { totalAmount },
  });
  return { order };
}



module.exports = { startCheckout };

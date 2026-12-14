// ==========================================
// Cart Routes
// ==========================================
// The cart is stored directly on the User document (see User.js).
// All these routes need the user to be logged in.
// Errors are thrown as AppError and answered by the central error handler.

const express = require("express");
const router = express.Router();
const User = require("../models/User");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const { verifyToken } = require("../middleware/auth");

// A cart quantity must be a whole number from 1 to 99.
function checkQuantity(quantity) {
  const n = quantity === undefined ? 1 : Number(quantity);
  if (!Number.isInteger(n) || n < 1 || n > 99) {
    throw new AppError("Quantity must be a whole number from 1 to 99.", 400);
  }
  return n;
}



async function populatedCart(userId) {
  const user = await User.findById(userId).populate("cart.product");
  return user ? user.cart : [];
}



// GET the logged-in user's cart (with product details populated)
router.get(
  "/",
  verifyToken,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.userId).populate("cart.product");
    if (!user) {
      throw new AppError("User not found. Please log in again.", 404);
    }
    res.status(200).json(user.cart || []);
  })
);

// POST - add a product to the cart (or increase quantity if it's already there)
router.post(
  "/add",
  verifyToken,
  asyncHandler(async (req, res) => {
    const productId = requireId(req.body.productId, "product id");
    const quantity = checkQuantity(req.body.quantity);
    const user = await User.findById(req.user.userId);

    const existingItem = user.cart.find((item) => {
      return item.product.toString() === productId;
    });
    if (existingItem) {
      existingItem.quantity += quantity;
    } else {
      user.cart.push({
        product: productId,
        quantity,
      });
    }

    await user.save();
    res.status(200).json(await populatedCart(req.user.userId));
  })
);

// PUT - update the quantity of a cart item
router.put(
  "/update",
  verifyToken,
  asyncHandler(async (req, res) => {
    const productId = requireId(req.body.productId, "product id");
    const quantity = checkQuantity(req.body.quantity);
    const user = await User.findById(req.user.userId);

    const item = user.cart.find((i) => {
      return i.product.toString() === productId;
    });
    if (!item) {
      throw new AppError("Item not found in cart", 404);
    }

    item.quantity = quantity;
    await user.save();
    res.status(200).json(await populatedCart(req.user.userId));
  })
);

// DELETE - remove a product from the cart
router.delete(
  "/remove/:productId",
  verifyToken,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.userId);
    user.cart = user.cart.filter((item) => {
      return item.product.toString() !== req.params.productId;
    });
    await user.save();
    res.status(200).json(await populatedCart(req.user.userId));
  })
);

module.exports = router;

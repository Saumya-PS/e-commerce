// ==========================================
// Product Routes
// ==========================================
// GET routes are public (anyone can view products - no login needed).
// POST / PUT / DELETE are for admins only (used by the Admin Dashboard).

const express = require("express");
const router = express.Router();
const Product = require("../models/Product");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const { verifyToken, isAdmin } = require("../middleware/auth");

// Only these fields may be written from a request body (stops "mass assignment").
const PRODUCT_FIELDS = [
  "name",
  "description",
  "price",
  "imageUrl",
  "category",
  "stock",
];
const pickProductFields = (body) => {
  return Object.fromEntries(
    PRODUCT_FIELDS.filter((f) => {
      return body[f] !== undefined;
    }).map((f) => {
      return [f, body[f]];
    })
  );
};



// GET all products (public) - supports optional ?category= filter
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.category && req.query.category !== "all") {
      filter.category = String(req.query.category); // String() blocks query-object injection
    }
    const products = await Product.find(filter).sort({ createdAt: -1 });
    res.status(200).json(products);
  })
);

// GET a single product by id (public)
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    requireId(req.params.id, "product id");
    const product = await Product.findById(req.params.id);
    if (!product) {
      throw new AppError("Product not found", 404);
    }
    res.status(200).json(product);
  })
);

// POST - add a new product (admin only)
router.post(
  "/",
  verifyToken,
  isAdmin,
  asyncHandler(async (req, res) => {
    const data = pickProductFields(req.body);
    if (!data.name || !data.price) {
      throw new AppError("Name and price are required", 400);
    }
    const savedProduct = await new Product(data).save();
    res.status(201).json(savedProduct);
  })
);

// PUT - update a product (admin only)
router.put(
  "/:id",
  verifyToken,
  isAdmin,
  asyncHandler(async (req, res) => {
    requireId(req.params.id, "product id");
    const updatedProduct = await Product.findByIdAndUpdate(
      req.params.id,
      pickProductFields(req.body),
      {
        new: true,
        runValidators: true,
      }
    );
    if (!updatedProduct) {
      throw new AppError("Product not found", 404);
    }
    res.status(200).json(updatedProduct);
  })
);

// DELETE - remove a product (admin only)
router.delete(
  "/:id",
  verifyToken,
  isAdmin,
  asyncHandler(async (req, res) => {
    requireId(req.params.id, "product id");
    const deletedProduct = await Product.findByIdAndDelete(req.params.id);
    if (!deletedProduct) {
      throw new AppError("Product not found", 404);
    }
    res.status(200).json({ message: "Product deleted successfully" });
  })
);

module.exports = router;

// ==========================================
// Auth Routes: register (customers only), login, staff activation, current user
// ==========================================
// Public registration ALWAYS creates a normal customer. Any role sent by the browser is ignored.
// Admins are created with `npm run create-admin`; staff join through an admin invitation:
// the admin gives them an employee ID (roll number) + a 4-digit PIN, and they set their own password.

const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const settings = require("../config/settings");
const { cleanText } = require("../utils/validate");
const { checkEmail, checkPassword } = require("../utils/credentials");
const { verifyToken, issueToken } = require("../middleware/auth");
const {
  loginLimiter,
  registerLimiter,
  pinLimiter,
} = require("../middleware/rateLimit");
const staffService = require("../services/staffService");
const { audit } = require("../services/auditService");

// REGISTER (customers only)
router.post(
  "/register",
  registerLimiter,
  asyncHandler(async (req, res) => {
    const name = cleanText(req.body.name, 80, "Name");
    const email = checkEmail(req.body.email);
    const password = checkPassword(req.body.password);

    if (await User.findOne({ email })) {
      throw new AppError("User already exists with this email", 400);
    }

    // Only name, email and password are used. isAdmin / isAgent can never come from the request.
    await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
    });
    res.status(201).json({ message: "User registered successfully" });
  })
);

// LOGIN (customers, staff and admins)
router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    if (!req.body.email || !req.body.password) {
      throw new AppError("Please fill all fields", 400);
    }
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);

    const user = await User.findOne({ email });
    // Same message for unknown email and wrong password (does not reveal which emails exist).
    if (!user) {
      throw new AppError("Invalid email or password", 400);
    }

    if (user.lockUntil && user.lockUntil > new Date()) {
      throw new AppError(
        "Too many failed logins. Please try again in a few minutes.",
        423
      );
    }

    if (!(await bcrypt.compare(password, user.password))) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= settings.login.maxFailures) {
        user.lockUntil = new Date(
          Date.now() + settings.login.lockMinutes * 60 * 1000
        );
        user.failedLogins = 0;
        await audit({
          actor: user._id,
          actorType: user.isAdmin || user.isAgent ? "staff" : "customer",
          action: "login_locked",
          targetType: "user",
          targetId: user._id,
        });
      }
      await user.save();
      throw new AppError("Invalid email or password", 400);
    }

    if (user.isActive === false) {
      throw new AppError(
        "This account has been deactivated. Please contact an administrator.",
        403
      );
    }

    user.failedLogins = 0;
    user.lockUntil = undefined;
    await user.save();

    user.lastLoginAt = new Date();
    await user.save();
    if (user.isAdmin || user.isAgent) {
      await audit({
        actor: user._id,
        actorType: "staff",
        action: "staff_login",
        targetType: "user",
        targetId: user._id,
      });
    }

    // isAdmin / isAgent here are only to decide which menu to SHOW. The backend never trusts them.
    res.status(200).json({
      message: "Login successful",
      token: issueToken(user),
      name: user.name,
      isAdmin: user.isAdmin,
      isAgent: user.isAgent,
    });
  })
);

// STAFF ACTIVATION: email + employee ID + 4-digit PIN (both from the admin) + the new password the staff member chooses
router.post(
  "/staff/activate",
  pinLimiter,
  asyncHandler(async (req, res) => {
    const result = await staffService.activate({
      email: req.body.email,
      employeeId: req.body.employeeId,
      pin: req.body.pin,
      password: req.body.password,
    });
    res.status(201).json(result);
  })
);

// GET current logged-in user's basic info
router.get(
  "/me",
  verifyToken,
  asyncHandler(async (req, res) => {
    const { _id, name, email, isAdmin, isAgent } = req.currentUser;
    res.status(200).json({
      _id,
      name,
      email,
      isAdmin,
      isAgent,
    });
  })
);

module.exports = router;

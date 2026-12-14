// Creates (or promotes) an admin account. Admins can NOT be created from the website.
// Usage:  ADMIN_NAME="Owner" ADMIN_EMAIL=owner@shop.com ADMIN_PASSWORD='Str0ngPass1' npm run create-admin
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { checkEmail, checkPassword } = require("../utils/credentials");

async function main() {
  const email = checkEmail(process.env.ADMIN_EMAIL);
  const password = checkPassword(process.env.ADMIN_PASSWORD);
  const name = process.env.ADMIN_NAME || "Admin";
  await mongoose.connect(
    process.env.MONGO_URI || "mongodb://127.0.0.1:27017/ecommerceDB"
  );

  const existing = await User.findOne({ email });
  if (existing) {
    existing.isAdmin = true;
    existing.isActive = true;
    await existing.save();
    console.log(
      `Existing user ${email} is now an admin. (Password unchanged.)`
    );
  } else {
    await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
      isAdmin: true,
    });
    console.log(`Admin ${email} created.`);
  }
  await mongoose.disconnect();
}



main().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});

// Run with: npm test   (no database needed - these test the pure rules)
// JWT_SECRET is required by middleware/auth.js, so give the tests a throw-away one.
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-secret-not-for-production";
const test = require("node:test");
const assert = require("node:assert");
const { decideRoute, approvalsNeeded } = require("../services/refundService");
const { hashCode } = require("../services/otpService");
const { round2, maskEmail, cleanText } = require("../utils/validate");
const AppError = require("../errors/AppError");
const { errorHandler } = require("../errors/errorHandler");

test("every refund goes to an admin (nothing is paid automatically)", () => {
  assert.strictEqual(decideRoute(), "admin");
  assert.strictEqual(decideRoute(10, []), "admin");
});
test("two approvals above second threshold", () => {
  assert.strictEqual(approvalsNeeded(10000, 10000), 1);
  assert.strictEqual(approvalsNeeded(10001, 10000), 2);
});
test("otp hash is stable and not the code", () => {
  assert.strictEqual(hashCode("123456"), hashCode("123456"));
  assert.notStrictEqual(hashCode("123456"), "123456");
  assert.notStrictEqual(hashCode("123456"), hashCode("123457"));
});
test("helpers", () => {
  assert.strictEqual(round2(10.005 + 0.1), 10.11);
  assert.strictEqual(maskEmail("abc@gmail.com"), "a***@gmail.com");
  assert.throws(() => {
    return cleanText("  ", 10);
  }, AppError);
  assert.throws(() => {
    return cleanText("x".repeat(11), 10);
  }, AppError);
});
test("central error handler: AppError shows message, unknown error is hidden", () => {
  const out = {};
  const res = {
    status(c) {
      out.code = c;
      return this;
    },
    json(b) {
      out.body = b;
    },
  };
  errorHandler(new AppError("Nope", 403), {}, res, () => {});
  assert.deepStrictEqual([out.code, out.body.message], [403, "Nope"]);
  const log = console.error;
  console.error = () => {};
  errorHandler(new Error("secret db detail"), {}, res, () => {});
  console.error = log;
  assert.strictEqual(out.code, 500);
  assert.ok(!out.body.message.includes("secret"));
});
test("every backend file loads without errors", () => {
  [
    "../routes/supportRoutes",
    "../routes/refundRoutes",
    "../routes/authRoutes",
    "../routes/adminRoutes",
    "../routes/staffRoutes",
    "../routes/cartRoutes",
    "../routes/orderRoutes",
    "../routes/productRoutes",
    "../services/aiSupportService",
    "../services/handoffService",
    "../services/actionService",
    "../services/staffService",
    "../services/refundVerificationService",
    "../services/staffAiService",
    "../sockets/permissions",
  ].forEach((f) => {
    return require(f);
  });
});

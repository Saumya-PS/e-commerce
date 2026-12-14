// Pure tests: no database needed.
const test = require("node:test");
const assert = require("node:assert");
const { generatePin, inviteState } = require("../utils/staffPin");
const {
  checkEmail,
  checkPassword,
  checkEmployeeId,
} = require("../utils/credentials");
const AppError = require("../errors/AppError");

test("PIN is always exactly 4 digits (leading zeros kept)", () => {
  for (let i = 0; i < 2000; i++) {
    assert.match(generatePin(), /^\d{4}$/);
  }
});

test("PINs are not all the same (random source works)", () => {
  const seen = new Set(Array.from({ length: 200 }, generatePin));
  assert.ok(seen.size > 100);
});

test("invite state: pending, expired, locked, used", () => {
  const future = new Date(Date.now() + 60000);
  const past = new Date(Date.now() - 60000);
  assert.strictEqual(
    inviteState({
      status: "pending",
      expiresAt: future,
      attempts: 0,
    }),
    "pending"
  );
  assert.strictEqual(
    inviteState({
      status: "pending",
      expiresAt: past,
      attempts: 0,
    }),
    "expired"
  );
  assert.strictEqual(
    inviteState({
      status: "pending",
      expiresAt: future,
      attempts: 5,
    }),
    "locked"
  );
  assert.strictEqual(
    inviteState({
      status: "used",
      expiresAt: future,
      attempts: 1,
    }),
    "used"
  );
  assert.strictEqual(
    inviteState({
      status: "revoked",
      expiresAt: future,
      attempts: 0,
    }),
    "revoked"
  );
});

test("email and password rules", () => {
  assert.strictEqual(checkEmail("  Staff@Shop.COM "), "staff@shop.com");
  assert.throws(() => {
    return checkEmail("not-an-email");
  }, AppError);
  assert.strictEqual(checkPassword("abcdef12"), "abcdef12");
  assert.throws(() => {
    return checkPassword("short1");
  }, AppError);
  assert.throws(() => {
    return checkPassword("allletters");
  }, AppError);
  assert.throws(() => {
    return checkPassword("12345678");
  }, AppError);
  assert.throws(() => {
    return checkPassword("a1".repeat(40));
  }, AppError); // longer than bcrypt's 72-byte limit
});

test("employee ID rules", () => {
  assert.strictEqual(checkEmployeeId("  emp-101 "), "EMP-101");
  assert.strictEqual(checkEmployeeId("A7"), "A7");
  assert.throws(() => {
    return checkEmployeeId("");
  }, AppError);
  assert.throws(() => {
    return checkEmployeeId("X");
  }, AppError); // too short
  assert.throws(() => {
    return checkEmployeeId("has space");
  }, AppError);
  assert.throws(() => {
    return checkEmployeeId("a".repeat(21));
  }, AppError); // too long
});

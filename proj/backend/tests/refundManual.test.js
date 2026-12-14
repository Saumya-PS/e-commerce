const test = require("node:test");
const assert = require("node:assert");
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-secret-test-secret-123";

const Order = require("../models/Order");
const RefundRequest = require("../models/RefundRequest");
const AuditLog = require("../models/AuditLog");
const refundService = require("../services/refundService");
AuditLog.create = async () => {
  return {};
};

test("mark as refunded: only an approved refund, updates the order balance, needs a note", async () => {
  let orderUpdate;
  Order.updateOne = async (...args) => {
    orderUpdate = args;
  };
  RefundRequest.findOneAndUpdate = async (filter, update) => {
    assert.strictEqual(filter.status, "approved"); // pending / rejected / already paid cannot be marked
    return {
      _id: "r1",
      order: "o1",
      amount: 250,
      ...update,
    };
  };
  const admin = { _id: "a1" };

  await assert.rejects(() => {
    return refundService.markRefunded({
      refundId: "64b0c0ffee00112233445566",
      admin,
      note: "",
    });
  });
  const result = await refundService.markRefunded({
    refundId: "64b0c0ffee00112233445566",
    admin,
    note: "Bank transfer 12 Dec",
  });
  assert.strictEqual(result.refund.status, "paid");
  assert.strictEqual(orderUpdate[1].$inc.refundedAmount, 250);
  assert.strictEqual(orderUpdate[1].$set.paymentStatus, "refunded");

  RefundRequest.findOneAndUpdate = async () => {
    return null;
  };
  await assert.rejects(() => {
    return refundService.markRefunded({
      refundId: "64b0c0ffee00112233445566",
      admin,
      note: "again",
    });
  }, /Only an approved refund/);
});

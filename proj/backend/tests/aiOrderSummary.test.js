const test = require("node:test");
const assert = require("node:assert");

// Only checks the pure helper, so no database or API key is needed.
const { summariseOrder, shortRef } = require("../services/aiSupportService");

test("order summary shows products, quantity and amounts but no internal id", () => {
  const order = {
    _id: "64b0c0ffee00112233445566",
    status: "placed",
    paymentStatus: "paid",
    createdAt: new Date("2026-01-01"),
    totalAmount: 5178,
    items: [
      {
        name: "Bluetooth Adapter",
        quantity: 2,
        price: 2589,
        product: "x1",
      },
    ],
  };
  const result = summariseOrder(order);
  assert.strictEqual(result.orderRef, shortRef(order._id));
  assert.strictEqual(result.orderRef, "33445566".toUpperCase());
  assert.deepStrictEqual(result.products, [
    {
      name: "Bluetooth Adapter",
      quantity: 2,
      unitPrice: 2589,
      lineTotal: 5178,
    },
  ]);
  assert.strictEqual(result.orderTotal, 5178);
  assert.ok(!JSON.stringify(result).includes(order._id));
});

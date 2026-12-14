// Pure tests for the GREEN / RED refund verification rules.
const test = require("node:test");
const assert = require("node:assert");
const { evaluateRefund, basicExplanation } = require("../utils/refundRules");

const now = new Date("2026-12-12T10:00:00Z");
const daysAgo = (n) => {
  return new Date(now.getTime() - n * 86400000);
};



// A clean order + refund request. Each test changes one thing.
const baseOrder = () => {
  return {
    _id: "o1",
    user: "u1",
    status: "delivered",
    paymentStatus: "paid",
    totalAmount: 12000,
    refundedAmount: 0,
    createdAt: daysAgo(5),
    items: [
      {
        price: 6000,
        quantity: 2,
      },
    ],
  };
};



const baseRefund = () => {
  return {
    _id: "r1",
    user: "u1",
    order: "o1",
    amount: 12000,
    reason: "Item arrived damaged",
  };
};



const run = (over = {}) => {
  return evaluateRefund({
    refund: baseRefund(),
    order: baseOrder(),
    otherRefunds: [],
    recentRefunds: 0,
    recentCancellations: 0,
    now,
    ...over,
  });
};



const failedKeys = (v) => {
  return v.checks
    .filter((c) => {
      return !c.passed;
    })
    .map((c) => {
      return c.key;
    });
};



test("clean request is GREEN and flagged as a full check at 10,000+", () => {
  const v = run();
  assert.strictEqual(v.result, "GREEN");
  assert.strictEqual(v.fullCheck, true);
  assert.deepStrictEqual(failedKeys(v), []);
  assert.match(basicExplanation(v), /does not approve/);
});

test("amount below the threshold is not a full check", () => {
  const v = run({
    refund: {
      ...baseRefund(),
      amount: 9000,
    },
    order: {
      ...baseOrder(),
      totalAmount: 9000,
      items: [
        {
          price: 9000,
          quantity: 1,
        },
      ],
    },
  });
  assert.strictEqual(v.fullCheck, false);
});

test("order owned by someone else -> RED", () => {
  const v = run({
    order: {
      ...baseOrder(),
      user: "u2",
    },
  });
  assert.strictEqual(v.result, "RED");
  assert.ok(failedKeys(v).includes("ownership"));
});

test("missing order -> RED with a clear reason", () => {
  const v = run({ order: null });
  assert.strictEqual(v.result, "RED");
  assert.deepStrictEqual(failedKeys(v), ["order_found"]);
});

test("order not delivered or cancelled -> RED", () => {
  return assert.ok(
    failedKeys(
      run({
        order: {
          ...baseOrder(),
          status: "shipped",
        },
      })
    ).includes("order_status")
  );
});
test("payment not 'paid' -> RED", () => {
  return assert.ok(
    failedKeys(
      run({
        order: {
          ...baseOrder(),
          paymentStatus: "refunded",
        },
      })
    ).includes("payment_state")
  );
});

test("amount that differs from the backend-calculated amount -> RED", () => {
  const v = run({
    refund: {
      ...baseRefund(),
      amount: 15000,
    },
  });
  assert.ok(failedKeys(v).includes("amount_matches"));
  assert.match(v.reasons.join(" "), /eligible amount is INR 12000/);
});

test("already-refunded part is subtracted from the eligible amount", () => {
  const order = {
    ...baseOrder(),
    refundedAmount: 2000,
  };
  const v = run({
    order,
    refund: {
      ...baseRefund(),
      amount: 10000,
    },
    otherRefunds: [
      {
        amount: 2000,
        status: "paid",
      },
    ],
  });
  assert.ok(!failedKeys(v).includes("amount_matches"));
  assert.ok(!failedKeys(v).includes("refund_history"));
});

test("another active or paid refund for the same order -> duplicate RED", () => {
  assert.ok(
    failedKeys(
      run({
        otherRefunds: [
          {
            amount: 12000,
            status: "pending_admin",
          },
        ],
      })
    ).includes("no_duplicate")
  );
  assert.ok(
    failedKeys(
      run({
        otherRefunds: [
          {
            amount: 100,
            status: "paid",
          },
        ],
      })
    ).includes("no_duplicate")
  );
  assert.ok(
    !failedKeys(
      run({
        otherRefunds: [
          {
            amount: 12000,
            status: "rejected",
          },
        ],
      })
    ).includes("no_duplicate")
  );
});

test("refund records that disagree with the order -> inconsistent history RED", () => {
  assert.ok(
    failedKeys(
      run({
        order: {
          ...baseOrder(),
          refundedAmount: 500,
        },
        refund: {
          ...baseRefund(),
          amount: 11500,
        },
      })
    ).includes("refund_history")
  );
});

test("item prices that do not add up, or no items -> inconsistent data RED", () => {
  assert.ok(
    failedKeys(
      run({
        order: {
          ...baseOrder(),
          items: [
            {
              price: 100,
              quantity: 1,
            },
          ],
        },
      })
    ).includes("order_data")
  );
  assert.ok(
    failedKeys(
      run({
        order: {
          ...baseOrder(),
          items: [],
        },
      })
    ).includes("order_data")
  );
});

test("missing or tiny reason -> RED", () => {
  assert.ok(
    failedKeys(
      run({
        refund: {
          ...baseRefund(),
          reason: "",
        },
      })
    ).includes("reason_given")
  );
  assert.ok(
    failedKeys(
      run({
        refund: {
          ...baseRefund(),
          reason: "no",
        },
      })
    ).includes("reason_given")
  );
});

test("risk indicators: many refunds, many cancellations, old order -> RED", () => {
  assert.ok(failedKeys(run({ recentRefunds: 3 })).includes("recent_refunds"));
  assert.ok(
    failedKeys(run({ recentCancellations: 3 })).includes("cancellations")
  );
  assert.ok(
    failedKeys(
      run({
        order: {
          ...baseOrder(),
          createdAt: daysAgo(45),
        },
      })
    ).includes("order_age")
  );
});

test("RED explanation lists what failed; GREEN never claims approval", () => {
  const red = run({ recentRefunds: 4 });
  assert.match(basicExplanation(red), /^RED/);
  assert.match(basicExplanation(red), /recent refund/i);
  assert.doesNotMatch(basicExplanation(run()), /approved\./);
});

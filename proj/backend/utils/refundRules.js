// ==========================================
// Refund verification RULES (pure functions: no database, no AI, no network)
// ==========================================
// Kept separate so the rules can be tested without MongoDB. The GREEN / RED result is
// decided here by plain code. The AI never decides anything.
const settings = require("../config/settings");

const round2 = (n) => {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
};



const DAY = 24 * 60 * 60 * 1000;
const COUNTED = ["pending_admin", "approved", "processing", "paid"]; // refund states that "use up" an order

const check = (key, name, passed, detail) => {
  return {
    key,
    name,
    passed: Boolean(passed),
    detail,
  };
};



// PURE FUNCTION (no database): turns plain records into the verification result.
//   refund        the refund request
//   order         the order it points to (or null)
//   otherRefunds  OTHER refund requests for the same order
//   recentRefunds how many refunds this customer had in the last 30 days (not counting this one)
//   recentCancellations  cancelled orders of this customer in the last 30 days
function evaluateRefund({
  refund,
  order,
  otherRefunds = [],
  recentRefunds = 0,
  recentCancellations = 0,
  now = new Date(),
}) {
  const checks = [];
  const amount = round2(refund.amount);

  checks.push(
    check(
      "order_found",
      "Order record exists",
      Boolean(order),
      order
        ? `Order ${order._id}`
        : "The order for this request could not be found"
    )
  );
  if (!order) {
    return finish({
      checks,
      refund,
      amount,
      now,
    });
  }

  checks.push(
    check(
      "ownership",
      "Order belongs to the requesting customer",
      String(order.user) === String(refund.user),
      String(order.user) === String(refund.user)
        ? "Order owner matches the customer who asked"
        : "The order belongs to a DIFFERENT customer"
    )
  );

  const statusOk = settings.refund.eligibleStatuses.includes(
    String(order.status).toLowerCase()
  );
  checks.push(
    check(
      "order_status",
      "Order status allows a refund",
      statusOk,
      `Order status is "${order.status}" (allowed: ${settings.refund.eligibleStatuses.join(", ")})`
    )
  );

  const paidOk = settings.refund.eligiblePaymentStatuses.includes(
    order.paymentStatus
  );
  checks.push(
    check(
      "payment_state",
      "Payment state allows a refund",
      paidOk,
      `Payment status is "${order.paymentStatus}" (allowed: ${settings.refund.eligiblePaymentStatuses.join(", ")})`
    )
  );

  // The amount must equal what the backend calculates: order total minus what was already refunded.
  const eligible = round2(order.totalAmount - (order.refundedAmount || 0));
  checks.push(
    check(
      "amount_matches",
      "Requested amount equals the backend-calculated eligible amount",
      amount === eligible,
      amount === eligible
        ? `${settings.currency} ${amount} matches`
        : `Requested ${settings.currency} ${amount} but the eligible amount is ${settings.currency} ${eligible}`
    )
  );

  const dupes = otherRefunds.filter((r) => {
    return COUNTED.includes(r.status);
  });
  checks.push(
    check(
      "no_duplicate",
      "No duplicate refund request for this order",
      dupes.length === 0,
      dupes.length
        ? `${dupes.length} other refund request(s) already exist for this order (${dupes
            .map((d) => {
              return d.status;
            })
            .join(", ")})`
        : "No other active or paid refund for this order"
    )
  );

  // Payment and refund history must agree with each other and never exceed the order total.
  const paidBefore = round2(
    otherRefunds
      .filter((r) => {
        return r.status === "paid";
      })
      .reduce((s, r) => {
        return s + r.amount;
      }, 0)
  );
  const historyOk =
    round2(order.refundedAmount || 0) === paidBefore &&
    round2(paidBefore + amount) <= round2(order.totalAmount);
  checks.push(
    check(
      "refund_history",
      "Payment and refund history is consistent",
      historyOk,
      historyOk
        ? `Previously refunded: ${settings.currency} ${paidBefore}`
        : `Order says ${settings.currency} ${order.refundedAmount || 0} refunded, refund records say ${settings.currency} ${paidBefore}, or the total would exceed the order amount`
    )
  );

  // Missing or inconsistent information.
  const itemsTotal = round2(
    (order.items || []).reduce((s, i) => {
      return s + Number(i.price || 0) * Number(i.quantity || 0);
    }, 0)
  );
  const dataOk =
    (order.items || []).length > 0 &&
    Math.abs(itemsTotal - order.totalAmount) < 0.01;
  checks.push(
    check(
      "order_data",
      "Order data is complete and consistent",
      dataOk,
      dataOk
        ? "Item prices add up to the order total"
        : `Items add up to ${settings.currency} ${itemsTotal} but the order total is ${settings.currency} ${order.totalAmount}`
    )
  );

  const reasonOk = String(refund.reason || "").trim().length >= 5;
  checks.push(
    check(
      "reason_given",
      "A refund reason was provided",
      reasonOk,
      reasonOk ? "Reason present" : "The reason is missing or too short"
    )
  );

  // Risk indicators.
  const manyRefunds =
    recentRefunds < settings.refund.maxRefundsPer30DaysBeforeReview;
  checks.push(
    check(
      "recent_refunds",
      "Customer has not made many recent refund requests",
      manyRefunds,
      `${recentRefunds} other refund request(s) in the last 30 days (review at ${settings.refund.maxRefundsPer30DaysBeforeReview}+)`
    )
  );

  const manyCancels =
    recentCancellations < settings.verification.cancellationsWarnCount;
  checks.push(
    check(
      "cancellations",
      "Customer has not cancelled many orders recently",
      manyCancels,
      `${recentCancellations} cancelled order(s) in the last 30 days (review at ${settings.verification.cancellationsWarnCount}+)`
    )
  );

  const ageDays = Math.floor((now - new Date(order.createdAt)) / DAY);
  checks.push(
    check(
      "order_age",
      "Order is not unusually old",
      ageDays <= settings.refund.oldOrderDays,
      `Order is ${ageDays} day(s) old (review after ${settings.refund.oldOrderDays} days)`
    )
  );

  return finish({
    checks,
    refund,
    amount,
    now,
  });
}



function finish({ checks, amount, now }) {
  const failed = checks.filter((c) => {
    return !c.passed;
  });
  return {
    result: failed.length === 0 ? "GREEN" : "RED",
    checks,
    reasons: failed.length
      ? failed.map((c) => {
          return `${c.name}: ${c.detail}`;
        })
      : ["All checks passed."],
    amountChecked: amount,
    fullCheck: amount >= settings.verification.fullCheckThreshold,
    verifiedAt: now,
  };
}



// Plain template used when no AI is available (and as a safety net if the AI call fails).
function basicExplanation(v) {
  if (v.result === "GREEN") {
    return `GREEN: all ${v.checks.length} checks passed. This does not approve the refund. An admin still has to review it.`;
  }
  const failed = v.checks
    .filter((c) => {
      return !c.passed;
    })
    .map((c) => {
      return `- ${c.name}: ${c.detail}`;
    })
    .join("\n");
  return `RED: ${
    v.checks.filter((c) => {
      return !c.passed;
    }).length
  } of ${v.checks.length} checks need human review.\n${failed}`;
}



module.exports = {
  evaluateRefund,
  basicExplanation,
  COUNTED,
  DAY,
};

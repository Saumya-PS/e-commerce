// Pure tests for who may join / write in a live chat room.
const test = require("node:test");
const assert = require("node:assert");
const { canJoin, writerRole, makeLimiter } = require("../sockets/permissions");

const customer = { _id: "c1" };
const otherCustomer = { _id: "c2" };
const agentA = {
  _id: "a1",
  isAgent: true,
};
const agentB = {
  _id: "a2",
  isAgent: true,
};
const admin = {
  _id: "ad1",
  isAdmin: true,
};
const waiting = {
  user: "c1",
  status: "waiting_for_agent",
};
const connected = {
  user: "c1",
  status: "with_agent",
};
const active = {
  user: "c1",
  status: "active",
};
const closed = {
  user: "c1",
  status: "closed",
};
const ticketA = { assignedAgent: "a1" };

test("customer joins only their own chat", () => {
  assert.strictEqual(canJoin(customer, connected, ticketA), true);
  assert.strictEqual(canJoin(otherCustomer, connected, ticketA), false);
});

test("agent: may preview waiting chats, own chats, not other agents' chats", () => {
  assert.strictEqual(canJoin(agentA, waiting, null), true);
  assert.strictEqual(canJoin(agentA, connected, ticketA), true);
  assert.strictEqual(canJoin(agentB, connected, ticketA), false);
});

test("admin may monitor any chat", () => {
  return assert.strictEqual(canJoin(admin, connected, ticketA), true);
});
test("missing user or conversation is refused", () => {
  assert.strictEqual(canJoin(null, connected, ticketA), false);
  assert.strictEqual(canJoin(customer, null, null), false);
});

test("customer writes over the socket only while a human is involved", () => {
  assert.strictEqual(writerRole(customer, waiting, null), "customer");
  assert.strictEqual(writerRole(customer, connected, ticketA), "customer");
  assert.strictEqual(writerRole(customer, active, null), null); // AI chat goes through the REST endpoint
  assert.strictEqual(writerRole(otherCustomer, connected, ticketA), null);
});

test("only the assigned staff member writes as agent", () => {
  assert.strictEqual(writerRole(agentA, connected, ticketA), "agent");
  assert.strictEqual(writerRole(agentB, connected, ticketA), null);
  assert.strictEqual(
    writerRole(agentA, waiting, { assignedAgent: null }),
    null
  ); // must accept first
  assert.strictEqual(writerRole(agentA, closed, ticketA), null);
});

test("per-socket limiter blocks bursts then recovers", () => {
  let t = 0;
  const allow = makeLimiter(3, () => {
    return t;
  });
  assert.deepStrictEqual(
    [allow(), allow(), allow(), allow()],
    [true, true, true, false]
  );
  t = 10001;
  assert.strictEqual(allow(), true);
});

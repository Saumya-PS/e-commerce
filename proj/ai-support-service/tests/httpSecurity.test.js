require("./setupEnv");
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const jwt = require("jsonwebtoken");
const { createApp } = require("../server");

// Starts the real Express app on a free port (no database needed for these checks).
async function startApp() {
  const app = createApp({ clientUrls: null });
  const server = http.createServer(app);

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  return {
    server,
    base: `http://127.0.0.1:${server.address().port}`,
  };
}



test("support routes need a login token", async () => {
  const { server, base } = await startApp();

  const noToken = await fetch(`${base}/api/support/tickets/my`);
  assert.strictEqual(noToken.status, 401);

  const forged = jwt.sign({ userId: "u1" }, "not-the-real-secret-at-all-x");
  const bad = await fetch(`${base}/api/support/tickets/my`, {
    headers: { Authorization: `Bearer ${forged}` },
  });
  assert.strictEqual(bad.status, 401);

  server.close();
});

test("staff routes also need a token", async () => {
  const { server, base } = await startApp();

  const response = await fetch(`${base}/api/staff/tickets/abc/ai-summary`, {
    method: "POST",
  });
  assert.strictEqual(response.status, 401);

  server.close();
});

test("internal routes need the service key", async () => {
  const { server, base } = await startApp();

  const noKey = await fetch(`${base}/internal/emit`, { method: "POST" });
  assert.strictEqual(noKey.status, 401);

  const wrongKey = await fetch(`${base}/internal/emit`, {
    method: "POST",
    headers: { "x-service-key": "nope" },
  });
  assert.strictEqual(wrongKey.status, 401);

  server.close();
});

test("internal emit only allows the refund:updated event to the staff room", async () => {
  const { server, base } = await startApp();
  const headers = {
    "Content-Type": "application/json",
    "x-service-key": process.env.AI_INTERNAL_KEY,
  };

  const good = await fetch(`${base}/internal/emit`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      room: "staff",
      event: "refund:updated",
      payload: {},
    }),
  });
  assert.strictEqual(good.status, 200);

  const badEvent = await fetch(`${base}/internal/emit`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      room: "staff",
      event: "message:new",
      payload: {},
    }),
  });
  assert.strictEqual(badEvent.status, 400);

  const badRoom = await fetch(`${base}/internal/emit`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      room: "conversation:1",
      event: "refund:updated",
    }),
  });
  assert.strictEqual(badRoom.status, 400);

  server.close();
});

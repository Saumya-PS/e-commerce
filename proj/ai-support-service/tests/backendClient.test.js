require("./setupEnv");
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");

// A tiny fake backend that remembers the last request it received.
function startFakeBackend(handler) {
  const seen = {};

  const server = http.createServer((req, res) => {
    seen.url = req.url;
    seen.headers = req.headers;
    handler(req, res);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        server,
        seen,
        port: server.address().port,
      });
    });
  });
}



test("every call sends the service key and forwards the user token", async () => {
  const fake = await startFakeBackend((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify([{ orderRef: "ABCD1234" }]));
  });

  process.env.BACKEND_URL = `http://127.0.0.1:${fake.port}`;
  const backendClient = require("../clients/backendClient");

  const orders = await backendClient.getMyOrders("user-jwt-123");

  assert.strictEqual(orders[0].orderRef, "ABCD1234");
  assert.strictEqual(fake.seen.url, "/internal/orders/my");
  assert.strictEqual(
    fake.seen.headers["x-service-key"],
    process.env.BACKEND_INTERNAL_KEY
  );
  assert.strictEqual(fake.seen.headers.authorization, "Bearer user-jwt-123");

  fake.server.close();
});

test("backend 4xx messages are passed on, 5xx details are hidden", async () => {
  const fake = await startFakeBackend((req, res) => {
    res.setHeader("Content-Type", "application/json");

    if (req.url.includes("bad")) {
      res.statusCode = 404;
      res.end(
        JSON.stringify({
          message: "I could not find that order in your account.",
        })
      );
      return;
    }

    res.statusCode = 500;
    res.end(JSON.stringify({ message: "secret stack trace" }));
  });

  process.env.BACKEND_URL = `http://127.0.0.1:${fake.port}`;
  const backendClient = require("../clients/backendClient");

  await assert.rejects(
    () => {
      return backendClient.lookupOrder("t", "bad");
    },
    {
      status: 404,
      message: "I could not find that order in your account.",
    }
  );

  await assert.rejects(
    () => {
      return backendClient.getMyOrders("t");
    },
    (error) => {
      return error.status === 502 && !error.message.includes("secret");
    }
  );

  fake.server.close();
});

test("an unreachable backend gives a safe 503 error", async () => {
  process.env.BACKEND_URL = "http://127.0.0.1:1";
  const backendClient = require("../clients/backendClient");

  const log = console.error;
  console.error = () => {};

  await assert.rejects(
    () => {
      return backendClient.getMyOrders("t");
    },
    { status: 503 }
  );

  console.error = log;
});

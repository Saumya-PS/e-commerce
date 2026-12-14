require("./setupEnv");
const test = require("node:test");
const assert = require("node:assert");
const { serviceAuth } = require("../middleware/serviceAuth");

// Runs the middleware and returns what it did: "next" or the error it passed on.
function run(headers) {
  let outcome = "next";

  serviceAuth({ headers }, {}, (error) => {
    if (error) {
      outcome = error;
    }
  });

  return outcome;
}



test("correct service key is accepted", () => {
  assert.strictEqual(
    run({ "x-service-key": process.env.AI_INTERNAL_KEY }),
    "next"
  );
});

test("missing or wrong service key is refused with 401", () => {
  assert.strictEqual(run({}).status, 401);
  assert.strictEqual(run({ "x-service-key": "wrong" }).status, 401);
  assert.strictEqual(
    run({ "x-service-key": process.env.BACKEND_INTERNAL_KEY }).status,
    401
  );
});

test("internal API stays closed when the key is not configured", () => {
  const saved = process.env.AI_INTERNAL_KEY;
  process.env.AI_INTERNAL_KEY = "short";

  assert.strictEqual(run({ "x-service-key": "short" }).status, 503);

  process.env.AI_INTERNAL_KEY = saved;
});

require("./setupEnv");
const test = require("node:test");
const assert = require("node:assert");
const jwt = require("jsonwebtoken");
const backendClient = require("../clients/backendClient");
const { authenticateToken, forgetUser } = require("../middleware/auth");

function makeToken(secret = process.env.JWT_SECRET) {
  return jwt.sign(
    {
      userId: "u1",
      name: "Tester",
    },
    secret,
    { expiresIn: "1h" }
  );
}



test("token signed with a different secret is refused", async () => {
  await assert.rejects(
    () => {
      return authenticateToken(makeToken("another-secret-another-secret"));
    },
    { status: 401 }
  );
});

test("missing token is refused", async () => {
  await assert.rejects(
    () => {
      return authenticateToken(undefined);
    },
    { status: 401 }
  );
});

test("role comes from the backend, never from the token", async () => {
  // The token claims nothing about roles; the backend says this user is an agent.
  backendClient.getMe = async () => {
    return {
      id: "u1",
      name: "Tester",
      email: "t@x.com",
      isAdmin: false,
      isAgent: true,
      isActive: true,
    };
  };

  const user = await authenticateToken(makeToken());

  assert.strictEqual(user.isAgent, true);
  assert.strictEqual(user._id, "u1");
});

test("deactivated users are refused", async () => {
  backendClient.getMe = async () => {
    return {
      id: "u2",
      name: "Gone",
      isActive: false,
    };
  };

  await assert.rejects(
    () => {
      return authenticateToken(
        jwt.sign({ userId: "u2" }, process.env.JWT_SECRET)
      );
    },
    { status: 401 }
  );
});

test("a checked user is remembered briefly, and can be forgotten", async () => {
  let calls = 0;

  backendClient.getMe = async () => {
    calls += 1;
    return {
      id: "u3",
      name: "C",
      email: "c@x.com",
      isActive: true,
    };
  };

  const token = jwt.sign({ userId: "u3" }, process.env.JWT_SECRET);

  await authenticateToken(token);
  await authenticateToken(token);
  assert.strictEqual(calls, 1);

  forgetUser("u3");
  await authenticateToken(token);
  assert.strictEqual(calls, 2);
});

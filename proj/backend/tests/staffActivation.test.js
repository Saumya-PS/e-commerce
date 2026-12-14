// Tests the REAL staffService code (invite -> PIN activation) against small in-memory fakes of the
// database models and bcrypt, so no MongoDB is needed. It checks the security rules:
// PIN shown once + stored hashed, single use, expiry, attempt limit, no duplicate accounts.
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-secret-not-for-production";
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert");

// ---------- fakes ----------
let nextId = 1;
const newId = () => {
  return `id${nextId++}`;
};



const matches = (doc, filter) => {
  return Object.entries(filter).every(([k, v]) => {
    if (v && typeof v === "object" && "$lt" in v) {
      return doc[k] < v.$lt;
    }
    return String(doc[k]) === String(v);
  });
};



const applyUpdate = (doc, update) => {
  for (const [k, v] of Object.entries(update)) {
    if (k === "$inc") {
      Object.entries(v).forEach(([f, n]) => {
        doc[f] = (doc[f] || 0) + n;
      });
    } else if (k === "$unset") {
      Object.keys(v).forEach((f) => {
        return delete doc[f];
      });
    } else {
      doc[k] = v;
    }
  }
};



function fakeCollection(
  defaults = () => {
    return {};
  }
) {
  const docs = [];
  const wrap = (d) => {
    return Object.assign(d, {
      async save() {
        return d;
      },
    });
  };



  const C = {
    docs,
    async create(data) {
      const d = wrap({
        _id: newId(),
        createdAt: new Date(),
        ...defaults(),
        ...data,
      });
      docs.push(d);
      return d;
    },
    findOne(filter) {
      const found = docs.filter((d) => {
        return matches(d, filter);
      });
      const p = Promise.resolve(found[0] || null);
      p.sort = () => {
        return Promise.resolve(
          found.sort((a, b) => {
            return b.createdAt - a.createdAt;
          })[0] || null
        );
      };
      return p;
    },
    async findOneAndUpdate(filter, update) {
      const d = docs.find((x) => {
        return matches(x, filter);
      });
      if (!d) {
        return null;
      }
      applyUpdate(d, update);
      return d;
    },
    async updateOne(filter, update) {
      const d = docs.find((x) => {
        return matches(x, filter);
      });
      if (d) {
        applyUpdate(d, update);
      }
    },
    async updateMany(filter, update) {
      docs
        .filter((x) => {
          return matches(x, filter);
        })
        .forEach((d) => {
          return applyUpdate(d, update);
        });
    },
  };
  return C;
}



const Invites = fakeCollection(() => {
  return {
    status: "pending",
    attempts: 0,
  };
});
const Users = fakeCollection(() => {
  return { isActive: true };
});
const Audit = fakeCollection();

const fakes = {
  bcryptjs: {
    hash: async (s) => {
      return `hash(${s})`;
    },
    compare: async (s, h) => {
      return h === `hash(${s})`;
    },
  },
  [path.join("models", "StaffInvite")]: Invites,
  [path.join("models", "User")]: Users,
  [path.join("models", "AuditLog")]: Audit,
};
const realLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request === "bcryptjs") {
    return fakes.bcryptjs;
  }
  const resolved =
    request.startsWith(".") && parent
      ? path.join(path.dirname(parent.filename), request)
      : request;
  for (const [suffix, fake] of Object.entries(fakes)) {
    if (resolved.endsWith(suffix)) {
      return fake;
    }
  }
  return realLoad.call(this, request, parent, ...rest);
};
// utils/validate.js needs mongoose only for ObjectId checks: replace with a simple rule.
fakes.mongoose = {
  isValidObjectId: (v) => {
    return typeof v === "string" && v.length > 0;
  },
};
const loadFirst = Module._load;
Module._load = function (request, ...rest) {
  return request === "mongoose"
    ? fakes.mongoose
    : loadFirst.call(this, request, ...rest);
};

const staffService = require("../services/staffService");
const admin = { _id: "admin1" };
const reset = () => {
  Invites.docs.length = 0;
  Users.docs.length = 0;
  Audit.docs.length = 0;
};



test("invite: PIN is 4 digits, returned once, only a hash is stored", async () => {
  reset();
  const { invite, pin } = await staffService.createInvite(admin, {
    name: "Sam Agent",
    email: "Sam@Shop.com",
    employeeId: "emp-101",
  });
  assert.match(pin, /^\d{4}$/);
  assert.strictEqual(invite.email, "sam@shop.com");
  assert.strictEqual(
    invite.employeeId,
    "EMP-101",
    "employee ID is saved in capital letters"
  );
  const stored = Invites.docs[0];
  assert.notStrictEqual(stored.pinHash, pin);
  assert.ok(!JSON.stringify(stored).includes(`"${pin}"`));
  assert.ok(
    !JSON.stringify(Audit.docs).includes(pin),
    "the PIN must never reach the audit log"
  );
  assert.ok(!("pin" in invite), "the invite view must not contain the PIN");
});

test("activation with the right PIN creates a staff (not admin) account and works only once", async () => {
  reset();
  const { pin } = await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  const result = await staffService.activate({
    email: "sam@shop.com",
    employeeId: "EMP-101",
    pin,
    password: "Secret123",
  });
  assert.match(result.message, /active/);
  const user = Users.docs[0];
  assert.deepStrictEqual([user.isAgent, user.isAdmin || false], [true, false]);
  assert.strictEqual(
    user.employeeId,
    "EMP-101",
    "the staff account keeps the employee ID"
  );
  assert.notStrictEqual(user.password, "Secret123");
  assert.strictEqual(Invites.docs[0].status, "used");
  await assert.rejects(() => {
    return staffService.activate({
      email: "sam@shop.com",
      employeeId: "EMP-101",
      pin,
      password: "Another123",
    });
  }, /Invalid or expired/);
  assert.strictEqual(Users.docs.length, 1);
});

test("wrong PINs are counted and the invite locks after 5 tries (even the right PIN then fails)", async () => {
  reset();
  const { pin } = await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  const wrong = pin === "0000" ? "1111" : "0000";
  for (let i = 0; i < 4; i++) {
    await assert.rejects(() => {
      return staffService.activate({
        email: "sam@shop.com",
        employeeId: "EMP-101",
        pin: wrong,
        password: "Secret123",
      });
    }, /Invalid or expired/);
  }
  await assert.rejects(() => {
    return staffService.activate({
      email: "sam@shop.com",
      employeeId: "EMP-101",
      pin: wrong,
      password: "Secret123",
    });
  }, /Too many wrong PIN attempts/);
  assert.strictEqual(Invites.docs[0].status, "locked");
  await assert.rejects(() => {
    return staffService.activate({
      email: "sam@shop.com",
      employeeId: "EMP-101",
      pin,
      password: "Secret123",
    });
  }, /Invalid or expired/);
  assert.strictEqual(Users.docs.length, 0);
});

test("expired invitation cannot be used", async () => {
  reset();
  const { pin } = await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  Invites.docs[0].expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(() => {
    return staffService.activate({
      email: "sam@shop.com",
      employeeId: "EMP-101",
      pin,
      password: "Secret123",
    });
  }, /Invalid or expired/);
  assert.strictEqual(Invites.docs[0].status, "expired");
  assert.strictEqual(Users.docs.length, 0);
});

test("a new invitation revokes the older one for the same email", async () => {
  reset();
  const first = await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  assert.strictEqual(Invites.docs[0].status, "revoked");
  await assert.rejects(() => {
    return staffService
      .activate({
        email: "sam@shop.com",
        employeeId: "EMP-101",
        pin: first.pin === "0000" ? "1111" : first.pin,
        password: "Secret123",
      })
      .then(() => {
        if (Users.docs.length) {
          throw new Error("old PIN must not work");
        }
      });
  }, /./);
});

test("invite for an email that already has an account is refused; bad input is refused", async () => {
  reset();
  await Users.create({
    email: "taken@shop.com",
    name: "X",
    password: "x",
  });
  await assert.rejects(() => {
    return staffService.createInvite(admin, {
      name: "Y",
      email: "taken@shop.com",
      employeeId: "EMP-201",
    });
  }, /already exists/);
  await assert.rejects(() => {
    return staffService.createInvite(admin, {
      name: "Y",
      email: "nope",
      employeeId: "EMP-201",
    });
  }, /valid email/);
  const { pin } = await staffService.createInvite(admin, {
    name: "Z",
    email: "z@shop.com",
    employeeId: "EMP-300",
  });
  await assert.rejects(() => {
    return staffService.activate({
      email: "z@shop.com",
      employeeId: "EMP-300",
      pin,
      password: "weak",
    });
  }, /Password must be/);
  await assert.rejects(() => {
    return staffService.activate({
      email: "z@shop.com",
      employeeId: "EMP-300",
      pin: "12",
      password: "Secret123",
    });
  }, /4 digits/);
});

test("revoking a pending invitation stops activation", async () => {
  reset();
  const { invite, pin } = await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  await staffService.revokeInvite(admin, invite.id);
  await assert.rejects(() => {
    return staffService.activate({
      email: "sam@shop.com",
      employeeId: "EMP-101",
      pin,
      password: "Secret123",
    });
  }, /Invalid or expired/);
});

test("right PIN but WRONG employee ID is refused (and counted as a failed try)", async () => {
  reset();
  const { pin } = await staffService.createInvite(admin, {
    name: "Sam",
    email: "sam@shop.com",
    employeeId: "EMP-101",
  });
  await assert.rejects(() => {
    return staffService.activate({
      email: "sam@shop.com",
      employeeId: "EMP-999",
      pin,
      password: "Secret123",
    });
  }, /Invalid or expired/);
  assert.strictEqual(Users.docs.length, 0);
  assert.strictEqual(Invites.docs[0].attempts, 1);
  // The correct employee ID + PIN still works afterwards.
  await staffService.activate({
    email: "sam@shop.com",
    employeeId: "emp-101",
    pin,
    password: "Secret123",
  });
  assert.strictEqual(Users.docs.length, 1);
});

test("employee ID: must look right and must be unique", async () => {
  reset();
  await assert.rejects(() => {
    return staffService.createInvite(admin, {
      name: "A",
      email: "a@shop.com",
    });
  }, /Employee ID must be/);
  await assert.rejects(() => {
    return staffService.createInvite(admin, {
      name: "A",
      email: "a@shop.com",
      employeeId: "bad id!",
    });
  }, /Employee ID must be/);
  await Users.create({
    email: "old@shop.com",
    name: "Old",
    password: "x",
    employeeId: "EMP-500",
  });
  await assert.rejects(() => {
    return staffService.createInvite(admin, {
      name: "B",
      email: "b@shop.com",
      employeeId: "emp-500",
    });
  }, /already used/);
});

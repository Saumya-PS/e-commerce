// ==========================================
// Staff service: invitations, PIN activation, deactivate / revoke
// ==========================================
// Flow:
//   1. Admin creates an invite with the staff member's name, email and EMPLOYEE ID (roll number).
//      A random 4-digit PIN is made and shown to the admin ONCE.
//   2. Only a hash of the PIN is saved (mixed with a server secret, so a stolen database alone is not enough).
//   3. Staff opens the activation page, enters email + employee ID + PIN + a new password.
//   4. The PIN works once, expires, and locks after too many wrong tries.
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const StaffInvite = require("../models/StaffInvite");
const AppError = require("../errors/AppError");
const settings = require("../config/settings");
const { requireId, cleanText } = require("../utils/validate");
const {
  checkEmail,
  checkPassword,
  checkEmployeeId,
} = require("../utils/credentials");
const { generatePin, inviteState } = require("../utils/staffPin");
const { audit } = require("./auditService");
const { disconnectUser } = require("../utils/realtime");
const aiServiceClient = require("./aiServiceClient");

const cfg = settings.staffInvite;
const HOUR = 60 * 60 * 1000;

function hashPin(pin) {
  return bcrypt.hash(`${pin}:${cfg.pinSecret}`, 10);
}



function checkPin(pin, pinHash) {
  return bcrypt.compare(`${pin}:${cfg.pinSecret}`, pinHash);
}



const inviteView = (invite) => {
  return {
    id: invite._id,
    name: invite.name,
    email: invite.email,
    employeeId: invite.employeeId,
    status: inviteState(invite),
    attempts: invite.attempts,
    expiresAt: invite.expiresAt,
    createdAt: invite.createdAt,
    usedAt: invite.usedAt,
  };
};



// ---------- admin: create / list / revoke invites ----------

async function createInvite(admin, { name, email, employeeId }) {
  const cleanName = cleanText(name, 80, "Name");
  const cleanMail = checkEmail(email);
  const cleanId = checkEmployeeId(employeeId);
  if (await User.findOne({ email: cleanMail })) {
    throw new AppError("An account with this email already exists.", 409);
  }
  if (await User.findOne({ employeeId: cleanId })) {
    throw new AppError(
      "This employee ID is already used by another staff member.",
      409
    );
  }

  // Only one live invite per email and per employee ID: older pending ones are revoked.
  await StaffInvite.updateMany(
    {
      email: cleanMail,
      status: "pending",
    },
    { status: "revoked" }
  );
  await StaffInvite.updateMany(
    {
      employeeId: cleanId,
      status: "pending",
    },
    { status: "revoked" }
  );

  const pin = generatePin();
  const invite = await StaffInvite.create({
    name: cleanName,
    email: cleanMail,
    employeeId: cleanId,
    pinHash: await hashPin(pin),
    expiresAt: new Date(Date.now() + cfg.expiresHours * HOUR),
    createdBy: admin._id,
  });
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "staff_invite_created",
    targetType: "staff_invite",
    targetId: invite._id,
    details: {
      email: cleanMail,
      employeeId: cleanId,
    },
  });

  // The PIN is returned here and NEVER stored or logged in plain text.
  return {
    invite: inviteView(invite),
    pin,
  };
}



async function listInvites() {
  const invites = await StaffInvite.find().sort({ createdAt: -1 }).limit(100);
  return invites.map(inviteView);
}



async function revokeInvite(admin, inviteId) {
  requireId(inviteId, "invite id");
  const invite = await StaffInvite.findOneAndUpdate(
    {
      _id: inviteId,
      status: "pending",
    },
    { status: "revoked" },
    { new: true }
  );
  if (!invite) {
    throw new AppError("Only a pending invitation can be revoked.", 409);
  }
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "staff_invite_revoked",
    targetType: "staff_invite",
    targetId: invite._id,
  });
  return inviteView(invite);
}



// ---------- public: activate with employee ID + PIN ----------

// Same message for "no invite", "wrong PIN", "expired" so attackers learn nothing.
const BAD_INVITE = "Invalid or expired activation details.";

async function activate({ email, employeeId, pin, password }) {
  const cleanMail = checkEmail(email);
  const cleanId = checkEmployeeId(employeeId);
  const goodPassword = checkPassword(password);
  if (!/^\d{4}$/.test(String(pin || ""))) {
    throw new AppError("The PIN must be 4 digits.", 400);
  }

  const invite = await StaffInvite.findOne({
    email: cleanMail,
    status: "pending",
  }).sort({ createdAt: -1 });
  if (!invite) {
    throw new AppError(BAD_INVITE, 400);
  }

  const state = inviteState(invite);
  if (state === "expired") {
    invite.status = "expired";
    await invite.save();
    throw new AppError(BAD_INVITE, 400);
  }
  if (state === "locked") {
    invite.status = "locked";
    await invite.save();
    throw new AppError(
      "Too many wrong PIN attempts. Ask an admin for a new invitation.",
      423
    );
  }

  // Count this attempt BEFORE checking the PIN (atomic, so parallel guesses cannot beat the limit).
  const counted = await StaffInvite.findOneAndUpdate(
    {
      _id: invite._id,
      status: "pending",
      attempts: { $lt: cfg.maxPinAttempts },
    },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!counted) {
    throw new AppError(
      "Too many wrong PIN attempts. Ask an admin for a new invitation.",
      423
    );
  }

  // Both the employee ID and the PIN must be right. A wrong one counts as a failed attempt.
  const idIsRight = invite.employeeId === cleanId;
  const pinIsRight = await checkPin(String(pin), invite.pinHash);
  if (!idIsRight || !pinIsRight) {
    if (counted.attempts >= cfg.maxPinAttempts) {
      await StaffInvite.updateOne({ _id: invite._id }, { status: "locked" });
      await audit({
        actorType: "system",
        action: "staff_pin_locked",
        targetType: "staff_invite",
        targetId: invite._id,
      });
      throw new AppError(
        "Too many wrong PIN attempts. Ask an admin for a new invitation.",
        423
      );
    }
    await audit({
      actorType: "system",
      action: "staff_pin_failed",
      targetType: "staff_invite",
      targetId: invite._id,
      details: { attempts: counted.attempts },
    });
    throw new AppError(BAD_INVITE, 400);
  }

  // Single use: only ONE request can flip pending -> used.
  const claimed = await StaffInvite.findOneAndUpdate(
    {
      _id: invite._id,
      status: "pending",
    },
    {
      status: "used",
      usedAt: new Date(),
    },
    { new: true }
  );
  if (!claimed) {
    throw new AppError(BAD_INVITE, 400);
  }

  try {
    const user = await User.create({
      name: invite.name,
      email: invite.email,
      employeeId: invite.employeeId,
      password: await bcrypt.hash(goodPassword, 12),
      isAgent: true,
    });
    claimed.user = user._id;
    await claimed.save();
    await audit({
      actor: user._id,
      actorType: "staff",
      action: "staff_activated",
      targetType: "user",
      targetId: user._id,
      details: { inviteId: invite._id },
    });
    return { message: "Your staff account is active. You can log in now." };
  } catch (err) {
    // Account creation failed: give the invitation back so the person can retry.
    await StaffInvite.updateOne(
      { _id: invite._id },
      {
        status: "pending",
        $unset: { usedAt: 1 },
      }
    );
    throw err;
  }
}



// ---------- admin: staff accounts ----------

const staffView = (u) => {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    employeeId: u.employeeId || null,
    role: u.isAdmin ? "admin" : u.isAgent ? "staff" : "customer",
    status: u.isActive === false ? "deactivated" : "active",
    lastLoginAt: u.lastLoginAt || null,
    createdAt: u.createdAt || u._id.getTimestamp(),
  };
};



async function listStaff() {
  const users = await User.find({ $or: [{ isAgent: true }, { isAdmin: true }] })
    .select("-password -cart")
    .sort({ name: 1 });
  return users.map(staffView);
}



// Admins can only manage normal staff here (not other admins, not themselves).
async function loadManageableStaff(admin, userId) {
  requireId(userId, "staff id");
  if (String(userId) === String(admin._id)) {
    throw new AppError("You cannot change your own account here.", 400);
  }
  const user = await User.findById(userId);
  if (!user || !user.isAgent) {
    throw new AppError("Staff member not found.", 404);
  }
  if (user.isAdmin) {
    throw new AppError("Admin accounts cannot be changed here.", 403);
  }
  return user;
}



// Chats the person was handling go back to the waiting queue.
async function releaseChats(userId, reason) {
  // Microservice mode: the chats live in the ai-support-service.
  if (aiServiceClient.isEnabled()) {
    return aiServiceClient.releaseAgentChats(userId, reason);
  }

  // Legacy mode: loaded here to avoid a circular import.
  const handoffService = require("./handoffService");
  return handoffService.releaseAgentChats(userId, reason);
}



async function deactivate(admin, userId) {
  const user = await loadManageableStaff(admin, userId);
  user.isActive = false;
  await user.save();
  const released = await releaseChats(
    user._id,
    "Your agent's access was removed."
  );
  disconnectUser(user._id);
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "staff_deactivated",
    targetType: "user",
    targetId: user._id,
    details: { chatsReleased: released },
  });
  return staffView(user);
}



async function reactivate(admin, userId) {
  const user = await loadManageableStaff(admin, userId);
  user.isActive = true;
  user.failedLogins = 0;
  user.lockUntil = undefined;
  await user.save();
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "staff_reactivated",
    targetType: "user",
    targetId: user._id,
  });
  return staffView(user);
}



// Revoke = remove the staff role completely and switch the account off.
async function revoke(admin, userId) {
  const user = await loadManageableStaff(admin, userId);
  user.isAgent = false;
  user.isActive = false;
  await user.save();
  const released = await releaseChats(
    user._id,
    "Your agent's access was removed."
  );
  disconnectUser(user._id);
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "staff_revoked",
    targetType: "user",
    targetId: user._id,
    details: { chatsReleased: released },
  });
  return staffView(user);
}



module.exports = {
  generatePin,
  hashPin,
  checkPin,
  inviteState,
  createInvite,
  listInvites,
  revokeInvite,
  activate,
  listStaff,
  deactivate,
  reactivate,
  revoke,
};

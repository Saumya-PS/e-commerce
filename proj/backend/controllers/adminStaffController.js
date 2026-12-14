// Admin-only: staff invitations, staff accounts, monitoring.
const AuditLog = require("../models/AuditLog");
const SupportTicket = require("../models/SupportTicket");
const RefundRequest = require("../models/RefundRequest");
const asyncHandler = require("../utils/asyncHandler");
const staffService = require("../services/staffService");

// Create an invite. The response is the ONLY time the PIN is ever visible.
const createInvite = asyncHandler(async (req, res) => {
  const { invite, pin } = await staffService.createInvite(
    req.currentUser,
    req.body
  );
  res.set("Cache-Control", "no-store");
  res.status(201).json({
    invite,
    pin,
    message:
      "Give this PIN and the employee ID to the staff member now. The PIN will not be shown again.",
  });
});

const listInvites = asyncHandler(async (req, res) => {
  return res.json(await staffService.listInvites());
});
const revokeInvite = asyncHandler(async (req, res) => {
  return res.json(
    await staffService.revokeInvite(req.currentUser, req.params.id)
  );
});

const listStaff = asyncHandler(async (req, res) => {
  return res.json(await staffService.listStaff());
});
const deactivate = asyncHandler(async (req, res) => {
  return res.json(
    await staffService.deactivate(req.currentUser, req.params.id)
  );
});
const reactivate = asyncHandler(async (req, res) => {
  return res.json(
    await staffService.reactivate(req.currentUser, req.params.id)
  );
});
const revoke = asyncHandler(async (req, res) => {
  return res.json(await staffService.revoke(req.currentUser, req.params.id));
});

// What staff did recently (login, chats accepted, refunds verified and decided ...).
const activity = asyncHandler(async (req, res) => {
  const logs = await AuditLog.find({ actorType: "staff" })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("actor", "name email");
  res.json(
    logs.map((l) => {
      return {
        id: l._id,
        at: l.createdAt,
        action: l.action,
        staff: l.actor
          ? {
              id: l.actor._id,
              name: l.actor.name,
            }
          : null,
        targetType: l.targetType,
        targetId: l.targetId,
      };
    })
  );
});

// Customer-support overview for the admin: queue sizes and what needs attention.
const supportOverview = asyncHandler(async (req, res) => {
  const [waiting, assigned, resolved, pendingRefunds, unverifiedLarge] =
    await Promise.all([
      SupportTicket.countDocuments({ status: "open" }),
      SupportTicket.countDocuments({ status: "assigned" }),
      SupportTicket.countDocuments({ status: "resolved" }),
      RefundRequest.countDocuments({ status: "pending_admin" }),
      RefundRequest.countDocuments({
        status: "pending_admin",
        "verification.result": { $exists: false },
      }),
    ]);
  const oldestWaiting = await SupportTicket.find({ status: "open" })
    .sort({ createdAt: 1 })
    .limit(5)
    .populate("user", "name")
    .select("ticketNumber user createdAt priority");
  res.json({
    tickets: {
      waiting,
      assigned,
      resolved,
    },
    refunds: {
      pendingAdmin: pendingRefunds,
      notYetVerified: unverifiedLarge,
    },
    oldestWaiting,
  });
});

module.exports = {
  createInvite,
  listInvites,
  revokeInvite,
  listStaff,
  deactivate,
  reactivate,
  revoke,
  activity,
  supportOverview,
};

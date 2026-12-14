// Staff (agent/admin) endpoints: chat queue, tickets, AI action logs.
const SupportTicket = require("../models/SupportTicket");
const Order = require("../models/Order");
const SupportActionLog = require("../models/SupportActionLog");
const AuditLog = require("../models/AuditLog");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const handoffService = require("../services/handoffService");
const { audit } = require("../services/auditService");

const PRIORITY = {
  high: 0,
  normal: 1,
  low: 2,
};
const populate = (q) => {
  return q
    .populate("user", "name email")
    .populate("assignedAgent", "name email");
};



// Waiting chats first, high priority first, oldest first.
const listTickets = asyncHandler(async (req, res) => {
  const tickets = await populate(SupportTicket.find().sort({ createdAt: 1 }));
  const rank = (t) => {
    return t.status === "open" ? 0 : t.status === "assigned" ? 1 : 2;
  };



  tickets.sort((a, b) => {
    return (
      rank(a) - rank(b) ||
      PRIORITY[a.priority] - PRIORITY[b.priority] ||
      a.createdAt - b.createdAt
    );
  });
  res.json(tickets);
});

const acceptChat = asyncHandler(async (req, res) => {
  const ticket = await handoffService.acceptChat(
    req.params.id,
    req.currentUser
  );
  res.json(await populate(SupportTicket.findById(ticket._id)));
});

const updateTicket = asyncHandler(async (req, res) => {
  requireId(req.params.id, "ticket id");
  const status = req.body.status;
  if (!["open", "assigned", "resolved"].includes(status)) {
    throw new AppError("Invalid status.", 400);
  }
  const update = { status };
  if (status === "assigned") {
    update.assignedAgent = req.currentUser._id;
  }
  const ticket = await populate(
    SupportTicket.findByIdAndUpdate(req.params.id, update, {
      new: true,
      runValidators: true,
    })
  );
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }
  await handoffService.syncConversation(ticket);
  await audit({
    actor: req.currentUser._id,
    actorType: "staff",
    action: "ticket_status_changed",
    targetType: "ticket",
    targetId: ticket._id,
    after: { status },
  });
  res.json(ticket);
});

const replyToTicket = asyncHandler(async (req, res) => {
  const ticket = await handoffService.agentReply(
    req.params.id,
    req.currentUser,
    req.body.message
  );
  res.json(await populate(SupportTicket.findById(ticket._id)));
});

const actionLogs = asyncHandler(async (req, res) => {
  res.json(
    await SupportActionLog.find()
      .populate("user", "name email")
      .sort({ createdAt: -1 })
      .limit(100)
  );
});

const auditLogs = asyncHandler(async (req, res) => {
  res.json(await AuditLog.find().sort({ createdAt: -1 }).limit(200));
});

// Order status of the customer who owns this ticket (read-only, newest first).
const customerOrders = asyncHandler(async (req, res) => {
  requireId(req.params.id, "ticket id");
  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }
  const orders = await Order.find({ user: ticket.user })
    .sort({ createdAt: -1 })
    .limit(50);
  res.json(
    orders.map((o) => {
      return {
        id: String(o._id),
        shortId: String(o._id).slice(-8).toUpperCase(),
        status: o.status,
        paymentStatus: o.paymentStatus,
        totalAmount: o.totalAmount,
        refundedAmount: o.refundedAmount,
        createdAt: o.createdAt,
      };
    })
  );
});

module.exports = {
  customerOrders,
  listTickets,
  acceptChat,
  updateTicket,
  replyToTicket,
  actionLogs,
  auditLogs,
};

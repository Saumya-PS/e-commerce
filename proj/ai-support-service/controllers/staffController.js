// Staff (agent/admin) endpoints: chat queue, tickets, AI action logs, staff AI help.
const SupportTicket = require("../models/SupportTicket");
const SupportActionLog = require("../models/SupportActionLog");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId } = require("../utils/validate");
const { ticketView } = require("../utils/ticketView");
const handoffService = require("../services/handoffService");
const staffAi = require("../services/staffAiService");
const backendClient = require("../clients/backendClient");

const PRIORITY = {
  high: 0,
  normal: 1,
  low: 2,
};

// Waiting chats first, high priority first, oldest first.
const listTickets = asyncHandler(async (req, res) => {
  const tickets = await SupportTicket.find().sort({ createdAt: 1 });

  function rank(ticket) {
    if (ticket.status === "open") {
      return 0;
    }

    return ticket.status === "assigned" ? 1 : 2;
  }



  tickets.sort((a, b) => {
    return (
      rank(a) - rank(b) ||
      PRIORITY[a.priority] - PRIORITY[b.priority] ||
      a.createdAt - b.createdAt
    );
  });

  res.json(tickets.map(ticketView));
});

const acceptChat = asyncHandler(async (req, res) => {
  const ticket = await handoffService.acceptChat(
    req.params.id,
    req.currentUser
  );

  res.json(ticketView(ticket));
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
    update.assignedAgentName = req.currentUser.name;
  }

  const ticket = await SupportTicket.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  });

  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  await handoffService.syncConversation(ticket);

  await backendClient.writeAudit({
    actor: String(req.currentUser._id),
    actorType: "staff",
    action: "ticket_status_changed",
    targetType: "ticket",
    targetId: String(ticket._id),
    details: { status },
  });

  res.json(ticketView(ticket));
});

const replyToTicket = asyncHandler(async (req, res) => {
  const ticket = await handoffService.agentReply(
    req.params.id,
    req.currentUser,
    req.body.message,
    req.body.clientId
  );

  res.json(ticketView(ticket));
});

const actionLogs = asyncHandler(async (req, res) => {
  const logs = await SupportActionLog.find().sort({ createdAt: -1 }).limit(100);

  res.json(logs);
});

// Order status of the customer who owns this ticket (read-only). Data comes from the backend.
const customerOrders = asyncHandler(async (req, res) => {
  requireId(req.params.id, "ticket id");

  const ticket = await SupportTicket.findById(req.params.id);

  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  const orders = await backendClient.getCustomerOrders(req.token, ticket.user);

  res.json(orders);
});

// ----- staff AI help (read-only, nothing is sent automatically) -----

const summary = asyncHandler(async (req, res) => {
  res.json(await staffAi.summarize(req.params.id, req.currentUser, req.token));
});

const suggestion = asyncHandler(async (req, res) => {
  res.json(
    await staffAi.suggestReply(req.params.id, req.currentUser, req.token)
  );
});

module.exports = {
  listTickets,
  acceptChat,
  updateTicket,
  replyToTicket,
  actionLogs,
  customerOrders,
  summary,
  suggestion,
};

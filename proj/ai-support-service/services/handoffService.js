// ==========================================
// Human chat handoff
// ==========================================
// Customer agrees -> waiting chat request (SupportTicket with isChatRequest=true)
// Staff accepts   -> ticket "assigned", conversation "with_agent", customer is told instantly.
// Every message is saved in MongoDB FIRST, then pushed live through Socket.IO.
const SupportTicket = require("../models/SupportTicket");
const Conversation = require("../models/Conversation");
const AppError = require("../utils/AppError");
const { requireId, cleanText } = require("../utils/validate");
const { emitTo, rooms } = require("../utils/realtime");
const backendClient = require("../clients/backendClient");
const { toWire, appendMessage } = require("./messageService");

// Tell everybody in a chat that the status changed, and tell staff the queue changed.
function publishStatus(conversationId, status, extra = {}) {
  emitTo(rooms.conversation(conversationId), "conversation:status", {
    conversationId: String(conversationId),
    status,
    ...extra,
  });

  emitTo(rooms.staff, "queue:updated", {
    conversationId: String(conversationId),
    status,
  });
}



// Save a system line (for example "Sam joined") and push it live.
async function addSystemMessage(conversationId, text) {
  const saved = await appendMessage(conversationId, {
    role: "system",
    content: text,
  });

  emitTo(rooms.conversation(conversationId), "message:new", {
    conversationId: String(conversationId),
    message: saved.message,
  });
}



// `customer` is the verified user: { _id, name, email }.
async function createChatRequest({
  customer,
  conversation,
  reason,
  category = "general",
  priority = "normal",
  subject = "Live chat requested",
}) {
  const existing = await SupportTicket.findOne({
    conversation: conversation._id,
    user: customer._id,
    status: { $in: ["open", "assigned"] },
  });

  if (existing) {
    return existing;
  }

  const ticket = await SupportTicket.create({
    user: customer._id,
    customerName: customer.name,
    customerEmail: customer.email,
    conversation: conversation._id,
    category,
    priority,
    subject: String(subject).slice(0, 120),
    description: String(reason).slice(0, 1500),
    handoffReason: String(reason).slice(0, 500),
    isChatRequest: true,
    messages: [
      {
        senderRole: "system",
        message: "Customer agreed to talk to a human agent.",
      },
    ],
  });

  conversation.status = "waiting_for_agent";
  await conversation.save();

  await backendClient.writeAudit({
    actor: String(customer._id),
    actorType: "customer",
    action: "handoff_requested",
    targetType: "ticket",
    targetId: String(ticket._id),
    details: { reason: ticket.handoffReason },
  });

  // The request shows up on every staff dashboard immediately.
  publishStatus(conversation._id, "waiting_for_agent", {
    ticketNumber: ticket.ticketNumber,
  });

  return ticket;
}



async function acceptChat(ticketId, staff) {
  requireId(ticketId, "ticket id");

  // Atomic: only one employee can accept.
  const ticket = await SupportTicket.findOneAndUpdate(
    {
      _id: ticketId,
      status: "open",
    },
    {
      status: "assigned",
      assignedAgent: staff._id,
      assignedAgentName: staff.name,
      acceptedAt: new Date(),
    },
    { new: true }
  );

  if (!ticket) {
    throw new AppError("This request was already accepted or is closed.", 409);
  }

  ticket.messages.push({
    senderRole: "system",
    message: `${staff.name} joined the chat.`,
  });
  await ticket.save();

  if (ticket.conversation) {
    const conversation = await Conversation.findById(ticket.conversation);

    if (conversation) {
      conversation.status = "with_agent";
      await conversation.save();

      await addSystemMessage(
        conversation._id,
        `${staff.name} (support agent) joined the chat.`
      );

      publishStatus(conversation._id, "with_agent", { agentName: staff.name });

      emitTo(rooms.conversation(conversation._id), "agent:joined", {
        conversationId: String(conversation._id),
        agentName: staff.name,
      });
    }
  }

  await backendClient.writeAudit({
    actor: String(staff._id),
    actorType: "staff",
    action: "chat_accepted",
    targetType: "ticket",
    targetId: String(ticket._id),
  });

  return ticket;
}



// Staff sends a message. Agents can only write in chats assigned to them; admins may step in.
async function agentReply(ticketId, staff, text, clientId) {
  requireId(ticketId, "ticket id");
  const message = cleanText(text, 2000, "Reply");

  const ticket = await SupportTicket.findById(ticketId);

  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  if (ticket.status === "resolved") {
    throw new AppError("This ticket is resolved.", 409);
  }

  const assignedToOther =
    ticket.assignedAgent && String(ticket.assignedAgent) !== String(staff._id);

  if (assignedToOther && !staff.isAdmin) {
    throw new AppError("This chat is assigned to another employee.", 403);
  }

  // An agent must accept a waiting chat first (admins may still answer ticket-only requests).
  if (!ticket.assignedAgent && ticket.isChatRequest && !staff.isAdmin) {
    throw new AppError("Please accept this chat before replying.", 409);
  }

  ticket.messages.push({
    senderRole: "agent",
    senderName: staff.name,
    message,
  });

  if (ticket.status === "open") {
    ticket.status = "assigned";
    ticket.acceptedAt = new Date();
  }

  if (!ticket.assignedAgent) {
    ticket.assignedAgent = staff._id;
    ticket.assignedAgentName = staff.name;
  }

  await ticket.save();

  if (ticket.conversation) {
    const conversation = await Conversation.findById(ticket.conversation);

    if (conversation) {
      const wasWaiting = conversation.status === "waiting_for_agent";

      if (wasWaiting) {
        conversation.status = "with_agent";
        await conversation.save();
      }

      const saved = await appendMessage(conversation._id, {
        role: "agent",
        senderName: staff.name,
        content: message,
        clientId,
      });

      if (saved.added) {
        emitTo(rooms.conversation(conversation._id), "message:new", {
          conversationId: String(conversation._id),
          message: saved.message,
        });
      }

      if (wasWaiting) {
        publishStatus(conversation._id, "with_agent", {
          agentName: staff.name,
        });
      }
    }
  }

  return ticket;
}



// Customer typed something while a human is (or will be) handling the chat.
// Returns { added, message }. A duplicate (same clientId) is NOT saved or sent twice.
async function customerMessage(conversation, userId, text, clientId) {
  const saved = await appendMessage(conversation._id, {
    role: "user",
    content: text,
    clientId,
  });

  if (!saved.added) {
    return saved;
  }

  await SupportTicket.updateOne(
    {
      conversation: conversation._id,
      user: userId,
      status: { $in: ["open", "assigned"] },
    },
    {
      $push: {
        messages: {
          senderRole: "customer",
          message: text,
        },
      },
    }
  );

  emitTo(rooms.conversation(conversation._id), "message:new", {
    conversationId: String(conversation._id),
    message: saved.message,
  });

  emitTo(rooms.staff, "queue:updated", {
    conversationId: String(conversation._id),
    status: conversation.status,
  });

  return saved;
}



// When staff change a ticket status, keep the conversation in sync (and tell everyone live).
async function syncConversation(ticket) {
  if (!ticket.conversation) {
    return;
  }

  let status = "waiting_for_agent";

  if (ticket.status === "resolved") {
    status = "closed";
  } else if (ticket.status === "assigned") {
    status = "with_agent";
  }

  await Conversation.updateOne({ _id: ticket.conversation }, { status });

  publishStatus(ticket.conversation, status, {
    agentName: ticket.assignedAgentName || undefined,
  });
}



// The ticket behind a conversation (the one still open or assigned), if any.
function findActiveTicket(conversationId) {
  return SupportTicket.findOne({
    conversation: conversationId,
    status: { $in: ["open", "assigned"] },
  }).sort({ createdAt: -1 });
}



// An agent disappeared (lost connection for too long, or lost access): their chats go back
// to the waiting queue so another employee can take over. Messages are kept.
async function releaseAgentChats(
  agentId,
  reason = "The agent was disconnected."
) {
  const tickets = await SupportTicket.find({
    assignedAgent: agentId,
    status: "assigned",
    isChatRequest: true,
  });

  for (const ticket of tickets) {
    const released = await SupportTicket.findOneAndUpdate(
      {
        _id: ticket._id,
        status: "assigned",
        assignedAgent: agentId,
      },
      {
        status: "open",
        assignedAgent: null,
        assignedAgentName: "",
        $push: {
          messages: {
            senderRole: "system",
            message: "Agent disconnected. Chat returned to the queue.",
          },
        },
      },
      { new: true }
    );

    if (!released || !released.conversation) {
      continue;
    }

    const conversation = await Conversation.findById(released.conversation);

    if (!conversation || conversation.status === "closed") {
      continue;
    }

    conversation.status = "waiting_for_agent";
    await conversation.save();

    await addSystemMessage(
      conversation._id,
      "Your agent was disconnected. You are back in the queue and another employee will join soon."
    );

    publishStatus(conversation._id, "waiting_for_agent", {
      ticketNumber: released.ticketNumber,
    });

    await backendClient.writeAudit({
      actorType: "system",
      action: "chat_released",
      targetType: "ticket",
      targetId: String(released._id),
      details: {
        agent: String(agentId),
        reason,
      },
    });
  }

  return tickets.length;
}



module.exports = {
  createChatRequest,
  acceptChat,
  agentReply,
  customerMessage,
  syncConversation,
  findActiveTicket,
  releaseAgentChats,
};

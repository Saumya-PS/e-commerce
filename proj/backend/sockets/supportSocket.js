// ==========================================
// Socket.IO live support chat
// ==========================================
// - Every connection must carry a valid JWT (socket.handshake.auth.token). The user is
//   loaded from the DATABASE, so removed or deactivated staff are refused.
// - Rooms:  user:<id> (personal), staff (all staff), conversation:<id> (one chat).
// - A user can only join a conversation room if sockets/permissions.js says so.
// - Messages are saved to MongoDB by handoffService before they are broadcast.
const { decodeToken } = require("../middleware/auth");
const User = require("../models/User");
const Conversation = require("../models/Conversation");
const settings = require("../config/settings");
const AppError = require("../errors/AppError");
const handoffService = require("../services/handoffService");
const { cleanText, requireId } = require("../utils/validate");
const { setIo, emitTo, rooms } = require("../utils/realtime");
const {
  canJoin,
  writerRole,
  makeLimiter,
  isStaffUser,
} = require("./permissions");

// Staff presence: how many live sockets each staff user has, and pending "release chat" timers.
const staffSockets = new Map();
const graceTimers = new Map();

// Send a safe error: never internals, only a short message and a code.
function safeError(socket, ack, err) {
  const known = err && err.isAppError;
  const payload = {
    ok: false,
    message: known ? err.message : "Something went wrong.",
    code: known ? err.status : 500,
  };
  if (!known) {
    console.error("Socket error:", err);
  }
  if (typeof ack === "function") {
    ack(payload);
  } else {
    socket.emit("error:safe", payload);
  }
}



// Wrap an event handler: validate, catch errors, always answer through the ack callback.
const handle = (socket, fn) => {
  return async (payload, ack) => {
    try {
      const result = await fn(payload || {});
      if (typeof ack === "function") {
        ack({
          ok: true,
          ...(result || {}),
        });
      }
    } catch (err) {
      safeError(socket, ack, err);
    }
  };
};



async function authenticate(socket, next) {
  try {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) {
      return next(new Error("Authentication required"));
    }
    const decoded = decodeToken(token);
    const user = await User.findById(decoded.userId).select(
      "name isAdmin isAgent isActive"
    );
    if (!user || user.isActive === false) {
      return next(new Error("Authentication failed"));
    }
    socket.data.user = user;
    next();
  } catch (err) {
    next(new Error("Authentication failed"));
  }
}



// Conversations a staff user is currently handling (used for reconnect notices).
async function assignedConversationIds(agentId) {
  const SupportTicket = require("../models/SupportTicket");
  const tickets = await SupportTicket.find({
    assignedAgent: agentId,
    status: "assigned",
    conversation: { $ne: null },
  }).select("conversation");
  return tickets.map((t) => {
    return String(t.conversation);
  });
}



async function staffConnected(user) {
  const id = String(user._id);
  staffSockets.set(id, (staffSockets.get(id) || 0) + 1);
  if (graceTimers.has(id)) {
    // The agent came back in time: cancel the release and tell their customers.
    clearTimeout(graceTimers.get(id));
    graceTimers.delete(id);
    for (const conversationId of await assignedConversationIds(user._id)) {
      emitTo(rooms.conversation(conversationId), "agent:reconnected", {
        conversationId,
        agentName: user.name,
      });
    }
  }
}



async function staffDisconnected(user) {
  const id = String(user._id);
  const left = (staffSockets.get(id) || 1) - 1;
  if (left > 0) {
    return staffSockets.set(id, left);
  }
  staffSockets.delete(id);

  const conversationIds = await assignedConversationIds(user._id);
  if (!conversationIds.length) {
    return;
  }
  for (const conversationId of conversationIds) {
    emitTo(rooms.conversation(conversationId), "agent:disconnected", {
      conversationId,
      agentName: user.name,
      graceSeconds: settings.socket.agentGraceSeconds,
    });
  }
  // Wait a little: page refreshes and short network drops should not lose the chat.
  const timer = setTimeout(async () => {
    graceTimers.delete(id);
    try {
      await handoffService.releaseAgentChats(
        user._id,
        "Agent did not reconnect in time."
      );
    } catch (err) {
      console.error("Release chats failed:", err.message);
    }
  }, settings.socket.agentGraceSeconds * 1000);
  if (timer.unref) {
    timer.unref();
  }
  graceTimers.set(id, timer);
}



function registerHandlers(socket) {
  const user = socket.data.user;
  const allowMessage = makeLimiter(settings.socket.messagesPer10Seconds);

  // Load the chat + its ticket fresh from the database for every permission check.
  async function load(conversationId) {
    requireId(conversationId, "conversation id");
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new AppError("Conversation not found.", 404);
    }
    const ticket = await handoffService.findActiveTicket(conversation._id);
    return {
      conversation,
      ticket,
    };
  }



  socket.on(
    "conversation:join",
    handle(socket, async ({ conversationId }) => {
      const { conversation, ticket } = await load(conversationId);
      if (!canJoin(user, conversation, ticket)) {
        throw new AppError("You cannot join this chat.", 403);
      }
      socket.join(rooms.conversation(conversation._id));
      return {
        conversationId: String(conversation._id),
        status: conversation.status,
        messages: conversation.messages.slice(-100).map(handoffService.toWire),
      };
    })
  );

  socket.on(
    "conversation:leave",
    handle(socket, async ({ conversationId }) => {
      requireId(conversationId, "conversation id");
      socket.leave(rooms.conversation(conversationId));
    })
  );

  socket.on(
    "message:send",
    handle(socket, async ({ conversationId, text }) => {
      if (!allowMessage()) {
        throw new AppError("You are sending messages too fast.", 429);
      }
      const content = cleanText(text, 2000, "Message");
      const { conversation, ticket } = await load(conversationId);
      const role = writerRole(user, conversation, ticket);
      if (!role) {
        throw new AppError(
          "You cannot send messages in this chat right now.",
          403
        );
      }

      if (role === "customer") {
        const sent = await handoffService.customerMessage(
          conversation,
          user._id,
          content
        );
        return { message: sent };
      }
      await handoffService.agentReply(ticket._id, user, content);
      return {};
    })
  );

  socket.on("disconnect", () => {
    if (isStaffUser(user)) {
      staffDisconnected(user).catch((err) => {
        return console.error("Presence error:", err.message);
      });
    }
  });
}



// Called once from server.js with the Node http server that Express uses.
function initSocket(httpServer) {
  const { Server } = require("socket.io"); // loaded here so the rest of the app works without it
  const origins = process.env.CLIENT_URL
    ? process.env.CLIENT_URL.split(",")
    : true;
  const io = new Server(httpServer, {
    cors: { origin: origins },
    maxHttpBufferSize: 20 * 1024,
  });

  io.use(authenticate);
  io.on("connection", (socket) => {
    const user = socket.data.user;
    socket.join(rooms.user(user._id));
    if (isStaffUser(user)) {
      socket.join(rooms.staff);
      staffConnected(user).catch((err) => {
        return console.error("Presence error:", err.message);
      });
    }
    registerHandlers(socket);
  });

  setIo(io);
  return io;
}



module.exports = { initSocket };

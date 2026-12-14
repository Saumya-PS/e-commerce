// A tiny bridge so services can send live events WITHOUT knowing about Socket.IO.
//
// Two modes:
//   1. AI_SERVICE_URL is set  -> events are forwarded to the ai-support-service,
//      which owns Socket.IO now.
//   2. AI_SERVICE_URL is empty -> the old built-in Socket.IO is used (setIo()).
// If neither exists (for example in unit tests), every function quietly does nothing.
const aiServiceClient = require("../services/aiServiceClient");

let io = null;

function setIo(instance) {
  io = instance;
}



function emitTo(room, event, payload) {
  if (aiServiceClient.isEnabled()) {
    aiServiceClient.emit(room, event, payload);
    return;
  }

  if (io) {
    io.to(room).emit(event, payload);
  }
}



// Disconnect every live socket of one user (used when staff access is removed).
function disconnectUser(userId) {
  if (aiServiceClient.isEnabled()) {
    aiServiceClient.disconnectUser(userId);
    return;
  }

  if (io) {
    io.in(`user:${userId}`).disconnectSockets(true);
  }
}



const rooms = {
  conversation: (id) => {
    return `conversation:${id}`;
  },
  user: (id) => {
    return `user:${id}`;
  },
  staff: "staff",
};

module.exports = {
  setIo,
  emitTo,
  disconnectUser,
  rooms,
};

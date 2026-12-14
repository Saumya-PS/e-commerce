// A tiny bridge so services can send live events WITHOUT knowing about Socket.IO.
// server.js calls setIo() once. If Socket.IO is not running (for example in unit
// tests), every function here quietly does nothing.
let io = null;

function setIo(instance) {
  io = instance;
}



function emitTo(room, event, payload) {
  if (io) {
    io.to(room).emit(event, payload);
  }
}



// Disconnect every live socket of one user (used when staff access is removed).
function disconnectUser(userId) {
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

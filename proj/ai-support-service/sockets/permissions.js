// Who may join / write in a chat room. Pure functions (no database, no Socket.IO) so they are easy to test.
// `conversation` needs: user, status.   `ticket` (may be null) needs: assignedAgent.
// `user` is the verified database user: _id, isAdmin, isAgent.

const same = (a, b) => {
  return a && b && String(a) === String(b);
};



const isStaffUser = (user) => {
  return Boolean(user && (user.isAdmin || user.isAgent));
};



function canJoin(user, conversation, ticket) {
  if (!user || !conversation) {
    return false;
  }
  if (same(conversation.user, user._id)) {
    return true;
  } // the customer who owns the chat
  if (!isStaffUser(user)) {
    return false;
  } // other customers: never
  if (user.isAdmin) {
    return true;
  } // admins may monitor any chat
  if (conversation.status === "waiting_for_agent") {
    return true;
  } // agents may preview the queue
  return Boolean(ticket && same(ticket.assignedAgent, user._id)); // agents: only their own chats
}



// Returns "customer", "agent" or null (not allowed to write).
function writerRole(user, conversation, ticket) {
  if (!user || !conversation) {
    return null;
  }
  if (same(conversation.user, user._id)) {
    // The customer talks to humans over the socket only while a human is involved.
    return ["waiting_for_agent", "with_agent"].includes(conversation.status)
      ? "customer"
      : null;
  }
  if (!isStaffUser(user) || conversation.status === "closed") {
    return null;
  }
  if (ticket && same(ticket.assignedAgent, user._id)) {
    return "agent";
  }
  return null; // staff who did not accept the chat cannot write in it
}



// Tiny per-socket limiter: at most `max` events per 10 seconds.
function makeLimiter(
  max,
  now = () => {
    return Date.now();
  }
) {
  let stamps = [];
  return () => {
    const t = now();
    stamps = stamps.filter((s) => {
      return t - s < 10000;
    });
    if (stamps.length >= max) {
      return false;
    }
    stamps.push(t);
    return true;
  };
}



module.exports = {
  canJoin,
  writerRole,
  makeLimiter,
  isStaffUser,
};

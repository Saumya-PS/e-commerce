// The staff dashboard expects "user" and "assignedAgent" as small objects
// (the old backend used populate). This turns our saved snapshot fields into that shape.

function ticketView(ticket) {
  const plain = ticket.toObject ? ticket.toObject() : { ...ticket };

  return {
    ...plain,
    user: {
      _id: plain.user,
      name: plain.customerName,
      email: plain.customerEmail,
    },
    assignedAgent: plain.assignedAgent
      ? {
          _id: plain.assignedAgent,
          name: plain.assignedAgentName,
        }
      : null,
  };
}



module.exports = { ticketView };

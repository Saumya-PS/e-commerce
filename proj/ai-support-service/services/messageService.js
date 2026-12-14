// ==========================================
// Saving chat messages (duplicate-safe)
// ==========================================
// Every message is added with ONE atomic database update.
// If the browser sends a `clientId`, a second message with the same clientId
// in the same conversation is ignored (double click, retry, reconnect...).
const mongoose = require("mongoose");
const Conversation = require("../models/Conversation");

// The shape of a message sent to browsers.
function toWire(message) {
  return {
    id: String(message._id),
    role: message.role,
    senderName: message.senderName || null,
    content: message.content,
    createdAt: message.createdAt,
  };
}



// Returns { added: true/false, message: wireMessage }.
async function appendMessage(
  conversationId,
  { role, content, senderName, clientId }
) {
  const message = {
    _id: new mongoose.Types.ObjectId(),
    role,
    content,
    senderName,
    createdAt: new Date(),
  };

  const filter = { _id: conversationId };

  if (clientId) {
    message.clientId = clientId;
    // Only push when this clientId is NOT already in the conversation.
    filter["messages.clientId"] = { $ne: clientId };
  }

  const result = await Conversation.updateOne(filter, {
    $push: { messages: message },
  });

  if (result.modifiedCount === 1) {
    return {
      added: true,
      message: toWire(message),
    };
  }

  // Nothing was added: this is a duplicate. Return the message saved earlier.
  const conversation = await Conversation.findById(conversationId);
  const existing = conversation
    ? conversation.messages.find((item) => {
        return item.clientId === clientId;
      })
    : null;

  return {
    added: false,
    message: existing ? toWire(existing) : null,
  };
}



module.exports = {
  toWire,
  appendMessage,
};

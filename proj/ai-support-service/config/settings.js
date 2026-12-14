// ==========================================
// Settings of the AI Support Service
// ==========================================
// Only chat / AI settings live here.
// Business rules (refund limits, order rules, OTP rules) stay in the backend.

function toNumber(value, fallback) {
  const isUsable =
    value !== undefined && value !== "" && !Number.isNaN(Number(value));

  return isUsable ? Number(value) : fallback;
}



module.exports = {
  // Order fields the AI may ask to change (the backend checks this list again).
  order: { editableFields: ["shippingAddress", "note"] },

  // Live chat limits.
  socket: {
    agentGraceSeconds: toNumber(process.env.AGENT_RECONNECT_GRACE_SECONDS, 60),
    messagesPer10Seconds: 20,
  },

  // A prepared action is forgotten after this many minutes.
  pendingActionMinutes: 15,

  // How long a checked login (role lookup) is remembered, in seconds.
  authCacheSeconds: 10,
};

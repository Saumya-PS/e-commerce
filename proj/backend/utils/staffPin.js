// Pure PIN helpers (no database, no bcrypt) so they can be tested anywhere.
const crypto = require("crypto");
const settings = require("../config/settings");

const cfg = settings.staffInvite;

// Random 4-digit PIN from a secure random source (leading zeros kept: "0042").
function generatePin() {
  return String(crypto.randomInt(0, 10 ** cfg.pinLength)).padStart(
    cfg.pinLength,
    "0"
  );
}



// Is this invite still usable right now? Returns pending | used | revoked | expired | locked.
function inviteState(invite, now = new Date()) {
  if (invite.status !== "pending") {
    return invite.status;
  }
  if (new Date(invite.expiresAt) <= now) {
    return "expired";
  }
  if (invite.attempts >= cfg.maxPinAttempts) {
    return "locked";
  }
  return "pending";
}



module.exports = {
  generatePin,
  inviteState,
};

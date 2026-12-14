// Writes to the audit log. It never throws, so logging can't break a real action.
const AuditLog = require("../models/AuditLog");

async function audit({
  actor,
  actorType = "customer",
  action,
  targetType,
  targetId,
  before,
  after,
  details,
}) {
  try {
    await AuditLog.create({
      actor,
      actorType,
      action,
      targetType,
      targetId: targetId ? String(targetId) : undefined,
      before,
      after,
      details,
    });
  } catch (err) {
    console.error("Audit log failed:", err.message);
  }
}



module.exports = { audit };

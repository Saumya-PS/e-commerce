// Staff (agent or admin) tools: refund verification area + AI help in chats.
const asyncHandler = require("../utils/asyncHandler");
const verification = require("../services/refundVerificationService");
const staffAi = require("../services/staffAiService");

const listRefunds = asyncHandler(async (req, res) => {
  return res.json(await verification.listRefunds(req.query.status));
});
const refundDetail = asyncHandler(async (req, res) => {
  return res.json(await verification.refundDetail(req.params.id));
});
const verifyRefund = asyncHandler(async (req, res) => {
  return res.json(
    await verification.verifyRefund(req.params.id, req.currentUser)
  );
});
const summary = asyncHandler(async (req, res) => {
  return res.json(await staffAi.summarize(req.params.id, req.currentUser));
});
const suggestion = asyncHandler(async (req, res) => {
  return res.json(await staffAi.suggestReply(req.params.id, req.currentUser));
});

module.exports = {
  listRefunds,
  refundDetail,
  verifyRefund,
  summary,
  suggestion,
};

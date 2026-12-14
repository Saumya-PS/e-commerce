// Small reusable input checks. They throw AppError so the central handler replies.
const mongoose = require("mongoose");
const AppError = require("../errors/AppError");

function requireId(value, label = "id") {
  if (!mongoose.isValidObjectId(value)) {
    throw new AppError(`Invalid ${label}.`, 400);
  }
  return String(value);
}



// Turn anything into trimmed text and enforce a max length.
function cleanText(value, maxLength, label = "Text") {
  const text = String(
    value === undefined || value === null ? "" : value
  ).trim();
  if (!text) {
    throw new AppError(`${label} is required.`, 400);
  }
  if (text.length > maxLength) {
    throw new AppError(`${label} must be under ${maxLength} characters.`, 400);
  }
  return text;
}



const round2 = (n) => {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
};



// "abc@gmail.com" -> "a***@gmail.com"
function maskEmail(email = "") {
  const [name, domain] = String(email).split("@");
  if (!domain) {
    return "your registered email";
  }
  return `${name.slice(0, 1)}***@${domain}`;
}



module.exports = {
  requireId,
  cleanText,
  round2,
  maskEmail,
};

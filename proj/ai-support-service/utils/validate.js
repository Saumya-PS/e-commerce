// Small reusable input checks. They throw AppError so the central handler replies.
const mongoose = require("mongoose");
const AppError = require("./AppError");

function requireId(value, label = "id") {
  if (!mongoose.isValidObjectId(value)) {
    throw new AppError(`Invalid ${label}.`, 400);
  }

  return String(value);
}



// Turn anything into trimmed text and enforce a maximum length.
function cleanText(value, maxLength, label = "Text") {
  const raw = value === undefined || value === null ? "" : value;
  const text = String(raw).trim();

  if (!text) {
    throw new AppError(`${label} is required.`, 400);
  }

  if (text.length > maxLength) {
    throw new AppError(`${label} must be under ${maxLength} characters.`, 400);
  }

  return text;
}



// A client message id (uuid) used to stop duplicate messages. Optional.
function cleanClientId(value) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const text = String(value);

  if (!/^[A-Za-z0-9_-]{8,64}$/.test(text)) {
    throw new AppError("Invalid message id.", 400);
  }

  return text;
}



module.exports = {
  requireId,
  cleanText,
  cleanClientId,
};

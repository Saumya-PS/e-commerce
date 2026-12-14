// ==========================================
// Central error handling (the ONLY place that builds error replies)
// ==========================================
const AppError = require("./AppError");

// Runs when no route matched
function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}



// Express recognises this as the error handler because it has 4 arguments.
function errorHandler(err, req, res, next) {
  // Our own planned errors: show message as-is.
  if (err.isAppError) {
    return res.status(err.status).json({ message: err.message });
  }

  // Common library errors -> friendly messages
  if (err.name === "CastError") {
    return res.status(400).json({ message: "Invalid id." });
  }
  if (err.name === "ValidationError") {
    return res.status(400).json({ message: err.message });
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: "That record already exists." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Request is too large." });
  }

  // Unknown bug: log it for the developer, hide details from the user.
  console.error("Unexpected error:", err);
  res.status(500).json({ message: "Something went wrong. Please try again." });
}



module.exports = {
  notFound,
  errorHandler,
};

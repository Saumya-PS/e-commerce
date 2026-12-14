// ==========================================
// AppError - the ONE error type we throw on purpose
// ==========================================
// Usage anywhere in services/controllers:
//   throw new AppError("Order not found", 404);
// The central handler (errorHandler.js) turns it into a JSON reply.
// The message is shown to the customer, so keep it friendly and safe.

class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.isAppError = true;
  }
}

module.exports = AppError;

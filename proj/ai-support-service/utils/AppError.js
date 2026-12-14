// The ONE error type we throw on purpose.
// The message is shown to the customer, so keep it friendly and safe.
class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.isAppError = true;
  }
}

module.exports = AppError;

// Wrap async route functions so errors go to the central error handler.
// Without this you would need try/catch in every route.
module.exports = (fn) => {
  return (req, res, next) => {
    return Promise.resolve(fn(req, res, next)).catch(next);
  };
};

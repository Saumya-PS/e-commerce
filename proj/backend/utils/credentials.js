// Email and password rules in one place (used by registration and staff activation).
const AppError = require("../errors/AppError");

function checkEmail(email) {
  const value = String(email || "")
    .trim()
    .toLowerCase();
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new AppError("Please enter a valid email address.", 400);
  }
  return value;
}



// At least 8 characters with a letter and a number. (bcrypt only reads the first 72 bytes.)
function checkPassword(password) {
  const value = String(password || "");
  if (
    value.length < 8 ||
    value.length > 72 ||
    !/[A-Za-z]/.test(value) ||
    !/\d/.test(value)
  ) {
    throw new AppError(
      "Password must be 8-72 characters and include a letter and a number.",
      400
    );
  }
  return value;
}



// Employee ID (roll number) given by the admin, for example EMP-101.
// 2-20 letters, numbers or dashes. Always saved in capital letters.
function checkEmployeeId(employeeId) {
  const value = String(employeeId || "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9-]{2,20}$/.test(value)) {
    throw new AppError(
      "Employee ID must be 2-20 letters, numbers or dashes (example: EMP-101).",
      400
    );
  }
  return value;
}



module.exports = {
  checkEmail,
  checkPassword,
  checkEmployeeId,
};

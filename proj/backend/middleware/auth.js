// ==========================================
// Auth Middleware
// ==========================================
// verifyToken : a valid JWT must be sent AND the account must still exist and be active.
//               Sets req.user (token data) and req.currentUser (fresh database user).
// isAdmin     : user must be an admin            (use AFTER verifyToken)
// isStaff     : user must be an admin OR agent   (use AFTER verifyToken)
// Roles are ALWAYS read from the database, never from the token or the frontend.

const jwt = require("jsonwebtoken");
const User = require("../models/User");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");

// No fallback secret: a forgotten JWT_SECRET must stop the server, not make tokens forgeable.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  throw new Error(
    "JWT_SECRET is missing or too short (use at least 16 random characters). Set it in backend/.env"
  );
}

// Used by the REST middleware and by the Socket.IO handshake.
function decodeToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err) {
    throw new AppError("Invalid or expired token", 401);
  }
}



// Makes the login token (valid for 2 hours) that the browser sends with every request.
function issueToken(user) {
  return jwt.sign(
    {
      userId: user._id,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: "2h" }
  );
}



const verifyToken = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) {
    throw new AppError("No token provided", 401);
  }

  req.user = decodeToken(token); // req.user.userId is now available
  const user = await User.findById(req.user.userId);
  if (!user || user.isActive === false) {
    throw new AppError("Invalid or expired token", 401);
  }
  req.currentUser = user;
  next();
});

function isAdmin(req, res, next) {
  if (!req.currentUser || !req.currentUser.isAdmin) {
    return next(new AppError("Admin access only", 403));
  }
  next();
}



function isStaff(req, res, next) {
  const user = req.currentUser;
  if (!user || !(user.isAdmin || user.isAgent)) {
    return next(new AppError("Staff access only", 403));
  }
  next();
}



module.exports = {
  verifyToken,
  isAdmin,
  isStaff,
  decodeToken,
  issueToken,
  JWT_SECRET,
};

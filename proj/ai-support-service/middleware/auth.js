// ==========================================
// Authentication for HTTP and Socket.IO
// ==========================================
// 1. The JWT signature and expiry are checked here (same JWT_SECRET as the backend).
// 2. The ROLE is never taken from the token. The backend is asked who the user is
//    (GET /internal/auth/me), so removed or deactivated accounts are refused.
// 3. The answer is remembered for a few seconds so we do not call the backend for every message.
const jwt = require("jsonwebtoken");
const AppError = require("../utils/AppError");
const settings = require("../config/settings");
const backendClient = require("../clients/backendClient");

// token -> { user, expiresAt }
const cache = new Map();

// Checks signature + expiry. Throws a 401 AppError when the token is not valid.
function decodeToken(token) {
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    throw new AppError("Invalid or expired token", 401);
  }
}



// Returns the verified user: { _id, name, email, isAdmin, isAgent }.
async function authenticateToken(token) {
  if (!token) {
    throw new AppError("No token provided", 401);
  }

  decodeToken(token);

  const cached = cache.get(token);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  let me;

  try {
    me = await backendClient.getMe(token);
  } catch (error) {
    // A refused token means "not logged in". Other problems keep their own status.
    if (error.status === 401 || error.status === 403) {
      throw new AppError("Invalid or expired token", 401);
    }

    throw error;
  }

  if (!me.isActive) {
    throw new AppError("Invalid or expired token", 401);
  }

  const user = {
    _id: me.id,
    name: me.name,
    email: me.email,
    isAdmin: me.isAdmin,
    isAgent: me.isAgent,
  };

  cache.set(token, {
    user,
    expiresAt: Date.now() + settings.authCacheSeconds * 1000,
  });

  // Keep the cache small.
  if (cache.size > 2000) {
    cache.clear();
  }

  return user;
}



// Forget everything we know about one user (used when their access is removed).
function forgetUser(userId) {
  for (const [token, entry] of cache.entries()) {
    if (String(entry.user._id) === String(userId)) {
      cache.delete(token);
    }
  }
}



// Express middleware: sets req.token and req.currentUser.
async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization;
    const token = header && header.split(" ")[1];

    req.currentUser = await authenticateToken(token);
    req.token = token;
    next();
  } catch (error) {
    next(error);
  }
}



function isStaff(req, res, next) {
  const user = req.currentUser;

  if (!user || !(user.isAdmin || user.isAgent)) {
    return next(new AppError("Staff access only", 403));
  }

  next();
}



module.exports = {
  decodeToken,
  authenticateToken,
  forgetUser,
  verifyToken,
  isStaff,
};

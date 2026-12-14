// ==========================================
// Environment checks
// ==========================================
// The service refuses to start with missing or weak secrets.
// Nothing secret is ever written in the code: everything comes from .env.
const MIN_SECRET_LENGTH = 24;

function requireValue(name, minLength = 1) {
  const value = process.env[name];

  if (!value || value.length < minLength) {
    throw new Error(
      `${name} is missing or too short (need at least ${minLength} characters). Set it in ai-support-service/.env`
    );
  }

  return value;
}



function loadEnv() {
  const env = {
    port: Number(process.env.PORT || 5001),
    mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/aiSupportDB",
    jwtSecret: requireValue("JWT_SECRET", 16),
    backendUrl: requireValue("BACKEND_URL").replace(/\/+$/, ""),
    backendKey: requireValue("BACKEND_INTERNAL_KEY", MIN_SECRET_LENGTH),
    aiInternalKey: requireValue("AI_INTERNAL_KEY", MIN_SECRET_LENGTH),
    clientUrls: process.env.CLIENT_URL
      ? process.env.CLIENT_URL.split(",").map((url) => {
          return url.trim();
        })
      : null,
  };

  if (!env.clientUrls && process.env.NODE_ENV === "production") {
    throw new Error("CLIENT_URL must be set in production.");
  }

  return env;
}



module.exports = {
  loadEnv,
  MIN_SECRET_LENGTH,
};

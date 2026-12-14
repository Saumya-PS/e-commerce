// ==========================================
// Client for the existing e-commerce backend (port 5000)
// ==========================================
// This is the ONLY way the AI service reaches shop data. Every call:
//   - sends the secret service key  (x-service-key, from .env)
//   - forwards the customer's own login token (Authorization: Bearer ...)
// so the backend applies ALL its normal security rules.
// The AI service has no database connection to the shop.
const AppError = require("../utils/AppError");

const REQUEST_TIMEOUT_MS = 10000;

// Sends one request. `token` is the customer's or staff member's JWT.
async function request(path, { method = "GET", token, body } = {}) {
  const url = `${process.env.BACKEND_URL.replace(/\/+$/, "")}${path}`;

  const headers = {
    "Content-Type": "application/json",
    "x-service-key": process.env.BACKEND_INTERNAL_KEY || "",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;

  try {
    response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("Backend is not reachable:", error.message);
    throw new AppError(
      "The store system is not reachable right now. Please try again shortly.",
      503
    );
  }

  const data = await response.json().catch(() => {
    return {};
  });

  if (!response.ok) {
    // Backend messages are already written to be safe for customers.
    const isClientError = response.status >= 400 && response.status < 500;
    const status = isClientError ? response.status : 502;
    const message = isClientError
      ? data.message || "The request was refused."
      : "The store system had a problem. Please try again shortly.";

    throw new AppError(message, status);
  }

  return data;
}



// ----- identity -----

function getMe(token) {
  return request("/internal/auth/me", { token });
}



// ----- customer data -----

function getMyOrders(token) {
  return request("/internal/orders/my", { token });
}



function lookupOrder(token, orderRef) {
  return request(`/internal/orders/lookup/${encodeURIComponent(orderRef)}`, {
    token,
  });
}



function getMyRefunds(token) {
  return request("/internal/refunds/my", { token });
}



function searchProducts(token, query) {
  return request(`/internal/products/search?q=${encodeURIComponent(query)}`, {
    token,
  });
}



// ----- sensitive actions (OTP + cancel / edit / refund) -----

function prepareAction(token, body) {
  return request("/internal/actions/prepare", {
    method: "POST",
    token,
    body,
  });
}



function verifyActionOtp(token, body) {
  return request("/internal/actions/verify-otp", {
    method: "POST",
    token,
    body,
  });
}



function resendActionOtp(token, body) {
  return request("/internal/actions/resend-otp", {
    method: "POST",
    token,
    body,
  });
}



function executeAction(token, body) {
  return request("/internal/actions/execute", {
    method: "POST",
    token,
    body,
  });
}



// ----- staff only (the backend checks the staff role again) -----

function getCustomerOrders(token, userId) {
  return request(
    `/internal/staff/customers/${encodeURIComponent(userId)}/orders`,
    { token }
  );
}



// ----- audit log (stays in the shop database) -----

// Never throws: a failed audit write must not break a chat.
async function writeAudit(entry) {
  try {
    await request("/internal/audit", {
      method: "POST",
      body: entry,
    });
  } catch (error) {
    console.error("Could not write audit log:", error.message);
  }
}



module.exports = {
  getMe,
  getMyOrders,
  lookupOrder,
  getMyRefunds,
  searchProducts,
  prepareAction,
  verifyActionOtp,
  resendActionOtp,
  executeAction,
  getCustomerOrders,
  writeAudit,
};

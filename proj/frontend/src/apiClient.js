// One small helper for all new API calls (keeps error handling in one place).
//
// apiFetch(...)      -> talks to the e-commerce backend (port 5000)
// supportFetch(...)  -> talks to the AI Support Service (port 5001)
//
// Usage:
//   const data = await apiFetch("/api/refunds", token, { method: "POST", body: {...} });
//   const chat = await supportFetch("/api/support/chat", token, { method: "POST", body: {...} });
import { API_URL, SUPPORT_API_URL } from "./api";

async function request(baseUrl, path, token, { method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => {
    return {};
  });

  if (!response.ok) {
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}



export function apiFetch(path, token, options) {
  return request(API_URL, path, token, options);
}



export function supportFetch(path, token, options) {
  return request(SUPPORT_API_URL, path, token, options);
}



// A unique id for each message the user sends.
// The server ignores a second message with the same id (no duplicates).
export function newClientId() {
  if (window.crypto && window.crypto.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

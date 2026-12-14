// ==========================================
// API base URLs
// ==========================================
// Keeping these in one place means when we deploy, we only need to change
// these lines instead of editing every file.
//
// API_URL         -> the existing e-commerce backend (products, cart, orders, refunds, login)
// SUPPORT_API_URL -> the AI Support Service (AI chat, tickets, live chat, Socket.IO)
//
// While working locally they point to the two local servers.
// After deploying, set REACT_APP_API_URL and REACT_APP_SUPPORT_API_URL, e.g:
// REACT_APP_API_URL=https://my-ecommerce-backend.onrender.com
// REACT_APP_SUPPORT_API_URL=https://my-ai-support.onrender.com

export const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

export const SUPPORT_API_URL =
  process.env.REACT_APP_SUPPORT_API_URL || "http://localhost:5001";

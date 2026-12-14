// One place that opens the live (Socket.IO) connection.
// It connects to the AI Support Service (port 5001), NOT to the e-commerce backend.
// The login token is sent in the handshake; the server verifies it before accepting the connection.
import { io } from "socket.io-client";
import { SUPPORT_API_URL } from "./api";

export function connectSocket(token) {
  return io(SUPPORT_API_URL, {
    auth: { token },
    reconnection: true,
    reconnectionDelayMax: 5000,
  });
}

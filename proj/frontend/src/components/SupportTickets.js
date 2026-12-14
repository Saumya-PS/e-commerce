import React, { useCallback, useEffect, useRef, useState } from "react";
import { supportFetch, newClientId } from "../apiClient";
import { connectSocket } from "../socket";

const when = (d) => {
  return new Date(d).toLocaleString();
};



// Staff queue: "Waiting chats" on top, then active and other tickets.
// New requests and messages arrive live over Socket.IO (no polling).
export default function SupportTickets({ token }) {
  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [thread, setThread] = useState([]); // live chat messages for the selected ticket
  const [reply, setReply] = useState("");
  const [message, setMessage] = useState("");
  const [connected, setConnected] = useState(false);
  const [aiBox, setAiBox] = useState(null); // { title, text } from AI summary
  const [aiBusy, setAiBusy] = useState(false);
  const [orders, setOrders] = useState(null); // customer order status list (null = hidden)
  const socketRef = useRef(null);
  const selectedRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setTickets(await supportFetch("/api/support/tickets", token));
    } catch (e) {
      setMessage(e.message);
    }
  }, [token]);

  const selected = tickets.find((t) => {
    return t._id === selectedId;
  });
  selectedRef.current = selected;

  // One live connection for the whole dashboard.
  useEffect(() => {
    load();
    const socket = connectSocket(token);
    socketRef.current = socket;
    socket.on("connect", () => {
      setConnected(true);
      load(); // catch up on anything missed while offline
      const current = selectedRef.current;
      if (current && current.conversation) {
        joinConversation(current);
      }
    });
    socket.on("disconnect", () => {
      return setConnected(false);
    });
    socket.on("queue:updated", () => {
      return load();
    });
    socket.on("message:new", (data) => {
      const current = selectedRef.current;
      if (current && String(current.conversation) === data.conversationId) {
        setThread((old) => {
          return old.some((m) => {
            return m.id === data.message.id;
          })
            ? old
            : [...old, data.message];
        });
      }
    });
    return () => {
      return socket.disconnect();
    };
    // eslint-disable-next-line
  }, [token]);

  // Join the chat room of the selected ticket and load its saved messages.
  function joinConversation(ticket) {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      return;
    }
    socket.emit(
      "conversation:join",
      { conversationId: String(ticket.conversation) },
      (res) => {
        if (res && res.ok) {
          setThread(res.messages);
        } else {
          setThread([]);
          setMessage((res && res.message) || "Could not open the live chat.");
        }
      }
    );
  }



  const select = (ticket) => {
    const previous = selectedRef.current;
    if (previous && previous.conversation && socketRef.current) {
      socketRef.current.emit(
        "conversation:leave",
        { conversationId: String(previous.conversation) },
        () => {}
      );
    }
    setSelectedId(ticket._id);
    setThread([]);
    setAiBox(null);
    setOrders(null);
    setMessage("");
    if (ticket.conversation) {
      joinConversation(ticket);
    }
  };



  const act = async (fn, okText) => {
    try {
      await fn();
      setMessage(okText);
      await load();
    } catch (e) {
      setMessage(e.message);
    }
  };



  const accept = (t) => {
    return act(() => {
      return supportFetch(`/api/support/tickets/${t._id}/accept`, token, {
        method: "POST",
      });
    }, "You joined the chat.");
  };



  const setStatus = (t, status) => {
    return act(() => {
      return supportFetch(`/api/support/tickets/${t._id}`, token, {
        method: "PATCH",
        body: { status },
      });
    }, "Ticket updated.");
  };



  const sendReply = (e) => {
    e.preventDefault();
    const text = reply.trim();
    if (!selected || !text) {
      return;
    }
    const socket = socketRef.current;
    if (selected.conversation && socket && socket.connected) {
      socket.emit(
        "message:send",
        {
          conversationId: String(selected.conversation),
          text,
          clientId: newClientId(),
        },
        (res) => {
          if (res.ok) {
            setReply("");
            setMessage("");
          } else {
            setMessage(res.message);
          }
        }
      );
      return;
    }
    // No live chat (ordinary ticket, or offline): use the normal request.
    act(() => {
      return supportFetch(`/api/support/tickets/${selected._id}/reply`, token, {
        method: "POST",
        body: {
          message: text,
          clientId: newClientId(),
        },
      }).then(() => {
        return setReply("");
      });
    }, "Reply sent.");
  };



  // AI help for the employee. Nothing is sent automatically: the draft only fills the reply box.
  const askAi = async (kind) => {
    if (!selected) {
      return;
    }
    setAiBusy(true);
    try {
      if (kind === "summary") {
        const data = await supportFetch(
          `/api/staff/tickets/${selected._id}/ai-summary`,
          token,
          { method: "POST" }
        );
        setAiBox({
          title:
            data.source === "ai"
              ? "AI summary"
              : "Basic summary (AI unavailable)",
          text: data.summary,
        });
      } else {
        const data = await supportFetch(
          `/api/staff/tickets/${selected._id}/ai-suggest`,
          token,
          { method: "POST" }
        );
        setReply(data.suggestion);
        setMessage(
          "Suggested reply added to the box. Please review and edit it before sending."
        );
      }
    } catch (e) {
      setMessage(e.message);
    }
    setAiBusy(false);
  };



  const toggleOrders = async () => {
    if (orders) {
      setOrders(null);
      return;
    }
    try {
      setOrders(
        await supportFetch(`/api/support/tickets/${selected._id}/orders`, token)
      );
    } catch (e) {
      setMessage(e.message);
    }
  };



  const waiting = tickets.filter((t) => {
    return t.isChatRequest && t.status === "open";
  });
  const others = tickets.filter((t) => {
    return !waiting.includes(t);
  });
  const item = (t) => {
    return (
      <button
        key={t._id}
        className={`support-ticket-item ${selectedId === t._id ? "active" : ""}`}
        onClick={() => {
          return select(t);
        }}
      >
        <strong>{t.ticketNumber}</strong>
        <span>{t.subject}</span>
        <small>
          {t.user?.name || "Customer"} · {t.status} · {t.priority} ·{" "}
          {when(t.createdAt)}
          {t.assignedAgent ? ` · ${t.assignedAgent.name}` : ""}
        </small>
      </button>
    );
  };



  return (
    <div>
      <h3>
        Chat queue &amp; tickets{" "}
        <small className={connected ? "live-on" : "live-off"}>
          {connected ? "● Live" : "● Reconnecting…"}
        </small>
      </h3>
      {message && <p>{message}</p>}
      <div className="support-admin-layout">
        <div className="support-ticket-list">
          <h4>Waiting chats ({waiting.length})</h4>
          {waiting.length === 0 && <p>No one is waiting.</p>}
          {waiting.map(item)}
          <h4>Other tickets</h4>
          {others.map(item)}
        </div>
        <div className="support-ticket-detail">
          {!selected ? (
            <p>Select an item to view details.</p>
          ) : (
            <>
              <h4>{selected.subject}</h4>
              <p>
                <strong>{selected.ticketNumber}</strong> · {selected.user?.name}{" "}
                ({selected.user?.email}) · priority {selected.priority}
              </p>
              {selected.handoffReason && (
                <p>
                  <strong>Why a human was requested:</strong>{" "}
                  {selected.handoffReason}
                </p>
              )}
              <p>{selected.description}</p>
              {selected.isChatRequest && selected.status === "open" && (
                <button
                  onClick={() => {
                    return accept(selected);
                  }}
                >
                  Accept chat
                </button>
              )}
              <label>
                {" "}
                Status:{" "}
                <select
                  value={selected.status}
                  onChange={(e) => {
                    return setStatus(selected, e.target.value);
                  }}
                >
                  <option value="open">Open</option>
                  <option value="assigned">Assigned to me</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
              <div className="support-ai-bar">
                <button
                  className="secondary"
                  disabled={aiBusy}
                  onClick={() => {
                    return askAi("summary");
                  }}
                >
                  AI summary
                </button>
                <button
                  className="secondary"
                  disabled={aiBusy}
                  onClick={() => {
                    return askAi("suggest");
                  }}
                >
                  Suggest reply
                </button>
                <button className="secondary" onClick={toggleOrders}>
                  {orders ? "Hide order status" : "Order status"}
                </button>
              </div>
              {orders && (
                <div className="support-ticket-note">
                  <strong>Orders of {selected.user?.name || "customer"}</strong>
                  {orders.length === 0 ? (
                    <div>No orders yet.</div>
                  ) : (
                    <ul>
                      {orders.map((o) => {
                        return (
                          <li key={o.id}>
                            #{o.shortId} · {o.status} · payment:{" "}
                            {o.paymentStatus}
                            {o.refundedAmount > 0
                              ? ` (refunded ₹${o.refundedAmount})`
                              : ""}{" "}
                            · ₹{o.totalAmount} · {when(o.createdAt)}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
              {aiBox && (
                <div className="support-ticket-note">
                  <strong>{aiBox.title}</strong>
                  <div className="pre-wrap">{aiBox.text}</div>
                </div>
              )}
              <div className="support-ticket-messages">
                {selected.conversation
                  ? thread.map((m) => {
                      return (
                        <div key={m.id}>
                          <strong>
                            {m.role === "user"
                              ? "Customer"
                              : m.role === "assistant"
                                ? "AI"
                                : m.senderName || m.role}
                            :
                          </strong>{" "}
                          {m.content}
                        </div>
                      );
                    })
                  : (selected.messages || []).map((m, i) => {
                      return (
                        <div key={i}>
                          <strong>{m.senderName || m.senderRole}:</strong>{" "}
                          {m.message}
                        </div>
                      );
                    })}
              </div>
              <form onSubmit={sendReply} className="support-reply-form">
                <input
                  value={reply}
                  onChange={(e) => {
                    return setReply(e.target.value);
                  }}
                  placeholder="Write a reply to the customer…"
                  maxLength={2000}
                />
                <button type="submit">Send</button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

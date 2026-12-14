import React, { useCallback, useEffect, useRef, useState } from "react";
import { supportFetch, newClientId } from "../apiClient";
import { connectSocket } from "../socket";

const GREETING = {
  role: "assistant",
  content:
    "Hi! I'm your E-Store support assistant. I can help with products, orders, refunds, returns, or connect you with a human.",
};
const STORE_KEY = "supportConversationId";

// Turn a message saved on the server into what the widget shows.
const fromServer = (m) => {
  return {
    id: m.id,
    role: m.role,
    content:
      m.role === "agent" && m.senderName
        ? `${m.senderName}: ${m.content}`
        : m.content,
  };
};



export default function SupportChat({ token }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [conversationId, setConversationId] = useState(
    localStorage.getItem(STORE_KEY) || null
  );
  const [status, setStatus] = useState("active"); // active | waiting_for_agent | with_agent | closed
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(null); // action waiting for OTP + confirm
  const [code, setCode] = useState("");
  const [ticketNumber, setTicketNumber] = useState(null);
  const [agentName, setAgentName] = useState(null);
  const [banner, setBanner] = useState(""); // live connection / agent notices
  const [lists, setLists] = useState(null); // "my tickets" / "my refunds" results
  const bottomRef = useRef(null);
  const socketRef = useRef(null);

  const say = (content, role = "assistant") => {
    return setMessages((old) => {
      return [
        ...old,
        {
          role,
          content,
        },
      ];
    });
  };



  const run = async (fn) => {
    setLoading(true);
    try {
      await fn();
    } catch (error) {
      say(error.message);
    } finally {
      setLoading(false);
    }
  };



  // Remember the chat so a page refresh does not lose it.
  const rememberConversation = (id) => {
    if (id) {
      localStorage.setItem(STORE_KEY, id);
    } else {
      localStorage.removeItem(STORE_KEY);
    }
    setConversationId(id);
  };



  const addMessage = (m) => {
    return setMessages((old) => {
      return old.some((x) => {
        return x.id && x.id === m.id;
      })
        ? old
        : [...old, m];
    });
  };



  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, pending]);

  // Load the saved history from the server (after a refresh or a reconnect).
  const loadHistory = useCallback(
    async (id) => {
      const data = await supportFetch(`/api/support/conversation/${id}`, token);
      setStatus(data.status);
      setTicketNumber(data.ticketNumber);
      setAgentName(data.agentName);
      setPending(data.pendingAction || null);
      setMessages([GREETING, ...data.messages.map(fromServer)]);
    },
    [token]
  );

  // On page load: restore the previous chat if it is still open.
  useEffect(() => {
    if (!token || !conversationId) {
      return;
    }
    loadHistory(conversationId).catch(() => {
      return rememberConversation(null);
    });
    // eslint-disable-next-line
  }, [token]);

  // Live connection: opens while the chat is open and a conversation exists.
  useEffect(() => {
    if (!token || !open || !conversationId) {
      return undefined;
    }
    const socket = connectSocket(token);
    socketRef.current = socket;

    // Runs on the first connect AND after every reconnect, so nothing is missed.
    socket.on("connect", () => {
      socket.emit("conversation:join", { conversationId }, (res) => {
        if (!res || !res.ok) {
          setBanner((res && res.message) || "Could not join the live chat.");
          return;
        }
        setBanner("");
        loadHistory(conversationId).catch(() => {});
      });
    });
    socket.on("disconnect", () => {
      return setBanner("Connection lost. Reconnecting…");
    });
    socket.on("connect_error", () => {
      return setBanner("Live connection unavailable. Retrying…");
    });
    socket.on("message:new", (data) => {
      if (data.conversationId === conversationId) {
        addMessage(fromServer(data.message));
      }
    });
    socket.on("conversation:status", (data) => {
      if (data.conversationId !== conversationId) {
        return;
      }
      setStatus(data.status);
      if (data.ticketNumber) {
        setTicketNumber(data.ticketNumber);
      }
      setAgentName(data.agentName || null);
      if (data.status === "closed") {
        setBanner(
          "This chat was closed. Send a new message to start another one."
        );
      }
    });
    socket.on("agent:joined", () => {
      return setBanner("");
    });
    socket.on("agent:disconnected", (d) => {
      return setBanner(
        `Your agent lost their connection. Waiting up to ${d.graceSeconds} seconds for them to return…`
      );
    });
    socket.on("agent:reconnected", () => {
      return setBanner("");
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, open, conversationId, loadHistory]);

  const sendMessage = (text = input) => {
    const clean = text.trim();
    if (!clean || loading) {
      return;
    }

    // A human is involved: send over the live connection. The saved message comes back to everyone in the chat.
    if (humanActive) {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        setBanner("Not connected yet. Please wait a moment and try again.");
        return;
      }
      setInput("");
      socket.emit(
        "message:send",
        {
          conversationId,
          text: clean,
          clientId: newClientId(),
        },
        (res) => {
          if (!res.ok) {
            setBanner(res.message);
          }
        }
      );
      return;
    }

    // Chat was closed: start a fresh conversation.
    if (status === "closed") {
      rememberConversation(null);
      setStatus("active");
      setMessages([GREETING]);
      setBanner("");
    }

    setInput("");
    say(clean, "user");
    run(async () => {
      const data = await supportFetch("/api/support/chat", token, {
        method: "POST",
        body: {
          message: clean,
          clientId: newClientId(),
          conversationId: status === "closed" ? null : conversationId,
        },
      });
      rememberConversation(data.conversationId);
      setStatus(data.status);
      if (data.reply) {
        say(data.reply);
      }
      setPending(data.pendingAction || null);
      if (data.ticketNumber) {
        setTicketNumber(data.ticketNumber);
      }
    });
  };



  const requestHuman = () => {
    return run(async () => {
      const data = await supportFetch("/api/support/handoff", token, {
        method: "POST",
        body: { conversationId: status === "closed" ? null : conversationId },
      });
      rememberConversation(data.conversationId);
      setStatus("waiting_for_agent");
      setTicketNumber(data.ticketNumber);
      say(data.message);
    });
  };



  const verifyCode = () => {
    return run(async () => {
      const data = await supportFetch("/api/support/verify-otp", token, {
        method: "POST",
        body: {
          conversationId,
          code,
        },
      });
      setPending(data.pendingAction);
      setCode("");
      say(data.message);
    });
  };



  const resendCode = () => {
    return run(async () => {
      const data = await supportFetch("/api/support/resend-otp", token, {
        method: "POST",
        body: { conversationId },
      });
      setPending(data.pendingAction);
      say(data.message);
    });
  };



  const confirm = (yes) => {
    return run(async () => {
      const data = await supportFetch("/api/support/confirm", token, {
        method: "POST",
        body: {
          conversationId,
          confirm: yes,
        },
      });
      say(data.message);
      setPending(null);
    });
  };



  const showList = (kind) => {
    return run(async () => {
      const data = await supportFetch(
        kind === "tickets"
          ? "/api/support/tickets/my"
          : "/api/support/refunds/my",
        token
      );
      setLists({
        kind,
        data,
      });
    });
  };



  if (!token) {
    return null;
  }
  const humanActive = ["waiting_for_agent", "with_agent"].includes(status);
  const headerText =
    status === "with_agent"
      ? `Chatting with ${agentName || "a support agent"}`
      : status === "waiting_for_agent"
        ? "Waiting for an agent…"
        : status === "closed"
          ? "Chat closed"
          : "AI assistant · Human help available";

  return (
    <>
      <button
        className="support-launcher"
        onClick={() => {
          return setOpen((v) => {
            return !v;
          });
        }}
        aria-label="Open customer support"
      >
        {open ? "×" : "Help"}
      </button>
      {open && (
        <section className="support-panel" aria-label="AI customer support">
          <header className="support-header">
            <div>
              <strong>E-Store Support</strong>
              <small>{headerText}</small>
            </div>
            <button
              onClick={() => {
                return setOpen(false);
              }}
              aria-label="Close support"
            >
              ×
            </button>
          </header>
          {banner && <div className="support-banner">{banner}</div>}
          <div className="support-messages">
            {messages.map((m, i) => {
              return (
                <div key={m.id || i} className={`support-message ${m.role}`}>
                  <span>{m.content}</span>
                </div>
              );
            })}
            {loading && (
              <div className="support-message assistant">Working…</div>
            )}

            {pending && (
              <div className="support-confirm">
                <p>
                  <strong>{pending.description}</strong>
                </p>
                {pending.route === "admin" && (
                  <p>
                    This amount needs admin approval, so it will not be paid
                    instantly.
                  </p>
                )}
                {!pending.otpVerified ? (
                  <>
                    <p>We emailed a 6-digit code to {pending.otpSentTo}.</p>
                    <input
                      value={code}
                      onChange={(e) => {
                        return setCode(e.target.value.replace(/\D/g, ""));
                      }}
                      placeholder="Enter code"
                      maxLength={6}
                      inputMode="numeric"
                    />
                    <button
                      disabled={loading || code.length !== 6}
                      onClick={verifyCode}
                    >
                      Verify code
                    </button>
                    <button
                      className="secondary"
                      disabled={loading}
                      onClick={resendCode}
                    >
                      Resend code
                    </button>
                  </>
                ) : (
                  <>
                    <p>Code verified ✔ Please confirm.</p>
                    <button
                      disabled={loading}
                      onClick={() => {
                        return confirm(true);
                      }}
                    >
                      Yes, confirm
                    </button>
                  </>
                )}
                <button
                  className="secondary"
                  disabled={loading}
                  onClick={() => {
                    return confirm(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            )}

            {ticketNumber && humanActive && (
              <div className="support-ticket-note">
                Chat request: <strong>{ticketNumber}</strong>
              </div>
            )}
            {lists && (
              <div className="support-ticket-note">
                <strong>
                  {lists.kind === "tickets"
                    ? "Your support tickets"
                    : "Your refunds"}
                </strong>
                {lists.data.length === 0 && <div>Nothing yet.</div>}
                {lists.data.map((x) => {
                  return (
                    <div key={x._id}>
                      {lists.kind === "tickets"
                        ? `${x.ticketNumber} · ${x.status} — ${x.subject}`
                        : `${x.currency} ${x.amount} · ${x.status}${x.decisionReason ? " — " + x.decisionReason : ""}`}
                    </div>
                  );
                })}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
          <div className="support-quick-actions">
            {!humanActive && (
              <button onClick={requestHuman} disabled={loading}>
                Talk to a human
              </button>
            )}
            <button
              onClick={() => {
                return sendMessage("Show me my recent orders.");
              }}
              disabled={loading || humanActive}
            >
              My orders
            </button>
            <button
              onClick={() => {
                return showList("refunds");
              }}
              disabled={loading}
            >
              My refunds
            </button>
            <button
              onClick={() => {
                return showList("tickets");
              }}
              disabled={loading}
            >
              My tickets
            </button>
          </div>
          <form
            className="support-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              value={input}
              onChange={(e) => {
                return setInput(e.target.value);
              }}
              placeholder={
                humanActive ? "Message the agent…" : "Type your question…"
              }
              maxLength={2000}
            />
            <button type="submit" disabled={loading || !input.trim()}>
              Send
            </button>
          </form>
        </section>
      )}
    </>
  );
}

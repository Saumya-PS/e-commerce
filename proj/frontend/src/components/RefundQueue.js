import React, { useEffect, useState } from "react";
import { apiFetch } from "../apiClient";

const when = (d) => {
  return d ? new Date(d).toLocaleString() : "-";
};



// Staff (agents and admins): refund request list with all details needed to decide.
export default function RefundQueue({ token }) {
  const [refunds, setRefunds] = useState([]);
  const [detail, setDetail] = useState(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");

  const load = async () => {
    try {
      setRefunds(await apiFetch("/api/refunds", token));
    } catch (e) {
      setMessage(e.message);
    }
  };



  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => {
      return clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = async (id) => {
    try {
      setDetail(await apiFetch(`/api/refunds/${id}`, token));
      setReason("");
    } catch (e) {
      setMessage(e.message);
    }
  };



  const decide = async (kind) => {
    try {
      const data = await apiFetch(
        `/api/refunds/${detail.refund._id}/${kind}`,
        token,
        {
          method: "POST",
          body: { reason },
        }
      );
      setMessage(data.message);
      await load();
      await open(detail.refund._id);
    } catch (e) {
      setMessage(e.message);
    }
  };



  const [note, setNote] = useState("");
  const markRefunded = async () => {
    try {
      const data = await apiFetch(
        `/api/refunds/${detail.refund._id}/mark-refunded`,
        token,
        {
          method: "POST",
          body: { note },
        }
      );
      setMessage(data.message);
      setNote("");
      await load();
      await open(detail.refund._id);
    } catch (e) {
      setMessage(e.message);
    }
  };



  const pending = refunds.filter((r) => {
    return r.status === "pending_admin";
  });
  const toPay = refunds.filter((r) => {
    return r.status === "approved";
  });
  const done = refunds.filter((r) => {
    return r.status !== "pending_admin" && r.status !== "approved";
  });
  const row = (r) => {
    return (
      <button
        key={r._id}
        className={`support-ticket-item ${detail?.refund._id === r._id ? "active" : ""}`}
        onClick={() => {
          return open(r._id);
        }}
      >
        <strong>
          {r.currency} {r.amount}{" "}
          {r.verification?.result && (
            <span className={`verdict ${r.verification.result.toLowerCase()}`}>
              {r.verification.result}
            </span>
          )}
        </strong>
        <span>
          {r.user?.name} · {r.status}
        </span>
        <small>
          {r.priority} priority · {when(r.createdAt)}
        </small>
      </button>
    );
  };



  const r = detail?.refund;

  return (
    <div>
      <h3>Refund requests</h3>
      <p className="muted">
        Each request is checked automatically. GREEN means every check passed,
        RED means a problem was found. This app never pays refunds: approve, pay
        the customer yourself, then press "Mark as refunded".
      </p>
      {message && <p>{message}</p>}
      <div className="support-admin-layout">
        <div className="support-ticket-list">
          <h4>Pending ({pending.length})</h4>
          {pending.length === 0 && <p>Nothing to approve.</p>}
          {pending.map(row)}
          <h4>Approved, waiting for your payment ({toPay.length})</h4>
          {toPay.map(row)}
          <h4>Decided</h4>
          {done.map(row)}
        </div>
        <div className="support-ticket-detail">
          {!r ? (
            <p>Select a refund to review.</p>
          ) : (
            <>
              <h4>
                {r.currency} {r.amount} — {r.status}
              </h4>
              <p>
                <strong>Customer:</strong> {r.user?.name} ({r.user?.email})
              </p>
              <p>
                <strong>Order:</strong> {String(r.order)} · total{" "}
                {detail.order?.totalAmount} · status {detail.order?.status} ·
                payment {detail.order?.paymentStatus}
              </p>
              <p>
                <strong>Reason given:</strong> {r.reason}
              </p>
              <p>
                <strong>OTP verified:</strong>{" "}
                {r.otpVerifiedAt ? `Yes, ${when(r.otpVerifiedAt)}` : "No"}
              </p>
              <p>
                <strong>Risk flags:</strong>{" "}
                {r.riskFlags?.length ? r.riskFlags.join(", ") : "None"}
              </p>
              <p>
                <strong>Approvals:</strong> {r.approvals?.length || 0} of{" "}
                {r.approvalsNeeded}{" "}
                {r.approvals
                  ?.map((a) => {
                    return `(${a.admin?.name})`;
                  })
                  .join(" ")}
              </p>
              {r.verification?.result ? (
                <div
                  className={`verdict-box ${r.verification.result.toLowerCase()}`}
                >
                  <strong>
                    Verification:{" "}
                    <span
                      className={`verdict ${r.verification.result.toLowerCase()}`}
                    >
                      {r.verification.result}
                    </span>
                  </strong>{" "}
                  ({when(r.verification.verifiedAt)})
                  <div className="pre-wrap">{r.verification.explanation}</div>
                  {r.verification.checks
                    ?.filter((c) => {
                      return !c.passed;
                    })
                    .map((c) => {
                      return (
                        <div key={c.key}>
                          ✘ {c.name} — {c.detail}
                        </div>
                      );
                    })}
                  <small>
                    GREEN is not an approval and does not pay anything. You
                    decide.
                  </small>
                </div>
              ) : (
                <p className="muted">
                  Not verified yet. Ask staff to press Verify (Refund AI
                  Assist).
                </p>
              )}
              <div className="support-ticket-messages">
                <strong>Checks</strong>
                {r.checks?.map((c, i) => {
                  return (
                    <div key={i}>
                      {c.passed ? "✔" : "✘"} {c.name} — {c.detail}
                    </div>
                  );
                })}
                <strong>Items (evidence)</strong>
                {detail.order?.items?.map((it, i) => {
                  return (
                    <div key={i}>
                      {it.quantity} × {it.name} @ {it.price}
                    </div>
                  );
                })}
                <strong>Customer's other refunds</strong>
                {detail.history.length === 0 && <div>None</div>}
                {detail.history.map((h) => {
                  return (
                    <div key={h._id}>
                      {when(h.createdAt)} · {h.amount} · {h.status}
                    </div>
                  );
                })}
                <strong>Audit history</strong>
                {detail.audit.map((a) => {
                  return (
                    <div key={a._id}>
                      {when(a.createdAt)} · {a.action}
                    </div>
                  );
                })}
              </div>
              {r.decisionReason && (
                <p>
                  <strong>Decision:</strong> {r.decisionReason}
                </p>
              )}
              {r.payoutNote && (
                <p>
                  <strong>Paid outside the app:</strong> {r.payoutNote} (
                  {when(r.paidAt)})
                </p>
              )}
              {r.status === "approved" && (
                <div className="support-reply-form">
                  <input
                    value={note}
                    onChange={(e) => {
                      return setNote(e.target.value);
                    }}
                    placeholder="How / when you paid (required)"
                  />
                  <button
                    onClick={markRefunded}
                    disabled={note.trim().length < 3}
                  >
                    Mark as refunded
                  </button>
                </div>
              )}
              {r.status === "pending_admin" && (
                <div className="support-reply-form">
                  <input
                    value={reason}
                    onChange={(e) => {
                      return setReason(e.target.value);
                    }}
                    placeholder="Reason (required)"
                  />
                  <button
                    onClick={() => {
                      return decide("approve");
                    }}
                    disabled={reason.trim().length < 3}
                  >
                    Approve
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      return decide("reject");
                    }}
                    disabled={reason.trim().length < 3}
                  >
                    Reject
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

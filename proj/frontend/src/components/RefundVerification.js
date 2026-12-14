import React, { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../apiClient";

const when = (d) => {
  return d ? new Date(d).toLocaleString() : "-";
};



// Staff "AI assistance" area: view refund requests, ask for verification, see GREEN / RED and why.
// The checks are done by the backend. The AI only explains the result in plain words.
export default function RefundVerification({ token }) {
  const [refunds, setRefunds] = useState([]);
  const [detail, setDetail] = useState(null);
  const [filter, setFilter] = useState("pending_admin");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setRefunds(
        await apiFetch(
          `/api/staff/refunds${filter ? `?status=${filter}` : ""}`,
          token
        )
      );
    } catch (e) {
      setMessage(e.message);
    }
  }, [token, filter]);
  useEffect(() => {
    load();
  }, [load]);

  const open = async (id) => {
    setMessage("");
    try {
      setDetail(await apiFetch(`/api/staff/refunds/${id}`, token));
    } catch (e) {
      setMessage(e.message);
    }
  };



  const verify = async () => {
    setBusy(true);
    setMessage("");
    try {
      await apiFetch(`/api/staff/refunds/${detail.refund._id}/verify`, token, {
        method: "POST",
      });
      await open(detail.refund._id);
      await load();
    } catch (e) {
      setMessage(e.message);
    }
    setBusy(false);
  };



  const r = detail?.refund;
  const v = r?.verification;
  const big = r && r.amount >= detail.fullCheckThreshold;

  return (
    <div>
      <h3>Refund verification (AI assistance)</h3>
      <p className="muted">
        GREEN means all checks passed. It does <strong>not</strong> approve a
        refund. RED means a person must look closer. Admins make the final
        decision.
      </p>
      {message && <p className="error">{message}</p>}
      <label>
        Show:{" "}
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setDetail(null);
          }}
        >
          <option value="pending_admin">Waiting for admin</option>
          <option value="">All</option>
          <option value="paid">Paid</option>
          <option value="rejected">Rejected</option>
          <option value="failed">Failed</option>
        </select>
      </label>
      <div className="support-admin-layout">
        <div className="support-ticket-list">
          {refunds.length === 0 && <p>No refund requests.</p>}
          {refunds.map((x) => {
            return (
              <button
                key={x._id}
                className={`support-ticket-item ${r?._id === x._id ? "active" : ""}`}
                onClick={() => {
                  return open(x._id);
                }}
              >
                <strong>
                  {x.currency} {x.amount}{" "}
                  {x.verification?.result && (
                    <span
                      className={`verdict ${x.verification.result.toLowerCase()}`}
                    >
                      {x.verification.result}
                    </span>
                  )}
                </strong>
                <span>
                  {x.user?.name} · {x.status}
                </span>
                <small>{when(x.createdAt)}</small>
              </button>
            );
          })}
        </div>
        <div className="support-ticket-detail">
          {!r ? (
            <p>Select a refund request.</p>
          ) : (
            <>
              <h4>
                {r.currency} {r.amount} · {r.status}
              </h4>
              <p>
                <strong>Customer:</strong> {r.user?.name} ({r.user?.email}) ·
                member since {when(r.user?.createdAt)}
              </p>
              <p>
                <strong>Order:</strong> {String(r.order)} · total{" "}
                {detail.order?.totalAmount} · {detail.order?.status} · payment{" "}
                {detail.order?.paymentStatus} · already refunded{" "}
                {detail.order?.refundedAmount || 0}
              </p>
              <p>
                <strong>Reason given:</strong> {r.reason}
              </p>
              <p>
                <strong>Customer history:</strong> {detail.history.length} other
                refund request(s), {detail.cancelledOrders} cancelled order(s)
              </p>
              {big && (
                <p className="muted">
                  This is {detail.currency} {detail.fullCheckThreshold} or more:
                  verification is required before an admin can approve it.
                </p>
              )}

              <button disabled={busy} onClick={verify}>
                {busy ? "Checking…" : v ? "Verify again" : "Verify with AI"}
              </button>

              {v && (
                <div className={`verdict-box ${v.result.toLowerCase()}`}>
                  <h4>
                    <span className={`verdict ${v.result.toLowerCase()}`}>
                      {v.result}
                    </span>{" "}
                    {v.result === "GREEN"
                      ? "All checks passed"
                      : "Needs human review"}
                  </h4>
                  <p className="muted">
                    Checked {when(v.verifiedAt)}
                    {v.verifiedBy?.name ? ` by ${v.verifiedBy.name}` : ""}
                    {r.status === "pending_admin"
                      ? " · result is on the admin approval queue"
                      : ""}
                  </p>
                  <div className="pre-wrap">{v.explanation}</div>
                  <p className="muted">
                    {v.explanationSource === "ai"
                      ? "Explanation written by AI from the checks below."
                      : "Automatic summary (AI not used)."}
                  </p>
                  <div className="support-ticket-messages">
                    {v.checks.map((c) => {
                      return (
                        <div key={c.key}>
                          {c.passed ? "✔" : "✘"} <strong>{c.name}</strong> —{" "}
                          {c.detail}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

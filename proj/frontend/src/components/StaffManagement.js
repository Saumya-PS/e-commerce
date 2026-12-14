import React, { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../apiClient";

const when = (d) => {
  return d ? new Date(d).toLocaleString() : "-";
};



// Admin only: invite staff (employee ID + one-time PIN), see all staff accounts, deactivate / revoke, watch activity.
export default function StaffManagement({ token }) {
  const [staff, setStaff] = useState([]);
  const [invites, setInvites] = useState([]);
  const [activity, setActivity] = useState([]);
  const [overview, setOverview] = useState(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    employeeId: "",
  });
  const [newPin, setNewPin] = useState(null); // { email, employeeId, pin } - shown ONCE, then forgotten
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, i, a, o] = await Promise.all([
        apiFetch("/api/admin/staff", token),
        apiFetch("/api/admin/staff/invites", token),
        apiFetch("/api/admin/staff-activity", token),
        apiFetch("/api/admin/support-overview", token),
      ]);
      setStaff(s);
      setInvites(i);
      setActivity(a);
      setOverview(o);
    } catch (e) {
      setMessage(e.message);
    }
  }, [token]);
  useEffect(() => {
    load();
  }, [load]);

  const createInvite = async (e) => {
    e.preventDefault();
    setMessage("");
    try {
      const data = await apiFetch("/api/admin/staff/invites", token, {
        method: "POST",
        body: form,
      });
      setNewPin({
        email: data.invite.email,
        employeeId: data.invite.employeeId,
        pin: data.pin,
      });
      setForm({
        name: "",
        email: "",
        employeeId: "",
      });
      load();
    } catch (err) {
      setMessage(err.message);
    }
  };



  const doAction = async (path, okText, question) => {
    if (question && !window.confirm(question)) {
      return;
    }
    try {
      await apiFetch(path, token, { method: "POST" });
      setMessage(okText);
      load();
    } catch (e) {
      setMessage(e.message);
    }
  };



  return (
    <div>
      <h3>Staff management</h3>
      {message && <p className="error">{message}</p>}

      {overview && (
        <p>
          Waiting chats: <strong>{overview.tickets.waiting}</strong> · Active
          chats: <strong>{overview.tickets.assigned}</strong> · Refunds awaiting
          approval: <strong>{overview.refunds.pendingAdmin}</strong> (not yet
          verified by staff: {overview.refunds.notYetVerified})
        </p>
      )}

      <h4>Invite a staff member</h4>
      <form onSubmit={createInvite} className="support-reply-form">
        <input
          placeholder="Full name"
          value={form.name}
          onChange={(e) => {
            return setForm({
              ...form,
              name: e.target.value,
            });
          }}
          required
        />
        <input
          type="email"
          placeholder="Work email"
          value={form.email}
          onChange={(e) => {
            return setForm({
              ...form,
              email: e.target.value,
            });
          }}
          required
        />
        <input
          placeholder="Employee ID (roll number), e.g. EMP-101"
          value={form.employeeId}
          onChange={(e) => {
            return setForm({
              ...form,
              employeeId: e.target.value,
            });
          }}
          maxLength={20}
          required
        />
        <button type="submit">Create invitation</button>
      </form>

      {newPin && (
        <div className="pin-box">
          <p>
            Activation details for <strong>{newPin.email}</strong>
          </p>
          <p>
            Employee ID: <strong>{newPin.employeeId}</strong>
          </p>
          <p className="pin-digits">{newPin.pin}</p>
          <p>
            Give them the employee ID and this PIN now.{" "}
            <strong>The PIN will not be shown again.</strong> It works once and
            expires.
          </p>
          <button
            onClick={() => {
              return setNewPin(null);
            }}
          >
            I have shared the PIN
          </button>
        </div>
      )}

      <h4>Staff accounts</h4>
      <table className="admin-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Employee ID</th>
            <th>Role</th>
            <th>Status</th>
            <th>Last login</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {staff.map((s) => {
            return (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.email}</td>
                <td>{s.employeeId || "-"}</td>
                <td>{s.role}</td>
                <td>{s.status}</td>
                <td>{when(s.lastLoginAt)}</td>
                <td>
                  {s.role === "staff" && (
                    <>
                      {s.status === "active" ? (
                        <button
                          className="secondary"
                          onClick={() => {
                            return doAction(
                              `/api/admin/staff/${s.id}/deactivate`,
                              "Account deactivated.",
                              `Deactivate ${s.name}? Their chats go back to the queue.`
                            );
                          }}
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            return doAction(
                              `/api/admin/staff/${s.id}/reactivate`,
                              "Account reactivated."
                            );
                          }}
                        >
                          Reactivate
                        </button>
                      )}
                      <button
                        className="secondary"
                        onClick={() => {
                          return doAction(
                            `/api/admin/staff/${s.id}/revoke`,
                            "Staff access revoked.",
                            `Permanently revoke staff access for ${s.name}?`
                          );
                        }}
                      >
                        Revoke
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h4>Invitations</h4>
      <table className="admin-table">
        <thead>
          <tr>
            <th>Email</th>
            <th>Employee ID</th>
            <th>Status</th>
            <th>Wrong tries</th>
            <th>Expires</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {invites.map((i) => {
            return (
              <tr key={i.id}>
                <td>{i.email}</td>
                <td>{i.employeeId}</td>
                <td>{i.status}</td>
                <td>{i.attempts}</td>
                <td>{when(i.expiresAt)}</td>
                <td>
                  {i.status === "pending" && (
                    <button
                      className="secondary"
                      onClick={() => {
                        return doAction(
                          `/api/admin/staff/invites/${i.id}/revoke`,
                          "Invitation revoked."
                        );
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h4>Recent staff activity</h4>
      <div className="support-ticket-messages">
        {activity.length === 0 && <div>No activity yet.</div>}
        {activity.map((a) => {
          return (
            <div key={a.id}>
              {when(a.at)} ·{" "}
              <strong>{a.staff ? a.staff.name : "system"}</strong> · {a.action}
            </div>
          );
        })}
      </div>
    </div>
  );
}

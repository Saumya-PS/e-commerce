import React, { useState } from "react";
import { Link } from "react-router-dom";
import { API_URL } from "../api";

// Public page for a new staff member.
// They type the email the admin invited, the Employee ID (roll number) and the 4-digit PIN
// the admin gave them, and then choose their own password.
export default function ActivateStaff() {
  const [form, setForm] = useState({
    email: "",
    employeeId: "",
    pin: "",
    password: "",
    confirm: "",
  });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  // Returns a function that updates one field of the form.
  const setField = (key) => {
    return (e) => {
      return setForm({
        ...form,
        [key]: e.target.value,
      });
    };
  };



  const submit = async (e) => {
    e.preventDefault();
    setError("");

    if (form.password !== form.confirm) {
      setError("The two passwords do not match.");
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/auth/staff/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email,
          employeeId: form.employeeId,
          pin: form.pin,
          password: form.password,
        }),
      });
      const data = await response.json().catch(() => {
        return {};
      });

      if (!response.ok) {
        setError(data.message || "Activation failed.");
        return;
      }
      setDone(true);
    } catch (err) {
      setError("Could not reach the server.");
    }
  };



  if (done) {
    return (
      <div className="narrow-container">
        <h2>Account activated</h2>
        <p>You can log in now.</p>
        <Link to="/login">Go to login</Link>
      </div>
    );
  }

  return (
    <div className="narrow-container">
      <h2>Activate staff account</h2>

      {error && <p className="error">{error}</p>}

      <form onSubmit={submit}>
        <input
          type="email"
          placeholder="Invited email"
          value={form.email}
          onChange={setField("email")}
          required
        />
        <input
          placeholder="Employee ID (roll number), e.g. EMP-101"
          value={form.employeeId}
          onChange={setField("employeeId")}
          maxLength={20}
          required
        />
        <input
          placeholder="4-digit PIN"
          value={form.pin}
          onChange={(e) => {
            return setForm({
              ...form,
              pin: e.target.value.replace(/\D/g, "").slice(0, 4),
            });
          }}
          inputMode="numeric"
          maxLength={4}
          required
        />
        <input
          type="password"
          placeholder="Choose a password (8+ characters, letters and numbers)"
          value={form.password}
          onChange={setField("password")}
          required
        />
        <input
          type="password"
          placeholder="Repeat password"
          value={form.confirm}
          onChange={setField("confirm")}
          required
        />
        <button type="submit" disabled={form.pin.length !== 4}>
          Activate
        </button>
      </form>
    </div>
  );
}

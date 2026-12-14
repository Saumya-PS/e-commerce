import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { API_URL } from "../api";

// One simple login screen for everyone (customers, staff and admins): email + password.
// Staff get their account by activating an invitation (employee ID + PIN from the admin).
function Login({ onLoginSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
        }),
      });
      const data = await response.json().catch(() => {
        return {};
      });

      if (!response.ok) {
        setError(data.message || "Something went wrong");
        return;
      }

      onLoginSuccess(data.token, data.name, data.isAdmin, data.isAgent);
      navigate("/");
    } catch (err) {
      setError("Something went wrong. Is the backend server running?");
    }
  };



  return (
    <div className="narrow-container">
      <h2>Login</h2>

      {error && <p className="error">{error}</p>}

      <form onSubmit={handleLogin}>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => {
            return setEmail(e.target.value);
          }}
          required
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => {
            return setPassword(e.target.value);
          }}
          required
        />
        <button type="submit">Login</button>
      </form>

      <p>
        Don't have an account? <Link to="/register">Register here</Link>
      </p>
      <p>
        New staff member?{" "}
        <Link to="/activate-staff">Activate your staff account</Link>
      </p>
    </div>
  );
}



export default Login;

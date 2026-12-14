import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { API_URL } from "../api";

function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Registration failed");
        return;
      }

      setSuccess("Registered successfully! Redirecting to login...");
      setTimeout(() => {
        return navigate("/login");
      }, 1500);
    } catch (err) {
      setError("Something went wrong. Is the backend server running?");
    }
  };



  return (
    <div className="narrow-container">
      <h2>Register</h2>
      {error && <p className="error">{error}</p>}
      {success && (
        <p
          style={{
            color: "green",
            textAlign: "center",
          }}
        >
          {success}
        </p>
      )}
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Name"
          value={name}
          onChange={(e) => {
            return setName(e.target.value);
          }}
          required
        />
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
        <button type="submit">Register</button>
      </form>
      <p>
        Already have an account? <Link to="/login">Login here</Link>
      </p>
    </div>
  );
}



export default Register;

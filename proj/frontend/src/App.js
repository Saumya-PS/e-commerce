import React, { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { API_URL } from "./api";

import Navbar from "./components/Navbar";
import ProductList from "./components/ProductList";
import Login from "./components/Login";
import Register from "./components/Register";
import Cart from "./components/Cart";
import Orders from "./components/Orders";
import AdminDashboard from "./components/AdminDashboard";
import SupportChat from "./components/SupportChat";
import StaffDashboard from "./components/StaffDashboard";
import ActivateStaff from "./components/ActivateStaff";

// This is the main App component. It:
// - keeps track of login state (token, name, isAdmin) using localStorage
// - keeps track of the cart items count (for the navbar badge)
// - sets up all the page routes
function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [, setName] = useState(localStorage.getItem("name") || "");
  const [isAdmin, setIsAdmin] = useState(
    localStorage.getItem("isAdmin") === "true"
  );
  const [isAgent, setIsAgent] = useState(
    localStorage.getItem("isAgent") === "true"
  );
  const [cart, setCart] = useState([]);

  const isLoggedIn = Boolean(token);
  const isStaff = isAdmin || isAgent; // admins and agents can use the Support dashboard

  // load the cart whenever the user logs in
  useEffect(() => {
    if (token && !isStaff) {
      fetch(`${API_URL}/api/cart`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          return res.json();
        })
        .then((data) => {
          console.log("Cart API response:", data);
          setCart(Array.isArray(data) ? data : []);
        })
        .catch((err) => {
          return console.error("Cart error:", err);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleLoginSuccess = (newToken, newName, newIsAdmin, newIsAgent) => {
    localStorage.setItem("token", newToken);
    localStorage.setItem("name", newName);
    localStorage.setItem("isAdmin", newIsAdmin);
    localStorage.setItem("isAgent", Boolean(newIsAgent));
    setToken(newToken);
    setName(newName);
    setIsAdmin(newIsAdmin);
    setIsAgent(Boolean(newIsAgent));
  };



  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("name");
    localStorage.removeItem("isAdmin");
    localStorage.removeItem("isAgent");
    setIsAgent(false);
    setToken("");
    setName("");
    setIsAdmin(false);
    setCart([]);
  };



  const cartCount = Array.isArray(cart)
    ? cart.reduce((sum, item) => {
        return sum + (item.quantity || 0);
      }, 0)
    : 0;

  return (
    <BrowserRouter>
      <Navbar
        isLoggedIn={isLoggedIn}
        isAdmin={isAdmin}
        isStaff={isStaff}
        cartCount={cartCount}
        onLogout={handleLogout}
      />

      <Routes>
        <Route
          path="/"
          element={
            isStaff ? (
              <Navigate to={isAdmin ? "/admin" : "/staff"} />
            ) : (
              <ProductList token={token} onCartUpdate={setCart} />
            )
          }
        />

        <Route
          path="/login"
          element={
            isLoggedIn ? (
              <Navigate to={isStaff ? (isAdmin ? "/admin" : "/staff") : "/"} />
            ) : (
              <Login onLoginSuccess={handleLoginSuccess} />
            )
          }
        />

        <Route
          path="/register"
          element={isLoggedIn ? <Navigate to="/" /> : <Register />}
        />

        <Route path="/activate-staff" element={<ActivateStaff />} />

        <Route
          path="/cart"
          element={
            isLoggedIn && !isStaff ? (
              <Cart token={token} onCartUpdate={setCart} />
            ) : (
              <Navigate to="/login" />
            )
          }
        />

        <Route
          path="/orders"
          element={
            isLoggedIn && !isStaff ? (
              <Orders token={token} />
            ) : (
              <Navigate to="/login" />
            )
          }
        />

        <Route
          path="/admin"
          element={
            isLoggedIn && isAdmin ? (
              <AdminDashboard token={token} />
            ) : (
              <Navigate to={isStaff ? "/staff" : "/"} />
            )
          }
        />

        <Route
          path="/staff"
          element={
            isLoggedIn && isStaff && !isAdmin ? (
              <StaffDashboard token={token} isAdmin={isAdmin} />
            ) : (
              <Navigate to={isAdmin ? "/admin" : "/"} />
            )
          }
        />
      </Routes>
      {isLoggedIn && !isStaff && <SupportChat token={token} />}
    </BrowserRouter>
  );
}



export default App;

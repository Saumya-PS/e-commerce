import React from "react";
import { Link, useNavigate } from "react-router-dom";

// The top navigation bar.
// Customers see the shop links. Staff (admin / agent) see ONLY their dashboard,
// because they do not shop with a staff account.
function Navbar({ isLoggedIn, isAdmin, isStaff, cartCount, onLogout }) {
  const navigate = useNavigate();

  const handleLogout = () => {
    onLogout();
    navigate("/login");
  };



  // Staff navbar: dashboard link + logout only
  if (isLoggedIn && isStaff) {
    return (
      <div className="navbar">
        <Link to={isAdmin ? "/admin" : "/staff"} className="brand">
          E-Store {isAdmin ? "Admin" : "Support"}
        </Link>
        <div className="nav-links">
          <Link to={isAdmin ? "/admin" : "/staff"}>
            {isAdmin ? "Admin Dashboard" : "Support Dashboard"}
          </Link>
          <button onClick={handleLogout}>Logout</button>
        </div>
      </div>
    );
  }

  return (
    <div className="navbar">
      <Link to="/" className="brand">
        E-Store
      </Link>

      <div className="nav-links">
        <Link to="/">Products</Link>

        {isLoggedIn && (
          <Link to="/cart">
            Cart
            {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
          </Link>
        )}

        {isLoggedIn && <Link to="/orders">My Orders</Link>}

        {!isLoggedIn && <Link to="/login">Login</Link>}
        {!isLoggedIn && <Link to="/register">Register</Link>}

        {isLoggedIn && <button onClick={handleLogout}>Logout</button>}
      </div>
    </div>
  );
}



export default Navbar;

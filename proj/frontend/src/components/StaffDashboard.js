import React, { useState } from "react";
import SupportTickets from "./SupportTickets";
import RefundVerification from "./RefundVerification";
import RefundQueue from "./RefundQueue";
import StaffManagement from "./StaffManagement";

// Agents see: chats, refund AI assist, refund requests (approve / reject / mark refunded). No shop pages.
export default function StaffDashboard({ token, isAdmin }) {
  const [tab, setTab] = useState("chats");
  const tabButton = (key, label) => {
    return (
      <button
        className={tab === key ? "active" : ""}
        onClick={() => {
          return setTab(key);
        }}
      >
        {label}
      </button>
    );
  };



  return (
    <div className="container">
      <h2>Support Dashboard</h2>
      <div className="tabs">
        {tabButton("chats", "Chats & Tickets")}
        {tabButton("verify", "Refund AI Assist")}
        {tabButton("refunds", "Refund Requests")}
        {isAdmin && tabButton("staff", "Staff Management")}
      </div>
      {tab === "chats" && <SupportTickets token={token} />}
      {tab === "verify" && <RefundVerification token={token} />}
      {tab === "refunds" && <RefundQueue token={token} />}
      {tab === "staff" && isAdmin && <StaffManagement token={token} />}
    </div>
  );
}

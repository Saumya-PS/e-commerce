// ==========================================
// Sends emails (used for OTP codes)
// ==========================================
// If SMTP_* variables are set in .env -> a real email is sent.
// If not (local development) -> the message is printed in the backend terminal.
const nodemailer = require("nodemailer");

let transporter = null;
if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        }
      : undefined,
  });
}

async function sendEmail(to, subject, text) {
  if (transporter) {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || "no-reply@estore.local",
      to,
      subject,
      text,
    });
    return;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Email is not configured (SMTP_HOST missing).");
  }
  console.log(`\n[DEV EMAIL] to: ${to}\nsubject: ${subject}\n${text}\n`);
}



module.exports = { sendEmail };

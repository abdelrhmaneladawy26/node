const express = require("express");
const bodyParser = require("body-parser");
const fetch = require("node-fetch");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(express.static("public")); // لتقديم صفحة HTML

// Configure CORS - allow your Shopify domain(s) or set ALLOWED_ORIGINS env var (comma-separated)
const allowed = (process.env.ALLOWED_ORIGINS &&
  process.env.ALLOWED_ORIGINS.split(",")) || [
  "https://wheelsbikes.com",
  "https://www.wheelsbikes.com",
];
app.use(cors({ origin: allowed }));

// In-memory OTP store: Map<phone, { otp, expiresAt }>
const otps = new Map();
const OTP_TTL = (parseInt(process.env.OTP_TTL_SECONDS, 10) || 300) * 1000; // default 5 minutes

// توليد OTP عشوائي 6 أرقام
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000);
}

app.post("/send-otp", async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: "من فضلك أدخل رقم الهاتف" });

  const otp = String(generateOTP());

  // Read SMS credentials from environment variables
  const SMS_USER = process.env.SMS_USER || "Wheels";
  const SMS_PASS = process.env.SMS_PASS || "";
  const SMS_SID = process.env.SMS_SID || "WheelsBikes";

  // Use the working provider endpoint (uses sid parameter)
  const url = `http://46.151.210.31:8080/websmpp/websms?user=${encodeURIComponent(
    SMS_USER
  )}&pass=${encodeURIComponent(SMS_PASS)}&sid=${encodeURIComponent(
    SMS_SID
  )}&mno=${encodeURIComponent(phone)}&text=${encodeURIComponent(
    "OTP Code: " + otp
  )}`;

  try {
    const response = await fetch(url);
    const data = await response.text();
    console.log("Bevatel response (truncated):", String(data).slice(0, 200));

    // store OTP server-side and set expiry
    const expiresAt = Date.now() + OTP_TTL;
    otps.set(phone, { otp, expiresAt });
    setTimeout(() => {
      const entry = otps.get(phone);
      if (entry && entry.expiresAt <= Date.now()) otps.delete(phone);
    }, OTP_TTL + 1000);

    // DO NOT return OTP to client in production
    res.json({ success: true });
  } catch (error) {
    console.error(
      "Fetch error:",
      error && error.message ? error.message : error
    );
    res.status(500).json({ success: false, error: "Failed to send SMS" });
  }
});

// Verify OTP endpoint
app.post("/verify-otp", (req, res) => {
  const { phone, otp } = req.body;
  if (!phone || !otp)
    return res
      .status(400)
      .json({ verified: false, error: "Missing phone or otp" });

  const entry = otps.get(phone);
  if (!entry)
    return res
      .status(400)
      .json({ verified: false, error: "No OTP found or expired" });

  if (entry.expiresAt <= Date.now()) {
    otps.delete(phone);
    return res.status(400).json({ verified: false, error: "OTP expired" });
  }

  if (String(entry.otp) === String(otp)) {
    otps.delete(phone);
    return res.json({ verified: true });
  }

  return res.status(400).json({ verified: false, error: "Invalid OTP" });
});

// Start the server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

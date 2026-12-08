import nodemailer from "nodemailer";

function configurationError(message) {
  const error = new Error(message);
  error.statusCode = 503;
  return error;
}

function readMailConfiguration() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.MAIL_FROM?.trim();

  if (!host || !from) {
    throw configurationError("Email is not configured. Set SMTP_HOST and MAIL_FROM in the backend environment.");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw configurationError("SMTP_PORT must be a valid TCP port.");
  }
  if (secureValue && !["true", "false"].includes(secureValue)) {
    throw configurationError("SMTP_SECURE must be true or false.");
  }
  if (Boolean(user) !== Boolean(password)) {
    throw configurationError("Set both SMTP_USER and SMTP_PASSWORD, or leave both empty.");
  }

  return {
    host,
    port,
    secure: secureValue ? secureValue === "true" : port === 465,
    from,
    ...(user ? { auth: { user, pass: password } } : {}),
  };
}

export async function sendInquiryReplyEmail({ to, subject, text }) {
  const { from, ...transportOptions } = readMailConfiguration();
  const transporter = nodemailer.createTransport(transportOptions);
  return transporter.sendMail({ from, to, subject, text });
}

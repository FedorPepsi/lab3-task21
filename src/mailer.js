exports.send = (to, subject, text) => {
  console.log(`[MAIL] To: ${to}\n[MAIL] Subject: ${subject}\n[MAIL] ${text}`);
};
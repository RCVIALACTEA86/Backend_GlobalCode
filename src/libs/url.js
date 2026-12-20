// URL base del frontend (primer origen de FRONTEND_URL).
// En local: http://localhost:5140
export const frontendBaseUrl = () =>
  (process.env.FRONTEND_URL || "http://localhost:5140").split(",")[0].trim();

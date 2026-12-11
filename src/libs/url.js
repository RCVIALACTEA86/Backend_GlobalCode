// URL base del frontend (primer origen de FRONTEND_URL).
// En local: http://localhost:5120
export const frontendBaseUrl = () =>
  (process.env.FRONTEND_URL || "http://localhost:5120").split(",")[0].trim();

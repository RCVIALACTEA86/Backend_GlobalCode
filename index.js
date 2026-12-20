import "dotenv/config";
import app from "./src/app.js";

const PORT = process.env.PORT || 5141;

app.listen(PORT, () => {
  console.log("Servidor en puerto :::>>", PORT);
});

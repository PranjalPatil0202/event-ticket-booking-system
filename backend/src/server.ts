import "dotenv/config";
import app from "./app.js";
import { validateServerEnvironment } from "./config/environment.js";

const { port } = validateServerEnvironment();

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
import express from "express";
import { readHttpConfig } from "./config/http.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { bookingRouter } from "./routes/booking.routes.js";
import { eventRouter } from "./routes/event.routes.js";

const app = express();
const httpConfig = readHttpConfig();
app.set("trust proxy", httpConfig.trustedProxies);

app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

app.use("/api/auth", createAuthRouter(httpConfig));
app.use("/api/events", eventRouter);
app.use("/api/bookings", bookingRouter);

export default app;
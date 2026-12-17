import express from "express";
import cors from "cors";
import authRoutes from "./routes/authRutes.js";
import roomRoutes from "./routes/roomRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import informationRoutes from "./routes/informationRoutes.js";
import checkInRoutes from "./routes/checkInRoutes.js";
import checkOutRoutes from "./routes/checkOutRoutes.js";

const app = express();

app.use(
	cors({
		origin: [
			"http://localhost:5173",
			"https://zafotel-app-client.vercel.app",
			"https://therinahaven.vercel.app",
		],
		methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
		credentials: true,
	}),
);
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/informations", informationRoutes);
app.use("/api/check-in", checkInRoutes);
app.use("/api/check-out", checkOutRoutes);

app.get("/", (req, res) => {
	res.send("API is running");
});

app.get("/api/health", (req, res) => {
	res.status(200).json({
		success: true,
		message: "Backend is running",
	});
});

export default app;

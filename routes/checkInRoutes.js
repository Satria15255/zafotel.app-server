import express from "express";
import { checkInBooking } from "../controller/checkInController.js";
import { protect, admin } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, admin, checkInBooking);

export default router;

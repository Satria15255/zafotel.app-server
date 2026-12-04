import express from "express";
import { checkOutBooking } from "../controller/checkOutController.js";
import { protect, admin } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, admin, checkOutBooking);

export default router;

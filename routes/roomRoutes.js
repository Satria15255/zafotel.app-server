import express from "express";
import {
	createRoom,
	getAllRooms,
	getRoomById,
	updateRoom,
	deleteRoom,
	checkRoomAvailability,
} from "../controller/roomController.js";
import { generateRoomUnits } from "../controller/generateRoomUnits.js";
import { protect, admin } from "../middleware/authMiddleware.js";
import upload from "../middleware/upload.js";

const router = express.Router();

router.post("/", protect, admin, upload.array("image", 4), createRoom);
router.post("/:roomId/generate-units", protect, admin, generateRoomUnits);
router.get("/", getAllRooms);
router.get("/:id", getRoomById);
router.get("/:roomId/available", checkRoomAvailability);
router.put("/:id", protect, admin, upload.array("image", 4), updateRoom);
router.delete("/:id", protect, admin, deleteRoom);

export default router;

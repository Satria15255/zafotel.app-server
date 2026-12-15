import mongoose from "mongoose";

const roomUnitSchema = new mongoose.Schema(
	{
		room: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "Room",
			required: true,
		},

		unitNumber: {
			type: String,
			required: true,
			trim: true,
		},

		operationalStatus: {
			type: String,
			enum: ["Ready", "Cleaning", "Maintenance", "Out of Service"],
			default: "Ready",
		},
		allocationVersion: {
			type: Number,
			default: 0,
		},

		notes: {
			type: String,
			default: "",
			trim: true,
		},

		isActive: {
			type: Boolean,
			default: true,
		},
	},
	{ timestamps: true },
);

roomUnitSchema.index({ room: 1, unitNumber: 1 }, { unique: true });

const RoomUnit = mongoose.model("RoomUnit", roomUnitSchema);

export default RoomUnit;

import Room from "../../models/roomModels.js";
import RoomUnit from "../../models/roomUnitsModels.js";
import Booking from "../../models/bookingModels.js";

export const getAvailabilityRoom = async ({
	roomId,
	checkInDate,
	checkOutDate,
}) => {
	const room = await Room.findById(roomId);

	if (!room || !room.isActive) {
		throw new Error("Room not available");
	}

	const checkIn = new Date(checkInDate);
	const checkOut = new Date(checkOutDate);

	if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime())) {
		throw new Error("Invalid booking date");
	}

	if (checkOut <= checkIn) {
		throw new Error("Invalid check-out date");
	}

	const now = new Date();

	// 1. Cari booking yang masih menahan unit
	const overlappingBookings = await Booking.find({
		room: roomId,

		$or: [
			{
				bookingStatus: {
					$in: ["Confirmed", "Checked In"],
				},
			},
			{
				bookingStatus: "Pending",
				expiresAt: { $gt: now },
			},
		],

		checkInDate: { $lt: checkOut },
		checkOutDate: { $gt: checkIn },
	}).select("assignedUnits unitsBooked");

	// 2. Ambil ID unit yang sudah dialokasikan
	const assignedUnitIds = overlappingBookings.flatMap(
		(booking) => booking.assignedUnits || [],
	);

	// 3. Hitung booking lama yang belum memiliki assignedUnits
	const legacyBookedUnits = overlappingBookings
		.filter((booking) => !booking.assignedUnits?.length)
		.reduce((total, booking) => total + booking.unitsBooked, 0);

	// 4. Cari seluruh unit yang siap digunakan
	const roomUnits = await RoomUnit.find({
		room: roomId,
		isActive: true,
		operationalStatus: "Ready",
	}).sort({ unitNumber: 1 });

	// 5. Singkirkan unit yang sudah dialokasikan
	const unassignedUnits = roomUnits.filter(
		(unit) =>
			!assignedUnitIds.some(
				(assignedId) => assignedId.toString() === unit._id.toString(),
			),
	);

	// 6. Sisihkan kapasitas untuk booking lama
	// yang belum memiliki assignedUnits
	const availableRoomUnits = unassignedUnits.slice(
		Math.min(legacyBookedUnits, unassignedUnits.length),
	);

	return {
		totalUnits: room.totalUnits,
		operationalReadyUnits: roomUnits.length,
		bookedUnits: roomUnits.length - availableRoomUnits.length,
		availableUnits: availableRoomUnits.length,
		availableRoomUnits,
	};
};

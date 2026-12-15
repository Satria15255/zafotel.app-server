import Booking from "../../models/bookingModels.js";
import RoomUnit from "../../models/roomUnitsModels.js";

export const allocateRoomUnits = async ({
	roomId,
	checkInDate,
	checkOutDate,
	unitsBooked,
	session,
}) => {
	const now = new Date();

	// cari unit dengan booking  tanggal itu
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

		checkInDate: { $lt: checkOutDate },
		checkOutDate: { $gt: checkInDate },
	})
		.select("assignedUnits unitsBooked")
		.session(session);

	// gather units
	const assignedUnitIds = overlappingBookings.flatMap(
		(booking) => booking.assignedUnits || [],
	);

	// Menyisihkan kapasitas units untuk older booking
	const legacyBookedUnits = overlappingBookings.reduce((total, booking) => {
		const assignedCount = booking.assignedUnits?.length || 0;
		const unassignedCount = Math.max(
			booking.unitsBooked - assignedCount,
			0,
		);

		return total + unassignedCount;
	}, 0);

	// Search the ready unit
	const roomUnit = await RoomUnit.find({
		room: roomId,
		isActive: true,
		operationalStatus: "Ready",
		_id: { $nin: assignedUnitIds },
	})
		.sort({ unitNumber: 1 })
		.session(session);

	// Sisihkan unit untuk older booking
	const availableCandidates = roomUnit.slice(legacyBookedUnits);

	if (availableCandidates.length < unitsBooked) {
		const error = new Error(
			"Not enough available room units for selected date",
		);

		error.statusCode = 400;
		throw error;
	}

	// pilih unit sesuai jumlah book
	const selectedUnits = availableCandidates.slice(0, unitsBooked);

	// Write-lock setiap unit di dalam transaksi.
	// Transaksi lain yang memilih unit sama akan mengalami write conflict.
	const allocationUnits = [];

	for (const unit of selectedUnits) {
		const lockedUnit = await RoomUnit.findOneAndUpdate(
			{
				_id: unit._id,
				room: roomId,
				isActive: true,
				operationalStatus: "Ready",
			},
			{
				$inc: { allocationVersion: 1 },
			},
			{
				new: true,
				session,
			},
		);

		if (!lockedUnit) {
			const error = new Error(
				"Room allocation conflict.  Please retry booking",
			);
			error.statusCode = 409;
			throw error;
		}

		allocationUnits.push(lockedUnit);
	}

	return allocationUnits;
};

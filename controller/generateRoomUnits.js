import Room from "../models/roomModels.js";
import RoomUnit from "../models/roomUnitsModels.js";

export const generateRoomUnits = async (req, res) => {
  try {
    const { roomId } = req.params;

    // 1. Cari tipe kamar
    const room = await Room.findById(roomId);

    if (!room) {
      return res.status(404).json({
        message: "Room type not found",
      });
    }

    if (!room.isActive) {
      return res.status(400).json({
        message: "This room type is inactive",
      });
    }

    // 2. Validasi total unit
    if (!Number.isInteger(room.totalUnits) || room.totalUnits < 1) {
      return res.status(400).json({
        message: "Invalid total units configuration",
      });
    }

    // 3. Ambil unit yang sudah ada
    const existingUnits = await RoomUnit.find({
      room: room._id,
    }).select("unitNumber");

    const existingUnitNumbers = new Set(
      existingUnits.map((unit) => unit.unitNumber),
    );

    const remainingUnits = room.totalUnits - existingUnits.length;

    if (remainingUnits <= 0) {
      return res.status(200).json({
        message: "All room units have already been generated",
        totalUnits: existingUnits.length,
        createdUnits: 0,
      });
    }

    // 4. Buat prefix dari nama tipe kamar
    const prefix =
      room.name
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 3)
        .toUpperCase() || "RM";

    // 5. Siapkan unit yang belum tersedia
    const operations = [];
    let sequence = 1;

    while (operations.length < remainingUnits) {
      const unitNumber = `${prefix}-${String(sequence).padStart(2, "0")}`;

      if (!existingUnitNumbers.has(unitNumber)) {
        operations.push({
          updateOne: {
            filter: {
              room: room._id,
              unitNumber,
            },
            update: {
              $setOnInsert: {
                room: room._id,
                unitNumber,
                operationalStatus: "Ready",
                isActive: true,
              },
            },
            upsert: true,
          },
        });
      }

      sequence++;
    }

    // 6. Simpan unit ke database
    const result = await RoomUnit.bulkWrite(operations, {
      ordered: true,
    });

    const totalUnitsNow = await RoomUnit.countDocuments({
      room: room._id,
    });

    return res.status(201).json({
      message: "Room units generated successfully",
      roomName: room.name,
      totalUnits: totalUnitsNow,
      createdUnits: result.upsertedCount,
    });
  } catch (error) {
    console.error("[GENERATE ROOM UNITS ERROR]", error);

    return res.status(500).json({
      message: "Failed to generate room units",
      error: error.message,
    });
  }
};

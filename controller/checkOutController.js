import mongoose from "mongoose";
import Booking from "../models/bookingModels.js";
import RoomUnit from "../models/roomUnitsModels.js";

const TIME_ZONE = "Asia/Jakarta";

const getJakartaDateString = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
};

export const checkOutBooking = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { bookingCode } = req.body;

    // 1. Validate input
    if (!bookingCode) {
      return res.status(400).json({
        message: "Booking code is required",
      });
    }

    let completedBooking;

    // 2. Transaction
    await session.withTransaction(async () => {
      const booking = await Booking.findOne({ bookingCode }).session(session);

      if (!booking) {
        const error = new Error("Booking not found");
        error.statusCode = 404;
        throw error;
      }

      // 3. Validate booking status
      if (booking.bookingStatus !== "Checked In") {
        const error = new Error("Booking is not eligible for check-out");
        error.statusCode = 400;
        throw error;
      }

      // 4. Get checkout time in Jakarta timezone
      const now = new Date();

      const checkoutDate = getJakartaDateString(booking.checkOutDate);

      const startCheckoutTime = new Date(`${checkoutDate}T07:00:00+07:00`);

      const deadlineCheckoutTime = new Date(`${checkoutDate}T12:00:00+07:00`);

      // 5. Validate checkout window
      if (now < startCheckoutTime) {
        const error = new Error("Check-out starts at 07:00 WIB");
        error.statusCode = 400;
        throw error;
      }

      if (now > deadlineCheckoutTime) {
        const error = new Error("Check-out deadline has passed (12:00 WIB)");
        error.statusCode = 400;
        error.requiresStaffReview = true;
        throw error;
      }

      // 6. Update booking status
      const updatedBooking = await Booking.findOneAndUpdate(
        {
          _id: booking._id,
          bookingStatus: "Checked In",
        },
        {
          $set: {
            bookingStatus: "Completed",
            checkedOutAt: now,
            actualCheckOutTime: now,
          },
        },
        {
          new: true,
          session,
        },
      );

      if (!updatedBooking) {
        const error = new Error("Booking status has changed. Please refresh.");
        error.statusCode = 409;
        throw error;
      }

      // 7. Change assigned RoomUnits to Cleaning
      const assignedUnits = booking.assignedUnits || [];

      if (assignedUnits.length > 0) {
        const cleaningResult = await RoomUnit.updateMany(
          {
            _id: { $in: assignedUnits },
          },
          {
            $set: {
              operationalStatus: "Cleaning",
            },
          },
          { session },
        );

        // Ensure every assigned unit was updated
        if (cleaningResult.matchedCount !== assignedUnits.length) {
          const error = new Error("Failed to update all assigned room units");
          error.statusCode = 500;
          throw error;
        }
      }

      completedBooking = updatedBooking;
    });

    return res.status(200).json({
      message: "Check-out successful. Room units are now in cleaning.",
      booking: completedBooking,
    });
  } catch (error) {
    console.error("[CHECK-OUT ERROR]", error);

    return res.status(error.statusCode || 500).json({
      message: error.message || "Check-out failed",
      ...(error.requiresStaffReview && {
        requiresStaffReview: true,
      }),
    });
  } finally {
    await session.endSession();
  }
};

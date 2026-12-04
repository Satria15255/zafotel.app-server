import Booking from "../models/bookingModels.js";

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

export const checkInBooking = async (req, res) => {
  try {
    const { bookingCode } = req.body;

    if (!bookingCode) {
      return res.status(400).json({
        message: "Booking code is required",
      });
    }

    // 1. Find booking
    const booking = await Booking.findOne({ bookingCode });

    if (!booking) {
      return res.status(404).json({
        message: "Booking not found",
      });
    }

    // 2. Validate booking status
    if (booking.bookingStatus !== "Confirmed") {
      return res.status(400).json({
        message: "Booking is not eligible for check-in",
      });
    }

    // 3. Validate check-in date
    const now = new Date();

    const bookingDate = getJakartaDateString(booking.checkInDate);

    const startCheckInTime = new Date(`${bookingDate}T14:00:00+07:00`);

    const endCheckInTime = new Date(`${bookingDate}T23:59:59.999+07:00`);

    if (now < startCheckInTime) {
      return res.status(400).json({
        message: "Check-in starts at 14:00 WIB",
      });
    }

    if (now > endCheckInTime) {
      return res.status(400).json({
        message: "Check-in time has expired",
      });
    }

    // 4. Atomic status transition
    const checkedInBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        bookingStatus: "Confirmed",
      },
      {
        $set: {
          bookingStatus: "Checked In",
          checkedInAt: now,
          actualCheckInTime: now,
        },
      },
      {
        new: true,
      },
    );

    if (!checkedInBooking) {
      return res.status(409).json({
        message: "Booking status has changed. Please refresh.",
      });
    }

    return res.status(200).json({
      message: "Check-in successful",
      booking: checkedInBooking,
    });
  } catch (error) {
    console.error("[CHECK-IN ERROR]", error);

    return res.status(500).json({
      message: "Check-in failed",
      error: error.message,
    });
  }
};

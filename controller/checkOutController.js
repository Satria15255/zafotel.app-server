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

export const checkOutBooking = async (req, res) => {
  try {
    const { bookingCode } = req.body;

    // 1. Validate input
    if (!bookingCode) {
      return res.status(400).json({
        message: "Booking code is required",
      });
    }

    // 2. Find booking
    const booking = await Booking.findOne({ bookingCode });

    if (!booking) {
      return res.status(404).json({
        message: "Booking not found",
      });
    }

    // 3. Validate booking status
    if (booking.bookingStatus !== "Checked In") {
      return res.status(400).json({
        message: "Booking is not eligible for check-out",
      });
    }

    // 4. Get checkout time in Jakarta timezone
    const now = new Date();

    const checkoutDate = getJakartaDateString(booking.checkOutDate);

    const startCheckoutTime = new Date(`${checkoutDate}T07:00:00+07:00`);

    const deadlineCheckoutTime = new Date(`${checkoutDate}T12:00:00+07:00`);

    // 5. Validate checkout window
    if (now < startCheckoutTime) {
      return res.status(400).json({
        message: "Check-out starts at 07:00 WIB",
      });
    }

    if (now > deadlineCheckoutTime) {
      return res.status(400).json({
        message: "Check-out deadline has passed (12:00 WIB)",
        requiresStaffReview: true,
      });
    }

    // 6. Atomic status transition
    const completedBooking = await Booking.findOneAndUpdate(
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
      },
    );

    if (!completedBooking) {
      return res.status(409).json({
        message: "Booking status has changed. Please refresh.",
      });
    }

    return res.status(200).json({
      message: "Check-out successful",
      booking: completedBooking,
    });
  } catch (error) {
    console.error("[CHECK-OUT ERROR]", error);

    return res.status(500).json({
      message: "Check-out failed",
      error: error.message,
    });
  }
};

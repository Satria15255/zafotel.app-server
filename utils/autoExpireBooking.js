import Booking from "../models/bookingModels.js";
import Payment from "../models/paymentModels.js";

const TIME_ZONE = "Asia/Jakarta";
const JOB_INTERVAL = 5 * 60 * 1000;

// Mengambil tanggal kalender berdasarkan timezone Jakarta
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

// Mendapatkan akhir tanggal check-in dalam timezone Jakarta
const getJakartaEndOfDay = (date) => {
  const dateString = getJakartaDateString(date);

  return new Date(`${dateString}T23:59:59.999+07:00`);
};

export const startAutoExpireJob = () => {
  let isRunning = false;

  const runJob = async () => {
    if (isRunning) return;

    isRunning = true;

    try {
      const now = new Date();

      // =========================
      // 1. EXPIRE TRANSFER BOOKING
      // =========================

      const expiredBookings = await Booking.find({
        paymentMethod: "Bank Transfer",
        paymentStatus: "Unpaid",
        bookingStatus: "Pending",
        expiresAt: { $lte: now },
      }).select("_id");

      let expiredCount = 0;

      for (const booking of expiredBookings) {
        // Conditional update untuk mencegah status tertimpa
        const expiredBooking = await Booking.findOneAndUpdate(
          {
            _id: booking._id,
            bookingStatus: "Pending",
            paymentStatus: "Unpaid",
            expiresAt: { $lte: now },
          },
          {
            $set: {
              bookingStatus: "Expired",
              paymentStatus: "Expired",
            },
          },
          { new: true },
        );

        // Update payment hanya jika booking berhasil di-expire
        if (expiredBooking) {
          await Payment.findOneAndUpdate(
            {
              booking: booking._id,
              paymentStatus: "Unpaid",
            },
            {
              $set: { paymentStatus: "Expired" },
            },
          );

          expiredCount++;
        }
      }

      if (expiredCount > 0) {
        console.log(`[AUTO-EXPIRE] ${expiredCount} booking(s) expired`);
      }

      // =========================
      // 2. AUTO NO SHOW
      // =========================

      const confirmedBookings = await Booking.find({
        bookingStatus: "Confirmed",
        checkInDate: { $lte: now },
      }).select("_id checkInDate");

      let noShowCount = 0;

      for (const booking of confirmedBookings) {
        const checkInEnd = getJakartaEndOfDay(booking.checkInDate);

        // Belum melewati akhir tanggal check-in
        if (now <= checkInEnd) continue;

        const noShowBooking = await Booking.findOneAndUpdate(
          {
            _id: booking._id,
            bookingStatus: "Confirmed",
          },
          {
            $set: { bookingStatus: "No Show" },
          },
          { new: true },
        );

        if (noShowBooking) {
          noShowCount++;
        }
      }

      if (noShowCount > 0) {
        console.log(
          `[AUTO-NO-SHOW] ${noShowCount} booking(s) marked as No Show`,
        );
      }
    } catch (error) {
      console.error("[AUTO JOB ERROR]", error.message);
    } finally {
      isRunning = false;
    }
  };

  // Jalankan pertama kali setelah server memulai job
  runJob();

  // Selanjutnya setiap 5 menit
  setInterval(runJob, JOB_INTERVAL);
};

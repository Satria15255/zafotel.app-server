import mongoose from "mongoose";
import Booking from "../models/bookingModels.js";
import Room from "../models/roomModels.js";
import Payment from "../models/paymentModels.js";
import { generateBookingCode } from "../utils/generateBookingCode.js";
import { getAvailabilityRoom } from "../services/bookings/availabilityService.js";
import { allocateRoomUnits } from "../services/bookings/roomAllocationService.js";

export const createBooking = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const {
      roomId,
      checkInDate,
      checkOutDate,
      unitsBooked,
      paymentMethod,
      userName,
      phoneNumber,
    } = req.body;

    // 1. Validasi input
    if (
      !roomId ||
      !checkInDate ||
      !checkOutDate ||
      !Number.isInteger(unitsBooked) ||
      unitsBooked < 1 ||
      !userName ||
      !phoneNumber
    ) {
      return res.status(400).json({
        message: "Invalid booking data",
      });
    }

    if (!["Bank Transfer", "Cash"].includes(paymentMethod)) {
      return res.status(400).json({
        message: "Invalid payment method",
      });
    }

    const checkIn = new Date(checkInDate);
    const checkOut = new Date(checkOutDate);

    if (
      Number.isNaN(checkIn.getTime()) ||
      Number.isNaN(checkOut.getTime()) ||
      checkOut <= checkIn
    ) {
      return res.status(400).json({
        message: "Invalid booking dates",
      });
    }

    const now = new Date();

    // 2. Booking window validation
    const startOfCheckInDay = new Date(checkIn);
    startOfCheckInDay.setHours(0, 1, 0, 0);

    const minBookingTime = new Date(
      startOfCheckInDay.getTime() - 12 * 60 * 60 * 1000,
    );

    const maxBookingTime = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (now > minBookingTime) {
      return res.status(400).json({
        message: "Booking too late (H-10 rules)",
      });
    }

    if (checkIn > maxBookingTime) {
      return res.status(400).json({
        message: "Booking exceeds H-30 limit",
      });
    }

    // 3. Mulai transaction
    let responseBooking;
    let responsePayment;

    await session.withTransaction(async () => {
      const room = await Room.findById(roomId).session(session);

      console.log("TRANSACTION ROOM:", room?._id);
      console.log("TRANSACTION ACTIVE:", room?.isActive);

      if (!room) {
        const error = new Error("Room not found");
        error.statusCode = 404;
        throw error;
      }

      if (room.isActive !== true) {
        const error = new Error("Room is inactive");
        error.statusCode = 400;
        throw error;
      }

      // 4. Allocate physical room units
      const allocatedUnits = await allocateRoomUnits({
        roomId: room._id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        unitsBooked,
        session,
      });

      // 5. Generate unique booking code
      let bookingCode;
      let isUnique = false;

      while (!isUnique) {
        bookingCode = generateBookingCode();

        const existing = await Booking.findOne({
          bookingCode,
        }).session(session);

        if (!existing) {
          isUnique = true;
        }
      }

      // 6. Calculate booking price
      const totalNights = Math.ceil(
        (checkOut - checkIn) / (1000 * 60 * 60 * 24),
      );

      const totalPrice = room.price * totalNights * unitsBooked;

      let bookingStatus = "Pending";
      let paymentStatus = "Unpaid";
      let expiresAt = null;

      if (paymentMethod === "Bank Transfer") {
        expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
      }

      if (paymentMethod === "Cash") {
        bookingStatus = "Confirmed";
      }

      // 7. Save booking with assigned units
      const newBooking = new Booking({
        user: req.user._id,
        room: room._id,
        bookingCode,
        userName,
        phoneNumber,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        totalNights,
        unitsBooked,
        assignedUnits: allocatedUnits.map((unit) => unit._id),
        totalPrice,
        bookingStatus,
        paymentMethod,
        paymentStatus,
        expiresAt,
      });

      await newBooking.save({ session });

      // 8. Create payment in the same transaction
      const newPayment = new Payment({
        booking: newBooking._id,
        user: req.user._id,
        paymentMethod,
        amount: totalPrice,
        paymentStatus: "Unpaid",
      });

      await newPayment.save({ session });

      responseBooking = newBooking;
      responsePayment = newPayment;
    });

    return res.status(201).json({
      message: "Booking created successfully",
      booking: responseBooking,
      payment: responsePayment,
    });
  } catch (error) {
    console.error("[CREATE BOOKING ERROR]", error);

    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to create booking",
    });
  } finally {
    await session.endSession();
  }
};

export const getAllBookings = async (req, res) => {
  try {
    const bookings = await Booking.find()
      .populate("user", "name email")
      .populate("room", "name price image");
    res.json(bookings);
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed get booking", error: error.message });
  }
};

export const getUserBookings = async (req, res) => {
  try {
    const userId = req.user._id;
    const bookings = await Booking.find({ user: userId }).populate(
      "room",
      "name price  image",
    );
    res.json(bookings);
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed get bookings", error: error.message });
  }
};

export const getBookingById = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate("room", "name price image")
      .populate("user", "name email");

    if (!booking) return res.status(404).json({ message: "Booking not found" });

    if (
      booking.user._id.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      return res.status(403).json({ message: "Access denied" });
    }

    const payment = await Payment.findOne({ booking: booking._id });

    return res
      .status(200)
      .json({ message: "fetch booking succes", booking, payment });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed get bookings", error: error.message });
  }
};

export const cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;

    const booking = await Booking.findById(id);

    if (!booking) {
      return res.status(404).json({ message: "Booking not found" });
    }

    if (booking.bookingStatus === "Cancelled") {
      return res.status(400).json({ message: "Booking already cancelled" });
    }

    if (booking.bookingStatus === "Checked In") {
      return res.status(400).json({ message: "Cannot cancel after check in" });
    }

    const now = new Date();
    const checkin = new Date(booking.checkInDate);

    const startOfCheckInDay = new Date(checkin);
    startOfCheckInDay.setHours(0, 1, 0, 0);

    const refundDeadline = new Date(
      startOfCheckInDay.getTime() - 10 * 60 * 60 * 1000,
    );

    let refundPercentage = 1; //default 100%

    if (now > refundDeadline) {
      refundPercentage = 0.3; //30%
    }

    const refundAmount = booking.totalPrice * refundPercentage;

    booking.bookingStatus = "Cancelled";
    booking.paymentStatus = "Refunded";
    booking.cancelledAt = now;
    booking.refundAmount = refundAmount;

    if (booking.bookingStatus === "Paid") {
      refundPercentage = 0;
    }

    await booking.save();

    res.json({
      message: "Booking cancelled succesfully",
      refundPercentage: refundPercentage * 100,
      refundAmount,
    });
  } catch (error) {
    res
      .status(404)
      .json({ message: "Failed to cancel booking", error: error.message });
  }
};

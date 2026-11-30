import mongoose from "mongoose";
import Booking from "../models/bookingModels.js";
import Payment from "../models/paymentModels.js";

export const getPaymentById = async (req, res) => {
	try {
		const { paymentId } = req.params;

		const payment = await Payment.findById(paymentId).populate({
			path: "booking",
			select: "bookingCode room checkInDate checkOutDate totalNights unitsBooked totalPrice bookingStatus paymentStatus paymentMethod expiresAt",
			populate: {
				path: "room",
				select: "name price image",
			},
		});

		if (!payment) {
			return res.status(404).json({ message: "Payment not found" });
		}

		// Optional security check
		if (payment.user.toString() !== req.user._id.toString()) {
			return res.status(403).json({
				message: "You are not authorized to acces this payment",
			});
		}

		return res
			.status(200)
			.json({ message: "Fetch payment success", payment });
	} catch (error) {
		return res
			.status(500)
			.json({ message: "Failed get payment ", error: error.message });
		console.error(error);
	}
};

export const simulatePayment = async (req, res) => {
	const session = await mongoose.startSession();

	try {
		const { paymentId } = req.params;
		const now = new Date();

		session.startTransaction();

		// 1. Find payment
		const payment = await Payment.findById(paymentId).session(session);

		if (!payment) {
			await session.abortTransaction();
			return res.status(404).json({
				message: "Payment not found",
			});
		}

		// 2. Authorization
		if (payment.user.toString() !== req.user._id.toString()) {
			await session.abortTransaction();
			return res.status(403).json({
				message: "You are not authorized for this payment",
			});
		}

		// 3. Check payment status
		if (payment.paymentStatus !== "Unpaid") {
			await session.abortTransaction();
			return res.status(400).json({
				message: `Payment is already ${payment.paymentStatus}`,
			});
		}

		// 4. Find related booking
		const booking = await Booking.findById(payment.booking).session(
			session,
		);

		if (!booking) {
			await session.abortTransaction();
			return res.status(404).json({
				message: "Booking not found",
			});
		}

		if (booking.bookingStatus !== "Pending") {
			await session.abortTransaction();
			return res.status(400).json({
				message: "Booking is not available for payment",
			});
		}

		// 5. Handle expired booking
		if (booking.expiresAt && now >= booking.expiresAt) {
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
				{
					new: true,
					session,
				},
			);

			if (!expiredBooking) {
				await session.abortTransaction();
				return res.status(409).json({
					message: "Booking status has changed. Please refresh.",
				});
			}

			const expiredPayment = await Payment.findOneAndUpdate(
				{
					_id: payment._id,
					paymentStatus: "Unpaid",
				},
				{
					$set: {
						paymentStatus: "Expired",
					},
				},
				{
					new: true,
					session,
				},
			);

			if (!expiredPayment) {
				throw new Error("Failed to update payment expiration");
			}

			await session.commitTransaction();

			return res.status(400).json({
				message: "Payment has expired",
			});
		}

		// 6. Confirm booking conditionally
		const confirmedBooking = await Booking.findOneAndUpdate(
			{
				_id: booking._id,
				bookingStatus: "Pending",
				paymentStatus: "Unpaid",
				...(booking.expiresAt ? { expiresAt: { $gt: now } } : {}),
			},
			{
				$set: {
					bookingStatus: "Confirmed",
					paymentStatus: "Paid",
				},
			},
			{
				new: true,
				session,
			},
		);

		if (!confirmedBooking) {
			await session.abortTransaction();
			return res.status(409).json({
				message: "Booking is no longer available for payment",
			});
		}

		// 7. Update payment
		const paidPayment = await Payment.findOneAndUpdate(
			{
				_id: payment._id,
				paymentStatus: "Unpaid",
			},
			{
				$set: {
					paymentStatus: "Paid",
					paidAt: now,
				},
			},
			{
				new: true,
				session,
			},
		);

		if (!paidPayment) {
			throw new Error("Failed to update payment status");
		}

		// 8. Commit transaction
		await session.commitTransaction();

		return res.status(200).json({
			message: "Payment successful",
			payment: paidPayment,
			booking: confirmedBooking,
		});
	} catch (error) {
		if (session.inTransaction()) {
			await session.abortTransaction();
		}

		console.error("[PAYMENT ERROR]", error);

		return res.status(500).json({
			message: "Payment failed",
			error: error.message,
		});
	} finally {
		await session.endSession();
	}
};

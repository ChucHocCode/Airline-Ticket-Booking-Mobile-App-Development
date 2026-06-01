const db = require('../config/db');

exports.getAllPayments = async (req, res, next) => {
  try {
    const [rows] = await db.promise().query(`
      SELECT
        id          AS paymentId,
        booking_code AS bookingCode,
        method,
        amount,
        status,
        created_at  AS timestamp
      FROM payments
      ORDER BY created_at DESC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// Tạo payment record sau khi QR xác nhận + cập nhật booking status
exports.createPaymentRecord = async (req, res, next) => {
  const { bookingCode, method = 'QR', amount } = req.body;
  if (!bookingCode || !amount) {
    return res.status(400).json({ success: false, message: 'bookingCode và amount là bắt buộc.' });
  }
  try {
    const [result] = await db.promise().query(
      "INSERT INTO payments (booking_code, method, amount, status) VALUES (?, ?, ?, 'paid')",
      [bookingCode, method, Number(amount)],
    );
    await db.promise().query(
      "UPDATE bookings SET status = 'PAID' WHERE booking_code = ?",
      [bookingCode],
    );
    res.status(201).json({
      success: true,
      data: {
        paymentId:   `PMT${String(result.insertId).padStart(3, '0')}`,
        bookingCode,
        method,
        amount:      Number(amount),
        status:      'paid',
        timestamp:   new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
};

// Giữ lại endpoint cũ — trả mock payment URL (dùng bởi flow khác nếu có)
exports.createPayment = (req, res) => {
  res.json({
    paymentUrl: 'https://sandbox.vnpayment.vn/payment-gateway?orderId=123456',
    message: 'Tạo giao dịch thanh toán thành công!',
  });
};

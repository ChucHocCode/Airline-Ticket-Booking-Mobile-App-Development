const db = require('../config/db');

exports.getAllRefunds = async (req, res, next) => {
  try {
    const [rows] = await db.promise().query(`
      SELECT
        id           AS refundId,
        booking_code AS bookingCode,
        'refund'     AS type,
        status,
        reason,
        created_at   AS timestamp
      FROM refunds_exchanges
      WHERE type = 'refund'
      ORDER BY created_at DESC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

exports.createRefund = async (req, res, next) => {
  const { bookingCode, reason = '' } = req.body;
  if (!bookingCode) {
    return res.status(400).json({ success: false, message: 'bookingCode là bắt buộc.' });
  }
  try {
    const [result] = await db.promise().query(
      "INSERT INTO refunds_exchanges (booking_code, type, status, reason) VALUES (?, 'refund', 'completed', ?)",
      [bookingCode, reason],
    );
    await db.promise().query(
      "UPDATE bookings SET status = 'REFUNDED' WHERE booking_code = ?",
      [bookingCode],
    );
    res.status(201).json({
      success: true,
      data: {
        refundId:    `RF${String(result.insertId).padStart(3, '0')}`,
        bookingCode,
        type:        'refund',
        status:      'completed',
        reason,
        timestamp:   new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
};

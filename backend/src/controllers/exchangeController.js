const db = require('../config/db');

exports.getAllExchanges = async (req, res, next) => {
  try {
    const [rows] = await db.promise().query(`
      SELECT
        id              AS exchangeId,
        booking_code    AS bookingCode,
        old_flight_id   AS oldFlightId,
        new_flight_id   AS newFlightId,
        status,
        created_at      AS timestamp
      FROM refunds_exchanges
      WHERE type = 'exchange'
      ORDER BY created_at DESC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

exports.createExchange = async (req, res, next) => {
  const { bookingCode, oldFlightId, newFlightId, reason = '' } = req.body;
  if (!bookingCode || !newFlightId) {
    return res.status(400).json({ success: false, message: 'bookingCode và newFlightId là bắt buộc.' });
  }
  try {
    const [result] = await db.promise().query(
      "INSERT INTO refunds_exchanges (booking_code, type, status, old_flight_id, new_flight_id, reason) VALUES (?, 'exchange', 'completed', ?, ?, ?)",
      [bookingCode, oldFlightId || null, newFlightId, reason],
    );
    await db.promise().query(
      "UPDATE bookings SET status = 'EXCHANGED', flight_id = ? WHERE booking_code = ?",
      [newFlightId, bookingCode],
    );
    res.status(201).json({
      success: true,
      data: {
        exchangeId:  `EX${String(result.insertId).padStart(3, '0')}`,
        bookingCode,
        oldFlightId: oldFlightId || null,
        newFlightId,
        status:      'completed',
        timestamp:   new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
};

const db = require('../config/db');

function createBookingCode() {
  return `MB${Date.now().toString().slice(-8)}`;
}

async function createBooking(req, res, next) {
  const {
    flightId,
    customerName,
    phone,
    email = '',
    passengers = 1,
    travelClass = 'Economy',
    note = '',
  } = req.body;

  if (!flightId || !customerName || !phone) {
    return res.status(400).json({
      success: false,
      message: 'flightId, customerName và phone là bắt buộc.',
    });
  }

  const passengerCount = Number(passengers);
  if (!Number.isFinite(passengerCount) || passengerCount < 1) {
    return res.status(400).json({
      success: false,
      message: 'Số khách phải lớn hơn hoặc bằng 1.',
    });
  }

  const conn = db.promise();

  try {
    const [flightRows] = await conn.query(
      'SELECT id, flight_code AS flightCode, price, seats_left AS seatsLeft, status FROM flights WHERE id = ?',
      [flightId]
    );
    const flight = flightRows[0];
    if (!flight) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chuyến bay.' });
    }
    if (flight.seatsLeft < passengerCount) {
      return res.status(400).json({ success: false, message: 'Không đủ ghế trống cho booking này.' });
    }

    const bookingCode = createBookingCode();
    const totalPrice = Number(flight.price) * passengerCount;

    const [insertResult] = await conn.query(
      `INSERT INTO bookings
        (booking_code, flight_id, customer_name, phone, email, passengers, travel_class, note, total_price, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')`,
      [
        bookingCode,
        flightId,
        customerName.trim(),
        phone.trim(),
        email.trim() || null,
        passengerCount,
        travelClass,
        note.trim() || null,
        totalPrice,
      ]
    );

    await conn.query(
      'UPDATE flights SET seats_left = seats_left - ? WHERE id = ?',
      [passengerCount, flightId]
    );

    res.status(201).json({
      success: true,
      data: {
        bookingId: insertResult.insertId,
        bookingCode,
        flightId: Number(flightId),
        passengers: passengerCount,
        travelClass,
        totalPrice,
        status: 'CONFIRMED',
      },
    });
  } catch (err) {
    next(err);
  }
}

async function lookupBookingsByPhone(req, res, next) {
  const { phone } = req.params;
  try {
    const [rows] = await db.promise().query(
      `SELECT
        b.id,
        b.booking_code AS bookingCode,
        b.customer_name AS customerName,
        b.phone,
        b.email,
        b.passengers,
        b.travel_class AS travelClass,
        b.note,
        b.total_price AS totalPrice,
        b.status,
        b.created_at AS createdAt,
        f.flight_code AS flightCode,
        f.airline,
        dep.city AS fromCity,
        arr.city AS toCity
      FROM bookings b
      JOIN flights f ON f.id = b.flight_id
      JOIN airports dep ON dep.id = f.from_airport_id
      JOIN airports arr ON arr.id = f.to_airport_id
      WHERE b.phone = ?
      ORDER BY b.created_at DESC`,
      [phone]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

module.exports = { createBooking, lookupBookingsByPhone };

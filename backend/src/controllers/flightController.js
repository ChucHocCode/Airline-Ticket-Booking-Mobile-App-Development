const db = require('../config/db');

async function listFlights(req, res, next) {
  const { from = '', to = '', date = '' } = req.query;
  const conditions = [];
  const params = [];

  if (from) {
    conditions.push('(dep.city LIKE ? OR dep.code LIKE ? OR dep.name LIKE ?)');
    params.push(`%${from}%`, `%${from}%`, `%${from}%`);
  }
  if (to) {
    conditions.push('(arr.city LIKE ? OR arr.code LIKE ? OR arr.name LIKE ?)');
    params.push(`%${to}%`, `%${to}%`, `%${to}%`);
  }
  if (date) {
    conditions.push('CAST(f.departure_time AS DATE) = ?');
    params.push(date);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const query = `
    SELECT
      f.id,
      f.id AS flightId,
      f.flight_code AS flightCode,
      f.airline,
      f.departure_time AS departureTime,
      f.arrival_time AS arrivalTime,
      f.price,
      f.seats_left AS seatsLeft,
      f.status,
      dep.code AS fromCode,
      dep.code AS \`from\`,
      dep.name AS fromAirport,
      dep.city AS fromCity,
      arr.code AS toCode,
      arr.code AS \`to\`,
      arr.name AS toAirport,
      arr.city AS toCity
    FROM flights f
    JOIN airports dep ON dep.id = f.from_airport_id
    JOIN airports arr ON arr.id = f.to_airport_id
    ${whereClause}
    ORDER BY f.departure_time ASC
    LIMIT 100
  `;

  try {
    const [rows] = await db.promise().query(query, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

module.exports = { listFlights };

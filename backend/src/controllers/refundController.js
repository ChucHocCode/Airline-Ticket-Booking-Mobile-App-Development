const db = require('../config/db');

exports.getAllRefunds = (req, res) => {
  db.query("SELECT * FROM refunds_exchanges WHERE type = 'refund'", (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json({ refunds: results });
  });
};

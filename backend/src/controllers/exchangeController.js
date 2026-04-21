const db = require('../config/db');

exports.getAllExchanges = (req, res) => {
  db.query("SELECT * FROM refunds_exchanges WHERE type = 'exchange'", (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json({ exchanges: results });
  });
};

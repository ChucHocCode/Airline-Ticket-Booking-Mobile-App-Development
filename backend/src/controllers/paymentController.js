const db = require('../config/db');


exports.getAllPayments = (req, res) => {
  db.query('SELECT * FROM payments', (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json({ payments: results });
  });
};

// API tạo giao dịch thanh toán
exports.createPayment = (req, res) => {
  // Nhận dữ liệu booking từ frontend
  const booking = req.body;
  // TODO: Lưu booking vào DB nếu cần
  // Trả về URL thanh toán giả lập
  res.json({
    paymentUrl: 'https://sandbox.vnpayment.vn/payment-gateway?orderId=123456',
    message: 'Tạo giao dịch thanh toán thành công!'
  });
};

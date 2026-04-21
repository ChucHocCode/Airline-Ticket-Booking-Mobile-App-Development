// API service cho backend: tách kết nối DB, truy vấn, và các hàm logic riêng biệt
// Giúp backend dễ bảo trì, mở rộng, test

const db = require('../config/db');

// Ví dụ: lấy danh sách chuyến bay
async function getFlights() {
  const [rows] = await db.query('SELECT * FROM flights');
  return rows;
}

// Ví dụ: tạo booking mới
async function createBooking(data) {
  // ...validate và insert vào DB
}

// ...Các hàm cho payment, refund, exchange

module.exports = {
  getFlights,
  createBooking,
  // ...
};

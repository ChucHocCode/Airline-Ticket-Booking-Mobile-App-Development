USE maybay;

DELETE FROM bookings;
DELETE FROM flights;
DELETE FROM airports;

-- AIRPORTS
INSERT INTO airports (code, name, city, country) VALUES
('SGN', 'TP HCM (SGN)', 'TP HCM', 'Viet Nam'),
('HAN', 'Hà Nội (HAN)', 'Hà Nội', 'Viet Nam'),
('DAD', 'Đà Nẵng (DAD)', 'Đà Nẵng', 'Viet Nam'),
('PQC', 'Phú Quốc (PQC)', 'Phú Quốc', 'Viet Nam'),
('CXR', 'Nha Trang (CXR)', 'Nha Trang', 'Viet Nam'),
('PVG', 'Thượng Hải (PVG)', 'Thượng Hải', 'China');

-- Lấy id các sân bay
SET @SGN = (SELECT id FROM airports WHERE code='SGN');
SET @DAD = (SELECT id FROM airports WHERE code='DAD');

-- FLIGHTS
INSERT INTO flights (
  flight_code, airline, from_airport_id, to_airport_id,
  departure_time, arrival_time, price, seats_left, status
)
VALUES
('VJ101','VietJet Air',@SGN,@DAD,'2026-04-21 06:10:00','2026-04-21 07:35:00',1290000,42,'SCHEDULED'),
('VN221','Vietnam Airlines',@SGN,@DAD,'2026-04-21 08:20:00','2026-04-21 09:45:00',1690000,36,'SCHEDULED'),
('QH331','Bamboo Airways',@SGN,@DAD,'2026-04-21 15:10:00','2026-04-21 16:35:00',1490000,28,'SCHEDULED');

-- BOOKING TEST
INSERT INTO bookings (
  booking_code, flight_id, customer_name, phone, email,
  passengers, travel_class, note, total_price, status
)
SELECT 
  'MB00010001',
  f.id,
  'Nguyen Van A',
  '0909123456',
  'nguyenvana@example.com',
  1,
  'Economy',
  'Booking demo',
  f.price,
  'CONFIRMED'
FROM flights f
WHERE f.flight_code = 'VJ101'
LIMIT 1;
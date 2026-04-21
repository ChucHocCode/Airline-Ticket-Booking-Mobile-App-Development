-- Tạo database

-- Tạo database nếu chưa có
CREATE DATABASE IF NOT EXISTS maybay CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE maybay;

-- Xóa bảng nếu đã tồn tại (theo thứ tự tránh lỗi khóa ngoại)
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS flights;
DROP TABLE IF EXISTS airports;

-- Bảng airports
CREATE TABLE airports (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(10) NOT NULL,
    name VARCHAR(100) NOT NULL,
    city VARCHAR(100) NOT NULL,
    country VARCHAR(100)
);

-- Bảng flights
CREATE TABLE flights (
    id INT AUTO_INCREMENT PRIMARY KEY,
    flight_code VARCHAR(20) NOT NULL,
    airline VARCHAR(50) NOT NULL,
    from_airport_id INT NOT NULL,
    to_airport_id INT NOT NULL,
    departure_time DATETIME NOT NULL,
    arrival_time DATETIME NOT NULL,
    price FLOAT NOT NULL,
    seats_left INT NOT NULL,
    status VARCHAR(20) NOT NULL,
    FOREIGN KEY (from_airport_id) REFERENCES airports(id),
    FOREIGN KEY (to_airport_id) REFERENCES airports(id)
);

-- Bảng bookings
CREATE TABLE bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_code VARCHAR(20) NOT NULL,
    flight_id INT NOT NULL,
    customer_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(100),
    passengers INT NOT NULL,
    travel_class VARCHAR(20) NOT NULL,
    note VARCHAR(255),
    total_price FLOAT NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (flight_id) REFERENCES flights(id)
);
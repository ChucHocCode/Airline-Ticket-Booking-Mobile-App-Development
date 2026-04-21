# MayBay Booking

Dự án đặt vé máy bay gồm 2 phần:

- `frontend`: React Native chạy trên Expo
- `backend`: Node.js + Express + MySQL

## Cấu trúc

- `frontend/`: giao diện tìm chuyến bay, chọn vé và đặt booking
- `backend/`: API lấy chuyến bay, tạo booking, tra cứu booking
- `db.sql`: tạo database và bảng
- `data.sql`: dữ liệu mẫu để demo

## Chạy backend

1. Import `db.sql` rồi `data.sql` vào MySQL.
2. Vào thư mục `backend`.
3. Cài dependency:
   ```bash
   npm install
   ```
4. Tạo file `.env` theo mẫu trong `backend/.env.example`.
5. Chạy API:
   ```bash
   npm run dev
   ```

## Chạy frontend trên Expo

1. Vào thư mục `frontend`.
2. Cài dependency:
   ```bash
   npm install
   ```
3. Chạy Expo web:
   ```bash
   npm run web
   ```

Nếu chạy trên điện thoại thật, đặt biến môi trường `EXPO_PUBLIC_API_URL` trỏ về IP máy đang chạy backend, ví dụ `http://192.168.1.10:3000`.

## API chính

- `GET /api/health`
- `GET /api/flights?from=&to=&date=`
- `POST /api/bookings`
- `GET /api/bookings/lookup/:phone`

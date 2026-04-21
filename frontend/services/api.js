// API service cho frontend (Expo web / mobile)
// Mặc định gọi backend; khi fetch fail sẽ fallback về dữ liệu mẫu JSON local.

import BookingsData from "../data/Bookings.json";
import FlightsData from "../data/Flights.json";
import PaymentsData from "../data/Payments.json";
import RefundsExchangesData from "../data/RefundsExchanges.json";

const API_BASE_URL = "http://localhost:3000/api";

async function fetchOr(path, pluck, fallback) {
  try {
    const res = await fetch(`${API_BASE_URL}/${path}`);
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    return data[pluck] || data || fallback;
  } catch {
    return fallback;
  }
}

export function fetchFlights() {
  return fetchOr("flights", "flights", FlightsData.flights || FlightsData);
}

export function fetchBookings() {
  return fetchOr("bookings", "bookings", BookingsData.bookings || []);
}

export function fetchPayments() {
  return fetchOr("payments", "payments", PaymentsData.payments || []);
}

export function fetchRefunds() {
  return fetchOr("refunds", "refunds", RefundsExchangesData.refunds || []);
}

export function fetchExchanges() {
  return fetchOr("exchanges", "exchanges", RefundsExchangesData.exchanges || []);
}

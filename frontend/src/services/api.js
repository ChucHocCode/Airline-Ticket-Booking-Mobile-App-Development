import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Khi chạy trên điện thoại thật qua Expo Go, lấy IP máy tính từ debuggerHost
const _host =
  Constants.expoGoConfig?.debuggerHost?.split(':')[0] ||
  Constants.manifest?.debuggerHost?.split(':')[0] ||
  null;

const fallbackBaseUrl =
  _host && _host !== 'localhost' && _host !== '127.0.0.1'
    ? `http://${_host}:3000`
    : Platform.select({
        android: 'http://10.0.2.2:3000',
        ios:     'http://localhost:3000',
        default: 'http://localhost:3000',
      });

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || fallbackBaseUrl;

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || 'Không thể kết nối backend.');
  }

  return payload?.data ?? payload;
}

// ── Flights ────────────────────────────────────────────────────────────────────
export async function fetchFlights(filters = {}) {
  const params = new URLSearchParams();
  if (filters.from) params.append('from', filters.from);
  if (filters.to)   params.append('to',   filters.to);
  if (filters.date) params.append('date', filters.date);
  const query = params.toString();
  return request(`/api/flights${query ? `?${query}` : ''}`);
}

// ── Bookings ───────────────────────────────────────────────────────────────────
export async function fetchBookings() {
  return request('/api/bookings');
}

export async function createBooking(payload) {
  return request('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateBookingStatus(bookingCode, status) {
  return request(`/api/bookings/${encodeURIComponent(bookingCode)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function cancelBookingApi(bookingCode) {
  return request(`/api/bookings/${encodeURIComponent(bookingCode)}/cancel`, {
    method: 'PATCH',
  });
}

export async function lookupBookingsByPhone(phone) {
  return request(`/api/bookings/lookup/${encodeURIComponent(phone)}`);
}

// ── Payments ───────────────────────────────────────────────────────────────────
export async function fetchPayments() {
  return request('/api/payments');
}

export async function createPaymentRecord(bookingCode, amount, method = 'QR') {
  return request('/api/payments/record', {
    method: 'POST',
    body: JSON.stringify({ bookingCode, amount, method }),
  });
}

// ── Refunds ────────────────────────────────────────────────────────────────────
export async function fetchRefunds() {
  return request('/api/refunds');
}

export async function createRefundApi(bookingCode, reason = '') {
  return request('/api/refunds', {
    method: 'POST',
    body: JSON.stringify({ bookingCode, reason }),
  });
}

// ── Exchanges ──────────────────────────────────────────────────────────────────
export async function fetchExchanges() {
  return request('/api/exchanges');
}

export async function createExchangeApi(bookingCode, oldFlightId, newFlightId, reason = '') {
  return request('/api/exchanges', {
    method: 'POST',
    body: JSON.stringify({ bookingCode, oldFlightId, newFlightId, reason }),
  });
}

import { Platform } from "react-native";

const fallbackBaseUrl = Platform.select({
  android: "http://10.0.2.2:3000",
  ios: "http://localhost:3000",
  default: "http://localhost:3000",
});

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || fallbackBaseUrl;

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || "Không thể kết nối backend.");
  }

  return payload?.data ?? payload;
}

export async function fetchFlights(filters = {}) {
  const params = new URLSearchParams();

  if (filters.from) params.append("from", filters.from);
  if (filters.to) params.append("to", filters.to);
  if (filters.date) params.append("date", filters.date);

  const query = params.toString();
  return request(`/api/flights${query ? `?${query}` : ""}`);
}

export async function createBooking(payload) {
  return request("/api/bookings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function lookupBookingsByPhone(phone) {
  return request(`/api/bookings/lookup/${encodeURIComponent(phone)}`);
}

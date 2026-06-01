import React, { useEffect, useMemo, useRef, useState } from "react";
import QRCode from 'react-native-qrcode-svg';
import {
  Platform,
  StatusBar,
  Text,
  TextInput,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
  Modal,
  StyleSheet,
  Dimensions,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { fetchFlights, createBooking, createPaymentRecord, updateBookingStatus } from "./src/services/api";
import { getSmartSuggestions, analyzeUserPreferences, predictPrice } from "./src/services/mlService";
import ServicesHub from "./components/ServicesHub";
import ChatWidget from "./components/ChatWidget";
import FaceAuthModal, { biometricService } from "./components/FaceAuthModal";
import { PricePredictionWidget, SmartSuggestionsWidget } from "./components/PricePredictionWidget";

// Khi chạy trên điện thoại thật qua Expo Go, lấy IP laptop từ debuggerHost
const _host =
  Constants.expoGoConfig?.debuggerHost?.split(':')[0] ||
  Constants.manifest?.debuggerHost?.split(':')[0] ||
  null;
const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (_host && _host !== 'localhost' && _host !== '127.0.0.1'
    ? `http://${_host}:3000`
    : Platform.select({
        android: "http://10.0.2.2:3000",
        ios: "http://localhost:3000",
        default: "http://localhost:3000",
      }));

  const SCREEN_WIDTH = Dimensions.get("window").width;
  const IS_SMALL_PHONE = SCREEN_WIDTH <= 375;
  const PAGE_HORIZONTAL_PADDING = IS_SMALL_PHONE ? 14 : 16;
  const OVERLAY_CARD_MAX_WIDTH = Math.min(SCREEN_WIDTH - 28, 380);
  const WIDE_OVERLAY_CARD_MAX_WIDTH = Math.min(SCREEN_WIDTH - 28, 420);
  const MENU_DRAWER_WIDTH = Math.min(SCREEN_WIDTH * 0.86, 340);
  const HERO_DECOR_TOP_SIZE = IS_SMALL_PHONE ? 150 : 180;
  const HERO_DECOR_BOTTOM_SIZE = IS_SMALL_PHONE ? 124 : 140;

const tabs = ["Một chiều", "Khứ hồi"];

const SERVICE_SCREENS = {
  payment: "payment",
  "ticket-status": "status",
  refund: "refundExchange",
};

// ── VietQR builder (EMVCo standard, CRC16/CCITT-FALSE) ────────────────────────
function _crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function _tlv(id, value) {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}
function buildVietQR(bankBin, accountNo, amount, content) {
  const bankInfo   = _tlv('00', bankBin) + _tlv('01', accountNo);
  const merchant   = _tlv('00', 'A000000727') + _tlv('01', bankInfo) + _tlv('02', 'QRIBFTTA');
  const additional = _tlv('05', content.slice(0, 25)); // max 25 chars per spec
  let qr = _tlv('00', '01') + _tlv('01', '12') + _tlv('38', merchant)
         + _tlv('53', '704');
  if (amount > 0) qr += _tlv('54', String(Math.round(amount)));
  qr += _tlv('58', 'VN') + _tlv('62', additional) + '6304';
  return qr + _crc16(qr);
}

function FaceIdGlyph({ active = false, size = 1, compact = false }) {
  return (
    <View style={[styles.faceGlyph, active && styles.faceGlyphActive, compact && styles.faceGlyphCompact, { transform: [{ scale: size }] }]}>
      <View style={[styles.faceGlyphFrame, active && styles.faceGlyphFrameActive]}>
        <View style={[styles.faceGlyphEye, styles.faceGlyphEyeLeft, active && styles.faceGlyphEyeActive]} />
        <View style={[styles.faceGlyphEye, styles.faceGlyphEyeRight, active && styles.faceGlyphEyeActive]} />
        <View style={[styles.faceGlyphNose, active && styles.faceGlyphNoseActive]} />
        <View style={[styles.faceGlyphMouth, active && styles.faceGlyphMouthActive]} />
      </View>
    </View>
  );
}

const classOptions = [
  {
    label: "Economy",
    description: "Bay tiết kiệm, đáp ứng mọi nhu cầu cơ bản của bạn.",
  },
  {
    label: "Premium Economy",
    description: "Chi phí hợp lý với bữa ăn ngon và chỗ để chân rộng rãi.",
  },
  {
    label: "Business",
    description: "Bay đẳng cấp, với quầy làm thủ tục và khu ghế ngồi riêng.",
  },
  {
    label: "First Class",
    description: "Hạng cao cấp nhất, với dịch vụ 5 sao được cá nhân hóa.",
  },
];
const menuDrawerItems = [
  { id: "search-flight", icon: "⌕", label: "Tìm kiếm chuyến bay" },
  { id: "booking-hold", icon: "✈", label: "Đặt vé & giữ chỗ" },
  { id: "payment", icon: "◍", label: "Thanh toán" },
  { id: "ticket-status", icon: "◌", label: "Trạng thái vé" },
  { id: "refund", icon: "↺", label: "Hoàn/Đổi vé" },
  { id: "contact", icon: "☎", label: "Liên hệ" },
  { id: "settings", icon: "⚙", label: "Cài đặt" },
];
const discoverInspirationItems = [
  {
    id: "dn",
    city: "Đà Nẵng",
    subtitle: "Bãi biển Mỹ Khê, Cầu Rồng, Sơn Trà",
    route: "TP HCM (SGN) → Đà Nẵng",
    price: "2.893.000 VND",
    dayText: "Chuyến đi 8 ngày",
  },
  {
    id: "pq",
    city: "Phú Quốc",
    subtitle: "Bãi Sao, Grand World, VinWonders",
    route: "TP HCM (SGN) → Phú Quốc",
    price: "2.632.000 VND",
    dayText: "Chuyến đi 6 ngày",
  },
  {
    id: "dl",
    city: "Đà Lạt",
    subtitle: "Hồ Xuân Hương, Đồi chè Cầu Đất",
    route: "TP HCM (SGN) → Đà Lạt",
    price: "1.953.000 VND",
    dayText: "Chuyến đi 4 ngày",
  },
];
const farePackageTemplates = [
  {
    key: "economy",
    label: "Economy",
    multiplier: 1,
    carryOnKg: 7,
    baggageKg: 20,
    baggageFee: 280000,
    changeFeeFrom: 320000,
    refundFeeFrom: 350000,
    supportRefund: true,
  },
  {
    key: "premium",
    label: "Premium Economy",
    multiplier: 1.18,
    carryOnKg: 10,
    baggageKg: 30,
    baggageFee: 320000,
    changeFeeFrom: 423000,
    refundFeeFrom: 428000,
    supportRefund: true,
  },
  {
    key: "business",
    label: "Business",
    multiplier: 1.55,
    carryOnKg: 18,
    baggageKg: 40,
    baggageFee: 420000,
    changeFeeFrom: 423000,
    refundFeeFrom: 560000,
    supportRefund: false,
  },
];
const quickSearchPresets = [
  {
    id: "sgn-dad",
    title: "TP HCM ⇄ Đà Nẵng",
    from: "TP HCM (SGN)",
    to: "Đà Nẵng (DAD)",
  },
  {
    id: "sgn-han",
    title: "TP HCM ⇄ Hà Nội",
    from: "TP HCM (SGN)",
    to: "Hà Nội (HAN)",
  },
  {
    id: "sgn-pqc",
    title: "TP HCM ⇄ Phú Quốc",
    from: "TP HCM (SGN)",
    to: "Phú Quốc (PQC)",
  },
  {
    id: "han-dad",
    title: "Hà Nội ⇄ Đà Nẵng",
    from: "Hà Nội (HAN)",
    to: "Đà Nẵng (DAD)",
  },
];

const countryOptions = [
  "Việt Nam",
  "Afghanistan",
  "Ai Cập",
  "Albania",
  "Algeria",
  "Andorra",
  "Angola",
  "Anguilla",
  "Antigua và Barbuda",
  "Argentina",
  "Armenia",
  "Aruba",
  "Azerbaijan",
  "Ba Lan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Bỉ",
  "Belize",
  "Benin",
  "Bhutan",
  "Bolivia",
  "Bosnia và Herzegovina",
  "Botswana",
  "Brazil",
  "Brunei",
  "Bulgaria",
  "Campuchia",
  "Canada",
  "Chile",
  "Colombia",
  "Đan Mạch",
  "Đức",
  "Hàn Quốc",
  "Hoa Kỳ",
  "Hồng Kông",
  "Indonesia",
  "Lào",
  "Malaysia", 
  "Nhật Bản",
  "Pháp",
  "Singapore",
  "Thái Lan",
  "Trung Quốc",
  "Úc",
  "Vương quốc Anh",
];
const weekLabels = ["Th 2", "Th 3", "Th 4", "Th 5", "Th 6", "Th 7", "CN"];
const monthLabels = [
  "tháng 1",
  "tháng 2",
  "tháng 3",
  "tháng 4",
  "tháng 5",
  "tháng 6",
  "tháng 7",
  "tháng 8",
  "tháng 9",
  "tháng 10",
  "tháng 11",
  "tháng 12",
];
const aprilPriceMap = {
  20: "1.544K",
  21: "1.544K",
  22: "1.544K",
  23: "1.615K",
  24: "2.146K",
  25: "2.106K",
  26: "1.520K",
  27: "1.544K",
  28: "1.544K",
  29: "1.671K",
  30: "1.933K",
};
const priceMapByMonth = {
  4: aprilPriceMap,
};
// Tạo danh sách chuyến bay nổi bật mặc định


const _initBase = new Date();
_initBase.setDate(_initBase.getDate() + 1); // tomorrow — ensures fallback flights pass the 1-hour check
const _initReturnDate = new Date(_initBase.getTime() + 5 * 24 * 60 * 60 * 1000);
const initialSearch = {
  from: "TP HCM (SGN)",
  to: "Đà Nẵng (DAD)",
  departDate: `${_initBase.getDate()} thg ${_initBase.getMonth() + 1} ${_initBase.getFullYear()}`,
  returnDate: `${_initReturnDate.getDate()} thg ${_initReturnDate.getMonth() + 1} ${_initReturnDate.getFullYear()}`,
  passengers: "1",
  classType: "Economy",
};

const initialRecentSearches = [
  {
    route: "TP HCM (SGN) ⇄ Đà Nẵng (DAD)",
    detail: "Th 3, 21 thg 4 - CN, 26 thg 4",
    meta: "1 khách · Economy",
  },
];

const parseDateParts = (label) => {
  const match = label?.match(/^(\d+)\s+thg\s+(\d+)\s+(\d{4})$/);
  if (!match) {
    return null;
  }

  return {
    day: Number(match[1]),
    month: Number(match[2]),
    year: Number(match[3]),
  };
};

const getWeekdayShortLabel = (label) => {
  const parts = parseDateParts(label);
  if (!parts) {
    return "Ngày";
  }

  const weekday = new Date(parts.year, parts.month - 1, parts.day).getDay();
  return weekday === 0 ? "Chủ Nhật" : `Thứ ${weekday + 1}`;
};

const buildDateLabel = (day, month, year = 2026) =>
  `${day} thg ${month} ${year}`;

const buildMonthCells = (year, month) => {
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const leadingEmpty = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();

  const cells = Array(leadingEmpty).fill(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(day);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
};

const normalizeText = (value = "") =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

const dateLabelToIso = (label) => {
  const parts = parseDateParts(label);
  if (!parts) {
    return "";
  }

  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
};

const extractAirportCode = (value = "") => {
  const match = value.match(/\(([A-Z]{3})\)/);
  return match ? match[1] : "";
};

const toTwoDigits = (value) => String(value).padStart(2, "0");

const extractLocationName = (value = "") =>
  value.replace(/\s*\([A-Z]{3}\)\s*/g, "").trim();

const parseDateTime = (value) => {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const getDefaultBaggageKg = (airline = "") => {
  if (airline === "Vietnam Airlines") {
    return 23;
  }
  if (airline === "Bamboo Airways") {
    return 20;
  }
  return 0;
};

const getStopText = (stopCount) => {
  const stops = Number(stopCount || 0);
  return stops === 0 ? "Bay thẳng" : stops === 1 ? "1 điểm dừng" : "2+ điểm dừng";
};

const formatIsoDateToLabel = (isoDate = "") => {
  if (!isoDate || typeof isoDate !== "string") return "";
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return `${day} thg ${month} ${year}`;
};


const buildFarePackages = (basePricePerPassenger) =>
  farePackageTemplates.map((pkg) => {
    const noBaggagePrice = Math.round(basePricePerPassenger * pkg.multiplier);
    return {
      ...pkg,
      noBaggagePrice,
      withBaggagePrice: noBaggagePrice + pkg.baggageFee,
    };
  });

const normalizeFlightRecord = (flight, index = 0) => {
  const depDateTime = parseDateTime(flight.departureTime);
  const arrDateTime = parseDateTime(flight.arrivalTime);

  const departureDate = depDateTime
    ? `${depDateTime.getFullYear()}-${toTwoDigits(depDateTime.getMonth() + 1)}-${toTwoDigits(depDateTime.getDate())}`
    : flight.departureDate || "";

  const departureTime = depDateTime
    ? `${toTwoDigits(depDateTime.getHours())}:${toTwoDigits(depDateTime.getMinutes())}`
    : flight.departureTime;

  const arrivalTime = arrDateTime
    ? `${toTwoDigits(arrDateTime.getHours())}:${toTwoDigits(arrDateTime.getMinutes())}`
    : flight.arrivalTime;

  return {
    ...flight,
    id: flight.id ?? `local-${index}`,
    departureDate,
    departureTime,
    arrivalTime,
    price: Number(flight.price || 0),
    seatsLeft: Number(flight.seatsLeft || 0),
    stops: Number(flight.stops || 0),
    baggageKg:
      typeof flight.baggageKg === "number"
        ? Number(flight.baggageKg)
        : getDefaultBaggageKg(flight.airline),
    hasPromo:
      typeof flight.hasPromo === "boolean" ? flight.hasPromo : index % 2 === 0,
  };
};

const buildLocalFallbackFlights = (criteria) => {
  const selectedDateIso = dateLabelToIso(criteria.departDate) || "2026-04-24";
  const fromCode = extractAirportCode(criteria.from) || "SGN";
  const toCode = extractAirportCode(criteria.to) || "DAD";
  const fromCity = extractLocationName(criteria.from) || fromCode;
  const toCity = extractLocationName(criteria.to) || toCode;

  const durationMap = {
    "SGN-DAD": 85,
    "DAD-SGN": 85,
    "SGN-HAN": 130,
    "HAN-SGN": 130,
    "HAN-PQC": 130,
    "SGN-PQC": 70,
    "SGN-PVG": 300,
    "PVG-SGN": 285,
  };
  const routeKey = `${fromCode}-${toCode}`;
  const durationMinute = durationMap[routeKey] || 90;

  const basePriceMap = {
    "SGN-DAD": 1290000,
    "DAD-SGN": 1310000,
    "SGN-HAN": 1690000,
    "HAN-SGN": 1590000,
    "HAN-PQC": 2150000,
    "SGN-PQC": 1390000,
    "SGN-PVG": 2535000,
    "PVG-SGN": 2450000,
  };
  const basePrice = basePriceMap[routeKey] || 1490000;

  const airlines = [
    { name: "VietJet Air", prefix: "VJ", priceDelta: 0 },
    { name: "Vietnam Airlines", prefix: "VN", priceDelta: 320000 },
    { name: "Bamboo Airways", prefix: "QH", priceDelta: 160000 },
  ];
  const timeSlots = ["06:10", "09:45", "14:20", "20:00"];

  return airlines.flatMap((airline, airlineIndex) =>
    timeSlots.map((slot, slotIndex) => {
      const [hour, minute] = slot.split(":").map(Number);
      const dep = new Date(`${selectedDateIso}T00:00:00`);
      dep.setHours(hour, minute, 0, 0);

      const arr = new Date(dep);
      arr.setMinutes(arr.getMinutes() + durationMinute + slotIndex * 5);

      return {
        id: `fallback-${airline.prefix}-${slotIndex}`,
        flightCode: `${airline.prefix}${fromCode}${toCode}${slotIndex + 1}`,
        airline: airline.name,
        fromCode,
        toCode,
        fromCity,
        toCity,
        departureDate: selectedDateIso,
        departureTime: `${toTwoDigits(dep.getHours())}:${toTwoDigits(dep.getMinutes())}`,
        arrivalTime: `${toTwoDigits(arr.getHours())}:${toTwoDigits(arr.getMinutes())}`,
        price: basePrice + airline.priceDelta + slotIndex * 120000,
        seatsLeft: 12 + airlineIndex * 6 + slotIndex * 2,
        stops: slotIndex === 0 ? 0 : slotIndex === 1 ? 1 : 2,
        baggageKg: getDefaultBaggageKg(airline.name),
        hasPromo: slotIndex !== 2,
        status: "SCHEDULED",
      };
    }),
  );
};
const featuredFlights = buildLocalFallbackFlights(initialSearch);
function SearchField({
  label,
  value,
  placeholder,
  onChangeText,
  onFocus,
  onBlur,
  onSubmitEditing,
  returnKeyType = "default",
  icon,
  flex = 1,
}) {
  return (
    <View style={[styles.searchField, { flex }]}>
      <Text style={styles.fieldIcon}>{icon}</Text>
      <View style={styles.searchFieldBody}>
        <Text style={styles.searchFieldLabel}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          onSubmitEditing={onSubmitEditing}
          returnKeyType={returnKeyType}
          placeholder={placeholder}
          placeholderTextColor="#6b7280"
          style={styles.searchFieldInput}
        />
      </View>
    </View>
  );
}

function DateField({ label, value, icon, flex = 1 }) {
  return (
    <View style={[styles.dateField, { flex }]}>
      <Text style={styles.fieldIcon}>{icon}</Text>
      <View>
        <Text style={styles.dateLabel}>{label}</Text>
        <Text style={styles.dateValue}>{value}</Text>
      </View>
    </View>
  );
}

function CounterCell({ icon, value }) {
  return (
    <View style={styles.counterCell}>
      <Text style={styles.counterIcon}>{icon}</Text>
      <Text style={styles.counterValue}>{value}</Text>
    </View>
  );
}

function SuggestionCard({ flight, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.suggestionCard,
        pressed && styles.suggestionCardPressed,
        hovered && styles.suggestionCardHovered,
      ]}
    >
      <View style={styles.suggestionTopRow}>
        <Text style={styles.suggestionCode}>{flight.flightCode}</Text>
        <Text style={styles.suggestionPrice}>
          {flight.price.toLocaleString("vi-VN")} đ
        </Text>
      </View>
      <Text style={styles.suggestionRoute}>
        {flight.fromCity} ({flight.fromCode}) ⇄ {flight.toCity} ({flight.toCode}
        )
      </Text>
      <Text style={styles.suggestionMeta}>
        {flight.airline} · {flight.departureTime} - {flight.arrivalTime} · Còn{" "}
        {flight.seatsLeft} ghế
      </Text>
    </Pressable>
  );
}

function FlightResultCard({ flight, highlight }) {
  const departureDate = new Date(`${flight.departureDate}T${flight.departureTime}:00`);
  const arrivalDate = new Date(`${flight.departureDate}T${flight.arrivalTime}:00`);
  if (arrivalDate < departureDate) {
    arrivalDate.setDate(arrivalDate.getDate() + 1);
  }

  const durationMinutes = Math.max(
    0,
    Math.round((arrivalDate.getTime() - departureDate.getTime()) / 60000),
  );
  const durationHour = Math.floor(durationMinutes / 60);
  const durationMinute = durationMinutes % 60;
  const durationText = `${durationHour}h${String(durationMinute).padStart(2, "0")}m`;
  const baggageKg = Number(flight.baggageKg || 0);
  const baggageText = baggageKg > 0 ? `${baggageKg} kg` : "0 kg";
  const stopText = getStopText(flight.stops);

  return (
    <View style={[styles.flightCard, highlight && styles.flightCardHighlight]}>
      {highlight ? (
        <View style={styles.flightCardBanner}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightCardBannerText}>
            Mừng đại lễ - Vé giảm đến 50%
          </Text>
        </View>
      ) : null}

      <View style={styles.flightCardBody}>
        <View style={styles.flightTopRow}>
          <View style={styles.flightTimelineWrap}>
            <View>
              <Text style={styles.flightTimeText}>{flight.departureTime}</Text>
              <Text style={styles.flightCodeText}>{flight.fromCode}</Text>
            </View>
            <View style={styles.flightDurationWrap}>
              <Text style={styles.flightDurationText}>{durationText}</Text>
              <Text style={styles.flightDurationLine}>────────</Text>
              <Text style={styles.flightDurationSub}>{stopText}</Text>
            </View>
            <View>
              <Text style={styles.flightTimeText}>{flight.arrivalTime}</Text>
              <Text style={styles.flightCodeText}>{flight.toCode}</Text>
            </View>
          </View>

          <View style={styles.flightPriceWrap}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightPriceValue}>
              {flight.price.toLocaleString("vi-VN")} VND
            </Text>
            <Text style={styles.flightPriceUnit}>/khách</Text>
          </View>
        </View>

        <Text style={styles.flightAirlineText}>{flight.airline}</Text>
        <Text style={styles.flightMetaText}>
          Hành lý: {baggageText} · {stopText} · Còn {flight.seatsLeft} ghế
        </Text>

        <View style={styles.flightTagRow}>
          {flight.hasPromo ? (
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightTagRed}>Ưu đãi mừng Đại Lễ</Text>
          ) : null}
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightTagBlue}>Mã mới TVLKBANMOI</Text>
        </View>
      </View>
    </View>
  );
}

function AppContent() {
  const [activeTab, setActiveTab] = useState(0);
  const [activeBottomTab, setActiveBottomTab] = useState("search");
  const [pendingBookingCode, setPendingBookingCode] = useState("");
  const [pendingBooking, setPendingBooking] = useState(null);
  const [pendingFlight, setPendingFlight] = useState(null);
  const [search, setSearch] = useState(initialSearch);
  const [recentSearches, setRecentSearches] = useState(initialRecentSearches);
  const [suggestions, setSuggestions] = useState(featuredFlights.slice(0, 3));
  const [searchResults, setSearchResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedStopFilter, setSelectedStopFilter] = useState("any");
  const [selectedAirlines, setSelectedAirlines] = useState([]);
  const [promoOnly, setPromoOnly] = useState(false);
  const [selectedPriceMax, setSelectedPriceMax] = useState(0);
  const [sortMode, setSortMode] = useState("lowest");
  const [loading, setLoading] = useState(false);
  const [promoIndex, setPromoIndex] = useState(2);
  const [addedOffer, setAddedOffer] = useState(false);
  const [passengerCounts, setPassengerCounts] = useState({
    adult: 1,
    child: 0,
    infant: 0,
  });
  const [draftPassengerCounts, setDraftPassengerCounts] = useState({
    adult: 1,
    child: 0,
    infant: 0,
  });
  const [confirmedPassengerTypes, setConfirmedPassengerTypes] = useState({});
  const [passengerModalVisible, setPassengerModalVisible] = useState(false);
  const [classModalVisible, setClassModalVisible] = useState(false);
  const [draftClassType, setDraftClassType] = useState(initialSearch.classType);
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [activeDateField, setActiveDateField] = useState("departDate");
  const [draftDateValue, setDraftDateValue] = useState(
    initialSearch.departDate,
  );
  const [datePickerTab, setDatePickerTab] = useState("calendar");
  const [focusedField, setFocusedField] = useState(null);
  const [flightListVisible, setFlightListVisible] = useState(false);
  const [roundTripStep, setRoundTripStep] = useState("depart");
  const [selectedDepartFlight, setSelectedDepartFlight] = useState(null);
  const [selectedReturnFlight, setSelectedReturnFlight] = useState(null);
  const [fareSelectionVisible, setFareSelectionVisible] = useState(false);
  const [selectedFareOption, setSelectedFareOption] = useState(null);
  const [travelerInfoVisible, setTravelerInfoVisible] = useState(false);
  const [travelerStep, setTravelerStep] = useState("list");
  const [countryKeyword, setCountryKeyword] = useState("");
  const [contactFormVisible, setContactFormVisible] = useState(false);
  const [menuDrawerVisible, setMenuDrawerVisible] = useState(false);
  const [languagePickerVisible, setLanguagePickerVisible] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("VI");
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authPhone, setAuthPhone] = useState("");
  const [authName, setAuthName] = useState("");
  const [authInlineError, setAuthInlineError] = useState("");
  const [registeredAccounts, setRegisteredAccounts] = useState([]);
  const [authenticatedUser, setAuthenticatedUser] = useState(null);
  const [appliedPromoCode, setAppliedPromoCode] = useState("");
  const [collectedPromoCodes, setCollectedPromoCodes] = useState([]);
  const [promoInput, setPromoInput] = useState("");
  const [promoWalletVisible, setPromoWalletVisible] = useState(false);
  const [passengerForms, setPassengerForms] = useState([
    { gender: "", lastName: "", firstName: "", birthday: "", nationality: "", idNumber: "" },
  ]);
  const [activePassengerIndex, setActivePassengerIndex] = useState(0);
  const [contactForm, setContactForm] = useState({
    fullName: "",
    countryCode: "+84",
    phone: "",
    email: "",
  });
  const [selectedExtraBaggageKg, setSelectedExtraBaggageKg] = useState(0);
  const [seatFormVisible, setSeatFormVisible] = useState(false);
  const [activeSeatLeg, setActiveSeatLeg] = useState("depart");
  const [draftSeatSelection, setDraftSeatSelection] = useState({ depart: [], return: [] });
  const [confirmedSeatSelection, setConfirmedSeatSelection] = useState({ depart: [], return: [] });
  const [bookingInfoVisible, setBookingInfoVisible] = useState(false);
  const [bookingInfoTab, setBookingInfoTab] = useState("flight");
  const [authRequiredVisible, setAuthRequiredVisible] = useState(false);
  const [resumeBookingAfterLogin, setResumeBookingAfterLogin] = useState(false);
  const [paymentSuccessVisible, setPaymentSuccessVisible] = useState(false);
  const [paymentCountdown, setPaymentCountdown] = useState(3);
  const [chatVisible, setChatVisible] = useState(false);
  const [faceAuthVisible, setFaceAuthVisible] = useState(false);
  const [faceAuthMode, setFaceAuthMode] = useState("login");
  const [faceAuthResolve, setFaceAuthResolve] = useState(null);
  const [priceWidgetFlight, setPriceWidgetFlight] = useState(null);
  const [airlineForecastVisible, setAirlineForecastVisible] = useState(false);
  const [bookingHistory, setBookingHistory] = useState([]);
  const [mlSuggestions, setMlSuggestions] = useState([]);
  const [userPrefs, setUserPrefs] = useState(null);
  const [faceIdEnabled, setFaceIdEnabled] = useState(false);
  const [faceIdPhone, setFaceIdPhone] = useState(null);
  const [showFaceIdPrompt, setShowFaceIdPrompt] = useState(false);
  const [faceIdPromptDismissedPhone, setFaceIdPromptDismissedPhone] = useState(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const isFaceIdEnabledForPhone = (phone) =>
    Boolean(faceIdEnabled && faceIdPhone && phone && faceIdPhone === phone);
  const navigationBackStackRef = useRef([]);
  const pushBackAction = (action) => {
    navigationBackStackRef.current.push(action);
  };
  const clearBackStack = () => {
    navigationBackStackRef.current = [];
  };
  const goBackNavigation = () => {
    const action = navigationBackStackRef.current.pop();
    if (typeof action === "function") {
      action();
      return true;
    }
    return false;
  };
  const [discoverSearchSubmitted, setDiscoverSearchSubmitted] = useState(false);
  const [discoverFrom, setDiscoverFrom] = useState("TP HCM (SGN)");
  const [discoverTo, setDiscoverTo] = useState("Đà Nẵng");
  const [discoverDateRange, setDiscoverDateRange] = useState("21 thg 4 - 5 thg 5");
  const [discoverFocusedField, setDiscoverFocusedField] = useState(null);
  const discoverFromInputRef = useRef(null);
  const discoverToInputRef = useRef(null);
  const paymentCountdownRef = useRef(null);
  const [paymentQRVisible, setPaymentQRVisible] = useState(false);
  const [paymentTimerSeconds, setPaymentTimerSeconds] = useState(600);
  const [paymentTimerExpired, setPaymentTimerExpired] = useState(false);
  const [paymentSessionUrl, setPaymentSessionUrl] = useState('');
  const paymentTimerRef2 = useRef(null);
  async function createPaymentSession() {
    setPaymentSessionUrl('');
    try {
      const gatewayBase = API_BASE_URL && API_BASE_URL.includes(':3000') ? API_BASE_URL.replace(':3000', ':8787') : API_BASE_URL;
      const resp = await fetch(`${gatewayBase}/api/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'ticket',
          pnr: pendingBookingCode || '',
          passenger: contactForm.fullName || authenticatedUser?.name || '',
          phone: contactForm.phone || authenticatedUser?.phone || '',
          amount: discountedBookingTotalPrice || 0,
        }),
      });
      if (!resp.ok) return false;
      const data = await resp.json();
      if (data?.confirmUrl) {
        setPaymentSessionUrl(data.confirmUrl);
        return true;
      }
    } catch (e) {
      // ignore
    }
    return false;
  }
  useEffect(() => {
    if (!paymentSessionUrl) return;
    let stopped = false;
    const gatewayBase = API_BASE_URL && API_BASE_URL.includes(':3000') ? API_BASE_URL.replace(':3000', ':8787') : API_BASE_URL;
    const token = (() => {
      try { return new URL(paymentSessionUrl).searchParams.get('token'); } catch (e) { return null; }
    })();
    if (!token) return;
    const poll = async () => {
      try {
        const res = await fetch(`${gatewayBase}/api/session/${encodeURIComponent(token)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.confirmed) {
          const bookingCode = data.pnr || pendingBookingCode || '';
          const amount = data.amount || discountedBookingTotalPrice || 0;
          try {
            if (bookingCode) await createPaymentRecord(bookingCode, amount, 'QR');
            if (bookingCode) await updateBookingStatus(bookingCode, 'paid');
          } catch (e) {
            // ignore recording errors
          }
          if (!stopped) {
            setPaymentSessionUrl('');
            setPaymentQRVisible(false);
            setPaymentSuccessVisible(true);
            stopped = true;
          }
        }
      } catch (e) {
        // ignore
      }
    };
    const id = setInterval(poll, 2000);
    poll();
    return () => { stopped = true; clearInterval(id); };
  }, [paymentSessionUrl]);
  // selectedSeatFee is derived from confirmedSeatSelection — see useMemo below
  const [statusMessage, setStatusMessage] = useState(
    "Sẵn sàng tìm chuyến bay phù hợp.",
  );
  const [receivedOffer, setReceivedOffer] = useState(false);

  const totalSeats = useMemo(
    () => suggestions.reduce((sum, item) => sum + item.seatsLeft, 0),
    [suggestions],
  );

  const airlinePriceOptions = useMemo(() => {
    const options = [];
    const uniqueAirlines = Array.from(new Set(searchResults.map((item) => item.airline)));

    uniqueAirlines.forEach((airline) => {
      const flights = searchResults.filter((item) => item.airline === airline);
      const minPrice = flights.length ? Math.min(...flights.map((item) => item.price)) : 0;
      options.push({ airline, minPrice });
    });

    return options.sort((a, b) => a.minPrice - b.minPrice);
  }, [searchResults]);

  const sortLabel = sortMode === "lowest" ? "Giá thấp nhất" : "Giá cao nhất";
  const isLoginMode = authMode === "login";
  const isValidVNPhone = (phone) => {
    const d = phone.replace(/\D/g, "");
    return /^(0[35789]\d{8}|[35789]\d{8})$/.test(d);
  };
  const isAuthSubmitEnabled =
    isValidVNPhone(authPhone.trim()) && (isLoginMode || authName.trim().length >= 2);
  const authDisplayName =
    authenticatedUser?.name?.trim() ||
    (authenticatedUser?.phone ? `(+84) ${authenticatedUser.phone}` : "");
  const isRoundTripFlow = activeTab === 1;
  const showingReturnStep = isRoundTripFlow && roundTripStep === "return";
  const listFrom = showingReturnStep ? search.to : search.from;
  const listTo = showingReturnStep ? search.from : search.to;
  const listDate = showingReturnStep ? search.returnDate : search.departDate;
  const selectedLegFlights = useMemo(
    () =>
      [
        selectedDepartFlight
          ? { id: "depart", label: "Chuyến đi", flight: selectedDepartFlight }
          : null,
        selectedReturnFlight
          ? { id: "return", label: "Chuyến về", flight: selectedReturnFlight }
          : null,
      ].filter(Boolean),
    [selectedDepartFlight, selectedReturnFlight],
  );
  const passengerCount = Math.max(1, Number(search.passengers || 1));
  const selectedJourneyPricePerPassenger = useMemo(
    () =>
      selectedLegFlights.reduce(
        (sum, item) => sum + Number(item.flight.price || 0),
        0,
      ),
    [selectedLegFlights],
  );
  const farePackages = useMemo(
    () => buildFarePackages(selectedJourneyPricePerPassenger || 0),
    [selectedJourneyPricePerPassenger],
  );
  const selectedFarePackage = useMemo(
    () =>
      farePackages.find((item) => item.label === selectedFareOption?.fareLabel) ||
      farePackages[0],
    [farePackages, selectedFareOption],
  );
  const baggageAddOnOptions = useMemo(
    () => [
      { kg: 0, fee: 0, label: "Miễn phí" },
      { kg: 20, fee: 266000, label: "266.000 VND" },
      { kg: 30, fee: 374000, label: "374.000 VND" },
      { kg: 40, fee: 482000, label: "482.000 VND" },
    ],
    [],
  );
  const selectedBaggageAddOn = useMemo(
    () =>
      baggageAddOnOptions.find((item) => item.kg === selectedExtraBaggageKg) ||
      baggageAddOnOptions[0],
    [baggageAddOnOptions, selectedExtraBaggageKg],
  );
  const baseCheckedBaggageKg =
    selectedFareOption?.optionType === "with"
      ? selectedFarePackage.baggageKg + 10
      : selectedFarePackage.baggageKg;
  const totalCheckedBaggageKg = baseCheckedBaggageKg + selectedExtraBaggageKg;
  const primaryPassengerForm = passengerForms[0] ?? {};
  const seatPassengerName =
    [primaryPassengerForm.lastName, primaryPassengerForm.firstName].filter(Boolean).join(" ") ||
    contactForm.fullName ||
    authenticatedUser?.name ||
    "";
  const SEAT_CABINS = useMemo(() => [
    {
      id: 'first', name: 'Hạng nhất', shortFee: '+1.000K',
      rows: [1, 2, 3, 4],
      leftCols: ['A', 'B'], rightCols: ['C', 'D'],
      fee: 1000000, accent: '#b45309', bg: '#fef9c3',
    },
    {
      id: 'business', name: 'Thương gia', shortFee: '+500K',
      rows: [5, 6, 7, 8, 9, 10, 11, 12],
      leftCols: ['A', 'B', 'C'], rightCols: ['D', 'E', 'F'],
      fee: 500000, accent: '#1d4ed8', bg: '#dbeafe',
    },
  ], []);
  const unavailableSeatSet = useMemo(
    () => new Set(['1A','2D','3B','3C','5A','6D','7B','8E','9C','10F']),
    [],
  );
  const isRoundTripSelected = selectedLegFlights.length === 2;
  const _seatRequired = Math.max(1, passengerCounts.adult + passengerCounts.child);
  const seatSelectionCompleted =
    isRoundTripSelected
      ? (confirmedSeatSelection.depart?.length ?? 0) >= _seatRequired && (confirmedSeatSelection.return?.length ?? 0) >= _seatRequired
      : (confirmedSeatSelection.depart?.length ?? 0) >= _seatRequired;
  const activeSeatRoute =
    activeSeatLeg === "return" && selectedLegFlights[1]
      ? selectedLegFlights[1].flight
      : selectedLegFlights[0]?.flight;

  const getSeatFee = (code) => {
    const row = parseInt(code, 10);
    if (row <= 4) return 1000000;  // Hạng nhất
    if (row <= 12) return 500000;  // Thương gia
    return 0;                      // Phổ thông
  };
  const selectedSeatFee = useMemo(() => {
    const dFee = (confirmedSeatSelection.depart || []).reduce((s, c) => s + getSeatFee(c), 0);
    const rFee = (confirmedSeatSelection.return  || []).reduce((s, c) => s + getSeatFee(c), 0);
    return dFee + rFee;
  }, [confirmedSeatSelection]);

  const travelerTotalPrice =
    (selectedFareOption?.totalPrice || selectedJourneyPricePerPassenger) +
    selectedBaggageAddOn.fee +
    selectedSeatFee;
  const insuranceFee = 196400;
  const bookingTotalPrice = travelerTotalPrice + insuranceFee;
  const promoCatalog = [
    {
      code: 'GIAM80K',
      title: 'Giảm 80K',
      discountValue: 80000,
      minSpend: 500000,
      note: 'Áp dụng cho đơn từ 500.000 VND trở lên',
    },
    {
      code: 'GIAM150K',
      title: 'Giảm 150K',
      discountValue: 150000,
      minSpend: 1200000,
      note: 'Áp dụng cho đơn từ 1.200.000 VND trở lên',
    },
    {
      code: 'GIAM250K',
      title: 'Giảm 250K',
      discountValue: 250000,
      minSpend: 2000000,
      note: 'Áp dụng cho đơn từ 2.000.000 VND trở lên',
    },
  ];
  const featuredPromo = promoCatalog[promoCatalog.length - 1];
  const promoMap = useMemo(() => new Map(promoCatalog.map((promo) => [promo.code, promo])), []);
  const getPromoByCode = (code) => promoMap.get(String(code || '').trim().toUpperCase()) || null;
  const activePromoDetails = getPromoByCode(appliedPromoCode);
  const promoApplied = !!activePromoDetails && collectedPromoCodes.includes(activePromoDetails.code) && bookingTotalPrice >= activePromoDetails.minSpend;
  const promoDiscountAmount = promoApplied ? activePromoDetails.discountValue : 0;
  const discountedBookingTotalPrice = Math.max(0, bookingTotalPrice - promoDiscountAmount);
  const collectedPromoDetails = collectedPromoCodes.map((code) => getPromoByCode(code)).filter(Boolean);
  const applicableCollectedPromos = collectedPromoDetails.filter((promo) => bookingTotalPrice >= promo.minSpend);
  const applyPromoByCode = (rawCode) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) {
      setAppliedPromoCode('');
      setStatusMessage('Vui lòng nhập hoặc chọn một mã giảm giá trước khi áp dụng.');
      return false;
    }

    const promo = getPromoByCode(code);
    if (!promo) {
      setAppliedPromoCode('');
      setStatusMessage('Mã không hợp lệ hoặc chưa thu thập.');
      return false;
    }
    if (!collectedPromoCodes.includes(promo.code)) {
      setAppliedPromoCode('');
      setStatusMessage(`Bạn cần thu mã ${promo.code} vào ví trước.`);
      return false;
    }
    if (bookingTotalPrice < promo.minSpend) {
      setAppliedPromoCode('');
      setStatusMessage(`Đơn hàng cần tối thiểu ${promo.minSpend.toLocaleString('vi-VN')} VND để dùng mã ${promo.code}.`);
      return false;
    }
    setAppliedPromoCode(promo.code);
    setPromoInput(promo.code);
    setStatusMessage(`Đã áp dụng mã ${promo.code} - giảm ${promo.discountValue.toLocaleString('vi-VN')} VND.`);
    return true;
  };
  const primaryTravelerName =
    [primaryPassengerForm.lastName, primaryPassengerForm.firstName].filter(Boolean).join(" ");

  // Persist collected promo codes and applied promo to AsyncStorage
  useEffect(() => {
    let mounted = true;
    const loadPromos = async () => {
      try {
        const saved = await AsyncStorage.getItem("collectedPromoCodes");
        const applied = await AsyncStorage.getItem("appliedPromoCode");
        if (!mounted) return;
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) setCollectedPromoCodes(parsed);
          } catch (e) {
            // ignore parse error
          }
        }
        if (applied) setAppliedPromoCode(applied);
      } catch (err) {
        // ignore storage errors but log
        console.warn('Failed to load promos', err);
      }
    };
    loadPromos();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    AsyncStorage.setItem("collectedPromoCodes", JSON.stringify(collectedPromoCodes)).catch(() => {});
  }, [collectedPromoCodes]);

  useEffect(() => {
    if (appliedPromoCode) AsyncStorage.setItem("appliedPromoCode", appliedPromoCode).catch(() => {});
    else AsyncStorage.removeItem("appliedPromoCode").catch(() => {});
  }, [appliedPromoCode]);
  const selectablePassengerTotal = passengerCounts.adult + passengerCounts.child;
  const travelerItems = useMemo(() => {
    const items = [];
    const emptyForm = { gender: "", lastName: "", firstName: "", birthday: "", nationality: "", idNumber: "" };

    for (let i = 0; i < passengerCounts.adult; i += 1) {
      const form = passengerForms[i] ?? emptyForm;
      const name = [form.lastName, form.firstName].filter(Boolean).join(" ") || `Người lớn ${i + 1}`;
      items.push({ id: `adult-${i + 1}`, label: name, type: "adult", index: i });
    }

    for (let i = 0; i < passengerCounts.child; i += 1) {
      const formIndex = passengerCounts.adult + i;
      const form = passengerForms[formIndex] ?? emptyForm;
      const name = [form.lastName, form.firstName].filter(Boolean).join(" ") || `Trẻ em ${i + 1}`;
      items.push({ id: `child-${i + 1}`, label: name, type: "child", index: formIndex });
    }

    return items;
  }, [passengerForms, passengerCounts.adult, passengerCounts.child]);
  const filteredCountries = useMemo(() => {
    const keyword = normalizeText(countryKeyword);
    return countryOptions.filter((item) =>
      keyword ? normalizeText(item).includes(keyword) : true,
    );
  }, [countryKeyword]);

  const filteredResults = useMemo(() => {
    let nextResults = [...searchResults];

    if (selectedStopFilter === "0") {
      nextResults = nextResults.filter((item) => Number(item.stops || 0) === 0);
    }

    if (selectedStopFilter === "1") {
      nextResults = nextResults.filter((item) => Number(item.stops || 0) === 1);
    }

    if (selectedStopFilter === "2") {
      nextResults = nextResults.filter((item) => Number(item.stops || 0) >= 2);
    }

    if (selectedAirlines.length > 0) {
      nextResults = nextResults.filter((item) =>
        selectedAirlines.includes(item.airline),
      );
    }

    if (promoOnly) {
      nextResults = nextResults.filter((item) => Boolean(item.hasPromo));
    }

    if (selectedPriceMax > 0) {
      nextResults = nextResults.filter((item) => item.price <= selectedPriceMax);
    }

    if (sortMode === "lowest") {
      nextResults.sort((a, b) => a.price - b.price);
    }

    if (sortMode === "highest") {
      nextResults.sort((a, b) => b.price - a.price);
    }

    return nextResults;
  }, [
    searchResults,
    selectedStopFilter,
    selectedAirlines,
    promoOnly,
    sortMode,
    selectedPriceMax,
  ]);

  const resultDateTabs = useMemo(() => {
    const _today = new Date();
    const parts = parseDateParts(listDate) || {
      day: _today.getDate(),
      month: _today.getMonth() + 1,
      year: _today.getFullYear(),
    };

    return Array.from({ length: 4 }).map((_, index) => {
      const currentDate = new Date(parts.year, parts.month - 1, parts.day + index);
      const labelText = buildDateLabel(
        currentDate.getDate(),
        currentDate.getMonth() + 1,
        currentDate.getFullYear(),
      );
      const weekday = getWeekdayShortLabel(labelText);
      const label = `${currentDate.getDate()} thg ${currentDate.getMonth() + 1}`;
      const iso = `${currentDate.getFullYear()}-${String(
        currentDate.getMonth() + 1,
      ).padStart(2, "0")}-${String(currentDate.getDate()).padStart(2, "0")}`;
      const dailyFlights = filteredResults.filter((item) => item.departureDate === iso);
      const lowestPrice = dailyFlights.length
        ? Math.min(...dailyFlights.map((item) => item.price))
        : null;

      return { id: iso, weekday, label, lowestPrice };
    });
  }, [filteredResults, listDate]);

  const locationQuickOptions = useMemo(
    () =>
      Array.from(
        new Set([
          initialSearch.from,
          initialSearch.to,
          ...quickSearchPresets.flatMap((preset) => [preset.from, preset.to]),
        ]),
      ),
    [],
  );

  const discoverLocationSuggestions = useMemo(() => {
    const keyword = normalizeText(
      discoverFocusedField === "from" ? discoverFrom : discoverTo,
    );

    return locationQuickOptions
      .filter((option) => (keyword ? normalizeText(option).includes(keyword) : true))
      .slice(0, 6);
  }, [discoverFocusedField, discoverFrom, discoverTo, locationQuickOptions]);

  const discoverFromSuggestions = useMemo(
    () =>
      quickSearchPresets
        .flatMap((preset) => [preset.from, preset.to, preset.title])
        .filter((item, index, array) => array.indexOf(item) === index)
        .filter((item) => {
          const keyword = normalizeText(discoverFrom);
          return keyword ? normalizeText(item).includes(keyword) : true;
        })
        .slice(0, 5),
    [discoverFrom],
  );

  const discoverToSuggestions = useMemo(
    () =>
      quickSearchPresets
        .flatMap((preset) => [preset.to, preset.title])
        .filter((item, index, array) => array.indexOf(item) === index)
        .filter((item) => {
          const keyword = normalizeText(discoverTo);
          return keyword ? normalizeText(item).includes(keyword) : true;
        })
        .slice(0, 5),
    [discoverTo],
  );

  const routeQuickSuggestions = useMemo(() => {
    if (!focusedField) {
      return [];
    }

    const keyword = search[focusedField].trim().toLowerCase();
    return quickSearchPresets
      .filter((preset) => {
        const lookup = `${preset.title} ${preset.from} ${preset.to}`.toLowerCase();
        return keyword ? lookup.includes(keyword) : true;
      })
      .slice(0, 4);
  }, [focusedField, search]);

  const locationQuickSuggestions = useMemo(() => {
    if (!focusedField) {
      return [];
    }

    const keyword = search[focusedField].trim().toLowerCase();
    return locationQuickOptions
      .filter((option) =>
        keyword ? option.toLowerCase().includes(keyword) : true,
      )
      .slice(0, 6);
  }, [focusedField, locationQuickOptions, search]);

  useEffect(() => {
    refreshSuggestions();
  }, []);

  useEffect(() => {
    const loadAuthState = async () => {
      try {
        const storedAccounts = await AsyncStorage.getItem("registeredAccounts");
        const storedUser = await AsyncStorage.getItem("authenticatedUser");
        const storedHistory = await AsyncStorage.getItem("bookingHistory");
        if (storedAccounts) setRegisteredAccounts(JSON.parse(storedAccounts));
        if (storedUser) {
          const user = JSON.parse(storedUser);
          setAuthenticatedUser(user);
          setContactForm((current) => ({
            ...current,
            fullName: user.name || current.fullName,
            phone: user.phone || current.phone,
            email: user.email || current.email,
          }));
        }
        if (storedHistory) {
          const hist = JSON.parse(storedHistory);
          setBookingHistory(hist);
        }
        const dismissedFacePromptPhone = await AsyncStorage.getItem("faceId_promptDismissed_phone");
        if (dismissedFacePromptPhone) {
          setFaceIdPromptDismissedPhone(dismissedFacePromptPhone);
        }
        // Load face ID status
        const { enabled, phone } = await biometricService.getStatus();
        setFaceIdEnabled(enabled);
        setFaceIdPhone(phone);
        // Check hardware availability
        const available = await biometricService.isAvailable();
        setBiometricAvailable(available);
      } catch (_) {}
    };
    loadAuthState();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(
      "registeredAccounts",
      JSON.stringify(registeredAccounts),
    ).catch(() => {});
  }, [registeredAccounts]);

  useEffect(() => {
    if (authenticatedUser) {
      AsyncStorage.setItem(
        "authenticatedUser",
        JSON.stringify(authenticatedUser),
      ).catch(() => {});
    } else {
      AsyncStorage.removeItem("authenticatedUser").catch(() => {});
    }
  }, [authenticatedUser]);

  useEffect(() => {
    if (faceIdPromptDismissedPhone) {
      AsyncStorage.setItem("faceId_promptDismissed_phone", faceIdPromptDismissedPhone).catch(() => {});
    } else {
      AsyncStorage.removeItem("faceId_promptDismissed_phone").catch(() => {});
    }
  }, [faceIdPromptDismissedPhone]);

  useEffect(() => {
    if (!resumeBookingAfterLogin || !authenticatedUser || authModalVisible) {
      return;
    }

    setTravelerInfoVisible(true);
    setTravelerStep("list");
    setResumeBookingAfterLogin(false);
  }, [authenticatedUser, authModalVisible, resumeBookingAfterLogin]);

  useEffect(() => {
    AsyncStorage.setItem("bookingHistory", JSON.stringify(bookingHistory)).catch(() => {});
    if (bookingHistory.length > 0) {
      const prefs = analyzeUserPreferences(bookingHistory);
      setUserPrefs(prefs);
      const scored = getSmartSuggestions(bookingHistory, featuredFlights, search);
      setMlSuggestions(scored);
    }
  }, [bookingHistory]);

  // Load previously saved contact form (if user saved earlier)
  useEffect(() => {
    AsyncStorage.getItem('contactForm').then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (parsed) setContactForm((current) => ({ ...current, ...parsed }));
      } catch (e) {}
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const ensureForms = async () => {
      const total = Math.max(1, passengerCounts.adult + passengerCounts.child);
      const emptyForm = { gender: "", lastName: "", firstName: "", birthday: "", nationality: "", idNumber: "" };
      // Try load stored forms
      try {
        const raw = await AsyncStorage.getItem('passengerForms');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const arr = [...parsed];
            while (arr.length < total) arr.push({ ...emptyForm });
            setPassengerForms(arr.slice(0, total));
            return;
          }
        }
      } catch (e) {}
      // fallback: build from current state
      setPassengerForms((current) => {
        const arr = [...current];
        while (arr.length < total) arr.push({ ...emptyForm });
        return arr.slice(0, total);
      });
    };
    ensureForms();
  }, [passengerCounts.adult, passengerCounts.child]);

  // Persist passenger forms so nationality selection is not lost on navigation/reload
  useEffect(() => {
    AsyncStorage.setItem('passengerForms', JSON.stringify(passengerForms)).catch(() => {});
  }, [passengerForms]);

  // Load saved passenger forms on mount (if any)
  useEffect(() => {
    AsyncStorage.getItem('passengerForms').then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPassengerForms(parsed);
        }
      } catch (e) {}
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (fareSelectionVisible && farePackages && farePackages.length > 0) {
      const firstPkg = farePackages[0];
      setSelectedFareOption({
        fareLabel: firstPkg.label,
        optionType: "none",
        totalPrice: firstPkg.noBaggagePrice * passengerCount,
      });
    }
  }, [fareSelectionVisible]);

  const filterFlightsByCriteria = (flights, criteria) => {
    const fromKeyword = normalizeText(criteria.from);
    const toKeyword = normalizeText(criteria.to);
    const fromCode = extractAirportCode(criteria.from);
    const toCode = extractAirportCode(criteria.to);
    const selectedDateIso = dateLabelToIso(criteria.departDate);
    const requiredSeats = Number(criteria.passengers || 1);

    return flights.filter((item) => {
      const fromLookup = normalizeText(`${item.fromCity} ${item.fromCode}`);
      const toLookup = normalizeText(`${item.toCity} ${item.toCode}`);

      const fromMatch =
        !fromKeyword ||
        fromLookup.includes(fromKeyword) ||
        (fromCode && item.fromCode === fromCode);

      const toMatch =
        !toKeyword ||
        toLookup.includes(toKeyword) ||
        (toCode && item.toCode === toCode);

      const dateMatch = !selectedDateIso || item.departureDate === selectedDateIso;
      const seatMatch = Number(item.seatsLeft || 0) >= requiredSeats;
      return fromMatch && toMatch && dateMatch && seatMatch;
    });
  };

  const runFlightSearch = async (criteria, markAsSearched = false) => {
    const criteriaFrom =
      extractAirportCode(criteria.from || search.from) ||
      extractLocationName(criteria.from || search.from);
    const criteriaTo =
      extractAirportCode(criteria.to || search.to) ||
      extractLocationName(criteria.to || search.to);
    const criteriaDate = dateLabelToIso(criteria.departDate || search.departDate);

    setLoading(true);
    try {
      const data = await fetchFlights({
        from: criteriaFrom,
        to: criteriaTo,
        date: criteriaDate,
      });

      const normalizedRemote = data.map((item, index) =>
        normalizeFlightRecord(item, index),
      );
      const normalizedFeatured = Array.isArray(featuredFlights)
  ? featuredFlights.map((item, index) => normalizeFlightRecord(item, index + 1000))
  : [];


      const merged = [...normalizedRemote, ...normalizedFeatured].filter(
        (item, index, arr) =>
          arr.findIndex(
            (entry) =>
              entry.flightCode === item.flightCode &&
              entry.departureDate === item.departureDate &&
              entry.departureTime === item.departureTime,
          ) === index,
      );

      const nextResults = filterFlightsByCriteria(merged, criteria);
      const fallbackResults = filterFlightsByCriteria(normalizedFeatured, criteria);
      const localGenerated = filterFlightsByCriteria(
        buildLocalFallbackFlights(criteria),
        criteria,
      );
      const finalResults =
        nextResults.length > 0
          ? nextResults
          : fallbackResults.length > 0
            ? fallbackResults
            : localGenerated;

      setSuggestions(finalResults.slice(0, 3));
      setSearchResults(finalResults);
      if (markAsSearched) {
        setHasSearched(true);
      }

      setStatusMessage(
        finalResults.length > 0
          ? `Tìm thấy ${finalResults.length} chuyến bay phù hợp.`
          : "Không có chuyến bay khớp điều kiện tìm kiếm.",
      );
    } catch (error) {
      const normalizedFeatured = featuredFlights.map((item, index) =>
        normalizeFlightRecord(item, index + 2000),
      );
      const featuredFallback = filterFlightsByCriteria(normalizedFeatured, criteria);
      const localGenerated = filterFlightsByCriteria(
        buildLocalFallbackFlights(criteria),
        criteria,
      );
      const finalResults =
        featuredFallback.length > 0 ? featuredFallback : localGenerated;
      setSuggestions(finalResults.slice(0, 3));
      setSearchResults(finalResults);
      if (markAsSearched) {
        setHasSearched(true);
      }
      setStatusMessage("");
    } finally {
      setLoading(false);
    }
  };

  const refreshSuggestions = async (criteria = {}) => {
    runFlightSearch({ ...search, ...criteria }, false);
  };

  const appendRecentSearch = (criteria, tabIndex = activeTab) => {
    const detailText =
      tabIndex === 0
        ? `${criteria.departDate}`
        : `${criteria.departDate} - ${criteria.returnDate}`;

    const nextItem = {
      route: `${criteria.from} ⇄ ${criteria.to}`,
      detail: detailText,
      meta: `${criteria.passengers} khách · ${criteria.classType}`,
    };

    setRecentSearches((current) => {
      const deduped = current.filter((item) => item.route !== nextItem.route);
      return [nextItem, ...deduped].slice(0, 5);
    });
  };

  const openPassengerModal = () => {
    pushBackAction(() => {
      setPassengerModalVisible(false);
    });
    setDraftPassengerCounts(passengerCounts);
    setPassengerModalVisible(true);
  };

  const closePassengerModal = () => {
    if (goBackNavigation()) {
      return;
    }

    setPassengerModalVisible(false);
  };

  const adjustDraftPassenger = (key, delta) => {
    setDraftPassengerCounts((current) => {
      const min = key === "adult" ? 1 : 0;
      const nextValue = Math.max(min, current[key] + delta);
      return { ...current, [key]: nextValue };
    });
  };

  const confirmPassengerCounts = () => {
    setPassengerCounts(draftPassengerCounts);
    navigationBackStackRef.current.pop();
    const total =
      draftPassengerCounts.adult +
      draftPassengerCounts.child +
      draftPassengerCounts.infant;

    setSearch((current) => ({ ...current, passengers: String(total) }));
    setStatusMessage(`Đã cập nhật hành khách: ${total} khách.`);
    setPassengerModalVisible(false);
  };

  const openClassModal = () => {
    pushBackAction(() => {
      setClassModalVisible(false);
    });
    setDraftClassType(search.classType);
    setClassModalVisible(true);
  };

  const closeClassModal = () => {
    if (goBackNavigation()) {
      return;
    }

    setClassModalVisible(false);
  };

  const confirmClassType = () => {
    setSearch((current) => ({ ...current, classType: draftClassType }));
    navigationBackStackRef.current.pop();
    setStatusMessage(`Đã chọn hạng ghế: ${draftClassType}.`);
    setClassModalVisible(false);
  };

  const openDateModal = (key) => {
    pushBackAction(() => {
      setDateModalVisible(false);
    });
    setActiveDateField(key);
    setDraftDateValue(search[key]);
    setDatePickerTab("calendar");
    setDateModalVisible(true);
  };

  const closeDateModal = () => {
    if (goBackNavigation()) {
      return;
    }

    setDateModalVisible(false);
  };

  const confirmDateSelection = () => {
    const nextSearch = { ...search, [activeDateField]: draftDateValue };
    setSearch(nextSearch);

    if (flightListVisible) {
      const criteria =
        isRoundTripFlow && roundTripStep === "return"
          ? {
              ...nextSearch,
              from: nextSearch.to,
              to: nextSearch.from,
              departDate: nextSearch.returnDate,
            }
          : nextSearch;
      runFlightSearch(criteria, true);
    }

    setStatusMessage(
      activeDateField === "departDate"
        ? `Đã chọn ngày đi: ${draftDateValue}`
        : `Đã chọn ngày về: ${draftDateValue}`,
    );
    navigationBackStackRef.current.pop();
    setDateModalVisible(false);
  };

  const formatCalendarBoxLabel = (label) => {
    const parts = parseDateParts(label);
    if (!parts) {
      return label;
    }

    const weekday = new Date(parts.year, parts.month - 1, parts.day).getDay();
    const weekLabel = weekday === 0 ? "CN" : `Th ${weekday + 1}`;
    return `${weekLabel}, ${label}`;
  };

  const yearMonths = useMemo(
    () =>
      monthLabels.map((label, index) => ({
        month: index + 1,
        label,
        cells: buildMonthCells(2026, index + 1),
      })),
    [],
  );

  const departPreview =
    activeDateField === "departDate" ? draftDateValue : search.departDate;
  const returnPreview =
    activeDateField === "returnDate" ? draftDateValue : search.returnDate;
  const selectedDraftDate = parseDateParts(draftDateValue);

  const applyRecentSearch = (item) => {
    const [from, to] = item.route.split(" ⇄ ");
    if (!from || !to) {
      return;
    }

    const nextSearch = { ...search, from, to };
    setSearch(nextSearch);
    setRoundTripStep("depart");
    setSelectedDepartFlight(null);
    setSelectedReturnFlight(null);
    setSelectedFareOption(null);
    setFareSelectionVisible(false);
    runFlightSearch(nextSearch, true);
    setFlightListVisible(true);
    setStatusMessage(`Đã áp dụng lịch sử tìm kiếm: ${item.route}`);
  };

  const applyQuickSearch = (preset) => {
    const nextTab = preset.roundTrip ? 1 : 0;
    const nextSearch = {
      ...search,
      from: preset.from,
      to: preset.to,
      departDate: preset.departDate || search.departDate,
      returnDate: preset.returnDate || search.returnDate,
    };

    setActiveTab(nextTab);
    setSearch(nextSearch);
    setRoundTripStep("depart");
    setSelectedDepartFlight(null);
    setSelectedReturnFlight(null);
    setSelectedFareOption(null);
    setFareSelectionVisible(false);
    setFlightListVisible(false);
    setStatusMessage(`Đã áp dụng tìm nhanh: ${preset.title}. Bấm \"Tìm kiếm\" để xem chuyến bay.`);
  };

  const applyLocationQuickSuggestion = (value) => {
    if (!focusedField) {
      return;
    }

    const label = focusedField === "from" ? "điểm đi" : "điểm đến";
    setSearch((current) => ({ ...current, [focusedField]: value }));
    setStatusMessage(`Đã chọn nhanh ${label}: ${value}`);
    setFocusedField(null);
  };

  const applyRouteQuickSuggestion = (preset) => {
    applyQuickSearch(preset);
    setFocusedField(null);
  };

  const handleInputBlur = (field) => {
    setTimeout(() => {
      setFocusedField((current) => (current === field ? null : current));
    }, 100);
  };

  const swapRoute = () => {
    setSearch((current) => ({
      ...current,
      from: current.to,
      to: current.from,
    }));
  };

  const handleSwapRoute = () => {
    swapRoute();
    setFocusedField(null);
    setStatusMessage("Đã đổi chiều điểm đi và điểm đến.");
  };

  const handleSearch = () => {
    if (!search.from.trim() || !search.to.trim()) {
      setStatusMessage("Vui lòng nhập đầy đủ điểm đi và điểm đến.");
      return;
    }

    pushBackAction(() => {
      setFlightListVisible(false);
      setFareSelectionVisible(false);
      setRoundTripStep("depart");
      setSelectedDepartFlight(null);
      setSelectedReturnFlight(null);
    });
    setRoundTripStep("depart");
    setSelectedDepartFlight(null);
    setSelectedReturnFlight(null);
    setSelectedFareOption(null);
    setFareSelectionVisible(false);
    runFlightSearch(search, true);
    setFlightListVisible(true);
    appendRecentSearch(search, activeTab);
  };

  const closeFlightListPage = () => {
    if (goBackNavigation()) {
      return;
    }

    if (isRoundTripFlow && roundTripStep === "return") {
      setRoundTripStep("depart");
      runFlightSearch(search, true);
      setStatusMessage("Đang quay lại danh sách chọn chuyến đi.");
      return;
    }

    setFlightListVisible(false);
    setRoundTripStep("depart");
    setSelectedDepartFlight(null);
    setSelectedReturnFlight(null);
  };

  const closeFareSelectionPage = () => {
    if (goBackNavigation()) {
      return;
    }

    setFareSelectionVisible(false);
    setSelectedFareOption(null);
    setFlightListVisible(true);
    setStatusMessage("Đã quay lại danh sách chuyến bay.");
  };

  const openTravelerInfoPage = () => {
    if (!selectedFareOption) {
      setStatusMessage("Vui lòng chọn loại vé để tiếp tục.");
      return;
    }

    pushBackAction(() => {
      setTravelerInfoVisible(false);
      setFareSelectionVisible(true);
      setTravelerStep("list");
    });
    setFareSelectionVisible(false);
    setTravelerInfoVisible(true);
  };

  const closeTravelerInfoPage = () => {
    if (goBackNavigation()) {
      return;
    }

    if (travelerStep === "gender" || travelerStep === "country") {
      setTravelerStep("form");
      return;
    }
    if (travelerStep === "form") {
      setTravelerStep("list");
      return;
    }
    setTravelerInfoVisible(false);
    setTravelerStep("list");
    setFareSelectionVisible(true);
    setStatusMessage("Đã quay lại chọn hạng vé.");
  };

  const openBookingInfoModal = () => {
    pushBackAction(() => {
      setBookingInfoVisible(false);
      setTravelerInfoVisible(true);
    });
    setBookingInfoTab("flight");
    setBookingInfoVisible(true);
  };

  const closeBookingInfoModal = () => {
    if (goBackNavigation()) {
      return;
    }

    setBookingInfoVisible(false);
  };

  const backToTravelerFromBooking = () => {
    if (goBackNavigation()) {
      return;
    }

    setBookingInfoVisible(false);
    setTravelerInfoVisible(true);
  };

  const handleTravelerContinue = () => {
    if (!authenticatedUser) {
      setAuthRequiredVisible(true);
      setStatusMessage("Vui lòng đăng nhập để tiếp tục đặt vé.");
      return;
    }

    const primaryForm = passengerForms[0] || {};
    if (!primaryForm.lastName?.trim() || !primaryForm.firstName?.trim()) {
      setTravelerStep("form");
      setActivePassengerIndex(0);
      setStatusMessage("Vui lòng nhập đầy đủ họ và tên hành khách chính.");
      return;
    }

    const hasContactInfo = Boolean(contactForm.fullName?.trim() && contactForm.phone?.trim());
    const hasValidPhone = isValidVNPhone(contactForm.phone.trim());

    if (!hasContactInfo || !hasValidPhone || !seatSelectionCompleted) {
      Alert.alert(
        "Thiếu thông tin",
        "Vui lòng điền đầy đủ Thông tin hành khách và Thông tin liên hệ trước khi tiếp tục!",
      );
      return;
    }

    setTravelerInfoVisible(false);
    openBookingInfoModal();
  };

  const handleDiscoverSearch = () => {
    pushBackAction(() => {
      setDiscoverSearchSubmitted(false);
    });
    setSearch((current) => ({
      ...current,
      from: discoverFrom,
      to: discoverTo,
      departDate: discoverDateRange,
    }));
    setDiscoverSearchSubmitted(true);
    setStatusMessage("Đã tìm nguồn cảm hứng du lịch.");
  };

  const openDiscoverDatePicker = () => {
    openDateModal("departDate");
  };

  const quickDiscoverRoute = (toCity) => {
    setDiscoverTo(toCity);
    setDiscoverSearchSubmitted(true);
  };

  const handleDiscoverInputBlur = () => {
    setTimeout(() => {
      setDiscoverFocusedField(null);
    }, 120);
  };

  const selectDiscoverSuggestion = (value) => {
    if (discoverFocusedField === "from") {
      setDiscoverFrom(value);
    }

    if (discoverFocusedField === "to") {
      setDiscoverTo(value);
    }

    setDiscoverFocusedField(null);
  };

  const handleDiscoverBack = () => {
    if (goBackNavigation()) {
      return;
    }

    setDiscoverSearchSubmitted(false);
    setActiveBottomTab("search");
  };

  const closeAuthRequiredModal = () => {
    setAuthRequiredVisible(false);
    setResumeBookingAfterLogin(false);
  };

  const openLoginFromAuthRequired = () => {
    setAuthRequiredVisible(false);
    setResumeBookingAfterLogin(true);
    setTravelerInfoVisible(false);
    openAuthModal("login");
  };

  const openContactForm = () => {
    pushBackAction(() => {
      setContactFormVisible(false);
    });
    setContactFormVisible(true);
  };

  const closeContactForm = () => {
    if (goBackNavigation()) {
      return;
    }

    setContactFormVisible(false);
  };

  const openMenuDrawer = () => {
    pushBackAction(() => {
      setMenuDrawerVisible(false);
    });
    setMenuDrawerVisible(true);
  };

  const closeMenuDrawer = () => {
    if (goBackNavigation()) {
      return;
    }

    setMenuDrawerVisible(false);
  };

  const openSettingsPage = () => {
    pushBackAction(() => {
      setSettingsVisible(false);
    });
    setSettingsVisible(true);
  };

  const closeSettingsPage = () => {
    if (goBackNavigation()) {
      return;
    }

    setSettingsVisible(false);
  };

  const logoutAccount = () => {
    setAuthenticatedUser(null);
    setContactForm({ fullName: "", countryCode: "+84", phone: "", email: "" });
    clearBackStack();
    setMenuDrawerVisible(false);
    setSettingsVisible(false);
    setStatusMessage("Đã đăng xuất khỏi tài khoản hiện tại.");
  };

  const openLanguagePicker = () => {
    pushBackAction(() => {
      setLanguagePickerVisible(false);
    });
    setLanguagePickerVisible(true);
  };

  const closeLanguagePicker = () => {
    if (goBackNavigation()) {
      return;
    }

    setLanguagePickerVisible(false);
  };

  const selectLanguageOption = (code, label) => {
    setSelectedLanguage(code);
    navigationBackStackRef.current.pop();
    setLanguagePickerVisible(false);
    setStatusMessage(`Đã đổi ngôn ngữ: ${label}.`);
  };

  const openAuthModal = (mode = "login") => {
    pushBackAction(() => {
      setAuthModalVisible(false);
      setResumeBookingAfterLogin(false);
      setAuthInlineError("");
    });
    setAuthMode(mode);
    setAuthInlineError("");
    setAuthModalVisible(true);
  };

  const closeAuthModal = () => {
    if (goBackNavigation()) {
      return;
    }

    setAuthModalVisible(false);
    setResumeBookingAfterLogin(false);
    setAuthInlineError("");
  };

  const submitAuthForm = () => {
    if (!isAuthSubmitEnabled) {
      return;
    }

    setAuthInlineError("");

    const normalizedName = authName.trim();
    const normalizedPhone = authPhone.trim();
    const existingAccount = registeredAccounts.find(
      (account) => account.phone === normalizedPhone,
    );

    if (isLoginMode) {
      if (!existingAccount) {
        setAuthInlineError("Tài khoản chưa đăng ký. Vui lòng đăng ký trước.");
        setStatusMessage(
          `Số (+84) ${normalizedPhone} chưa đăng ký. Vui lòng đăng ký trước khi đăng nhập.`,
        );
        return;
      }

      setAuthenticatedUser(existingAccount);
      setContactForm((current) => ({
        ...current,
        fullName: existingAccount.name || current.fullName,
        phone: existingAccount.phone || current.phone,
      }));
      navigationBackStackRef.current.pop();
      setAuthModalVisible(false);
      // Hiện prompt FaceID nếu account này chưa được bật và chưa bị bỏ qua
      if (!isFaceIdEnabledForPhone(existingAccount.phone) && faceIdPromptDismissedPhone !== existingAccount.phone) {
        biometricService.isAvailable().then((ok) => {
          if (ok) setShowFaceIdPrompt(true);
        });
      }
      return;
    }

    const nextAccount = {
      name: normalizedName || `Khách ${normalizedPhone}`,
      phone: normalizedPhone,
    };

    setRegisteredAccounts((current) => {
      if (existingAccount) {
        return current.map((account) =>
          account.phone === normalizedPhone ? nextAccount : account,
        );
      }
      return [...current, nextAccount];
    });

    // After registering, keep account saved but do not auto-login.
    setStatusMessage(
      existingAccount
        ? `Đã cập nhật tài khoản (+84) ${normalizedPhone}. Vui lòng đăng nhập.`
        : `Đăng ký thành công! Vui lòng đăng nhập bằng số (+84) ${normalizedPhone}.`,
    );
    // Pre-fill login phone and show login modal
    setAuthPhone(normalizedPhone);
    setAuthName("");
    setAuthMode("login");
    setAuthModalVisible(true);
  };

  const updateContactFormField = (key, value) => {
    setContactForm((current) => ({ ...current, [key]: value }));
  };

  const saveContactForm = () => {
    if (!contactForm.fullName?.trim()) {
      setStatusMessage("Vui lòng nhập họ và tên người liên hệ.");
      return;
    }
    if (!contactForm.phone?.trim() || !isValidVNPhone(contactForm.phone.trim())) {
      setStatusMessage("Số điện thoại không hợp lệ. Vui lòng nhập đúng định dạng (VD: 0912345678).");
      return;
    }
    // persist contact info
    AsyncStorage.setItem('contactForm', JSON.stringify(contactForm)).catch(() => {});
    navigationBackStackRef.current.pop();
    setContactFormVisible(false);
    setStatusMessage("Đã lưu thông tin liên hệ.");
  };

  const openSeatForm = () => {
    pushBackAction(() => {
      setSeatFormVisible(false);
      setTravelerInfoVisible(true);
    });
    setDraftSeatSelection(confirmedSeatSelection);
    setActiveSeatLeg("depart");
    setTravelerInfoVisible(false);
    setSeatFormVisible(true);
  };

  const closeSeatForm = () => {
    setSeatFormVisible(false);
    setTravelerInfoVisible(true);
  };

  const openAdultPassengerForm = (index = 0) => {
    setActivePassengerIndex(index);
    setTravelerStep("form");
  };

  const closeAdultPassengerForm = () => {
    setTravelerStep("list");
  };

  const formatBirthday = (raw) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    let out = '';
    if (digits.length > 0) out = digits.slice(0, 2);
    if (digits.length > 2) out += '/' + digits.slice(2, 4);
    if (digits.length > 4) out += '/' + digits.slice(4, 8);
    return out;
  };

  const updateAdultFormField = (key, rawValue) => {
    const value = key === 'birthday' ? formatBirthday(rawValue) : rawValue;
    setPassengerForms((current) => {
      const arr = [...current];
      const prev = arr[activePassengerIndex] || {};
      arr[activePassengerIndex] = { ...prev, [key]: value };

      // When birthday complete (10 chars DD/MM/YYYY), validate age vs passenger type
      if (key === 'birthday' && value.length === 10) {
        const parts = value.split('/');
        if (parts.length === 3 && parts[2].length === 4) {
          const d = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          const y = parseInt(parts[2], 10);
          const now = new Date();
          const curYear = now.getFullYear();
          const dob = new Date(y, m, d);
          if (
            y >= curYear - 100 && dob <= now &&
            dob.getDate() === d && dob.getMonth() === m && dob.getFullYear() === y
          ) {
            let age = curYear - y;
            if (now.getMonth() < m || (now.getMonth() === m && now.getDate() < d)) age--;
            const expectedType = age >= 12 ? 'adult' : age >= 2 ? 'child' : 'infant';
            const actualType = activePassengerIndex < passengerCounts.adult ? 'adult' : 'child';
            if (expectedType !== actualType && expectedType !== 'infant') {
              setStatusMessage(
                `Tuổi hành khách (${age} tuổi) không khớp loại vé (${actualType === 'adult' ? 'Người lớn' : 'Trẻ em'}). Vui lòng kiểm tra lại.`
              );
            } else if (expectedType === 'infant') {
              setStatusMessage('Hành khách dưới 2 tuổi được tính là em bé (không có ghế riêng).');
            } else {
              setConfirmedPassengerTypes(prev => ({ ...prev, [activePassengerIndex]: expectedType }));
              setStatusMessage(`Đã xác nhận: ${expectedType === 'adult' ? 'Người lớn' : 'Trẻ em'} (${age} tuổi).`);
            }
          }
        }
      }
      return arr;
    });
    // persist immediately when nationality changes to avoid losing selection on navigation
    if (key === 'nationality') {
      setTimeout(() => {
        AsyncStorage.getItem('passengerForms').then((raw) => {
          try {
            const cur = raw ? JSON.parse(raw) : null;
            const arr = Array.isArray(cur) ? [...cur] : [];
            while (arr.length <= activePassengerIndex) arr.push({ gender: '', lastName: '', firstName: '', birthday: '', nationality: '', idNumber: '' });
            arr[activePassengerIndex] = { ...(arr[activePassengerIndex] || {}), nationality: value };
            AsyncStorage.setItem('passengerForms', JSON.stringify(arr)).catch(() => {});
          } catch (e) {}
        }).catch(() => {});
      }, 50);
    }
  };

  const openGenderPicker = () => {
    setTravelerStep("gender");
  };

  const closeGenderPicker = () => {
    setTravelerStep("form");
  };

  const selectGender = (value) => {
    updateAdultFormField("gender", value);
    setTravelerStep("form");
  };

  const openCountryPicker = () => {
    setCountryKeyword("");
    setTravelerStep("country");
  };

  const closeCountryPicker = () => {
    setTravelerStep("form");
  };

  const selectCountry = (value) => {
    updateAdultFormField("nationality", value);
    setTravelerStep("form");
  };

  const selectExtraBaggage = (kg) => {
    setSelectedExtraBaggageKg(kg);
    const selected = baggageAddOnOptions.find((item) => item.kg === kg);
    setStatusMessage(
      `Đã chọn mua thêm ${kg} kg hành lý${selected?.fee ? `: +${selected.fee.toLocaleString("vi-VN")} VND` : " (miễn phí)"}.`,
    );
  };

  const selectSeat = (seatCode, cabin) => {
    if (unavailableSeatSet.has(seatCode)) return;
    const current = draftSeatSelection[activeSeatLeg] || [];
    if (current.includes(seatCode)) {
      setDraftSeatSelection((prev) => ({
        ...prev,
        [activeSeatLeg]: prev[activeSeatLeg].filter((s) => s !== seatCode),
      }));
      setStatusMessage(`Đã bỏ chọn ghế ${seatCode}.`);
    } else if (current.length >= selectablePassengerTotal) {
      setStatusMessage(`Đã chọn đủ ${selectablePassengerTotal} ghế. Bỏ chọn một ghế để thay đổi.`);
    } else {
      setDraftSeatSelection((prev) => ({
        ...prev,
        [activeSeatLeg]: [...(prev[activeSeatLeg] || []), seatCode],
      }));
      const legLabel = activeSeatLeg === "return" ? "về" : "đi";
      setStatusMessage(`Đã chọn ghế ${seatCode} (${cabin?.name || ''}) · chiều ${legLabel}.`);
    }
  };

  const saveSeatSelection = () => {
    const legSeats = draftSeatSelection[activeSeatLeg] || [];
    if (legSeats.length > 0 && legSeats.length < selectablePassengerTotal) {
      setStatusMessage(`Cần chọn đủ ${selectablePassengerTotal} ghế (đang chọn ${legSeats.length}). Bỏ chọn hết hoặc chọn thêm.`);
      return;
    }
    navigationBackStackRef.current.pop();
    setConfirmedSeatSelection(draftSeatSelection);
    setSeatFormVisible(false);
    setTravelerInfoVisible(true);
    const departStr = (draftSeatSelection.depart || []).join(', ') || '-';
    const returnStr = (draftSeatSelection.return || []).join(', ') || '-';
    setStatusMessage(
      isRoundTripSelected
        ? `Đã lưu ghế: đi ${departStr}, về ${returnStr}.`
        : (draftSeatSelection.depart?.length ?? 0) > 0
          ? `Đã lưu ghế ${departStr}.`
          : 'Đã lưu lựa chọn ghế mặc định.',
    );
  };

  const resetToHome = () => {
    clearBackStack();
    if (paymentCountdownRef.current) {
      clearInterval(paymentCountdownRef.current);
      paymentCountdownRef.current = null;
    }
    if (paymentTimerRef2.current) {
      clearInterval(paymentTimerRef2.current);
      paymentTimerRef2.current = null;
    }
    setPaymentQRVisible(false);
    setPaymentTimerExpired(false);
    setPaymentTimerSeconds(600);
    setBookingInfoVisible(false);
    setTravelerInfoVisible(false);
    setFareSelectionVisible(false);
    setFlightListVisible(false);
    setSeatFormVisible(false);
    setContactFormVisible(false);
    setPaymentSuccessVisible(false);
    setTravelerStep("list");
    setSelectedDepartFlight(null);
    setSelectedReturnFlight(null);
    setPassengerForms([{ gender: "", lastName: "", firstName: "", birthday: "", nationality: "", idNumber: "" }]);
    setSelectedFareOption({ fareLabel: "", optionType: "none", totalPrice: 0 });
    setConfirmedSeatSelection({ depart: [], return: [] });
  };

  const handlePayment = async () => {
    try {
      setStatusMessage("Đang xử lý đặt vé...");

      const primaryFlight = selectedLegFlights[0]?.flight;
      if (!primaryFlight) {
        setStatusMessage("Không tìm thấy thông tin chuyến bay.");
        return;
      }

      const primaryPassenger = passengerForms[0] || {};
      const passengerName =
        [primaryPassenger.lastName, primaryPassenger.firstName].filter(Boolean).join(" ") ||
        contactForm.fullName ||
        authenticatedUser?.name ||
        "Khách";

      // Tạo booking trên backend trước, rồi mới chuyển sang màn thanh toán
      const result = await createBooking({
        flightId:   primaryFlight.id ?? primaryFlight.flightId,
        customerName: passengerName,
        phone:      contactForm.phone,
        email:      contactForm.email || "",
        passengers: passengerCount,
        travelClass: selectedFareOption?.fareLabel || search?.classType || "Economy",
        note: `Ghế: ${(confirmedSeatSelection.depart || []).join(', ') || "-"}; Tổng: ${bookingTotalPrice}đ`,
        totalPrice: discountedBookingTotalPrice,
        promoCode: appliedPromoCode || null,
      });

      if (!result?.bookingCode) {
        setStatusMessage("Không thể tạo đặt vé. Vui lòng thử lại.");
        return;
      }

      const { bookingCode } = result;

      // Lưu lịch sử đặt vé cho ML gợi ý
      const histEntry = {
        fromCode:  primaryFlight.fromCode,
        toCode:    primaryFlight.toCode,
        airline:   primaryFlight.airline,
        price:     bookingTotalPrice,
        date:      new Date().toISOString(),
        classType: selectedFareOption?.fareLabel || search?.classType || "Economy",
      };
      setBookingHistory((prev) => [histEntry, ...prev].slice(0, 50));

      // Chuẩn bị booking object để pass vào ServicesHub (dùng extraBooking)
      const newBooking = {
        bookingCode,
        passenger:   passengerName,
        flightId:    String(primaryFlight.id ?? primaryFlight.flightId ?? ""),
        status:      "reserved",
        latestEvent: "Đặt vé thành công",
        reason:      "",
        totalPrice:  discountedBookingTotalPrice,
      };

      // Đóng các modal và chuyển sang màn thanh toán ServicesHub
      setBookingInfoVisible(false);
      setTravelerInfoVisible(false);
      setFareSelectionVisible(false);
      setPendingBookingCode(bookingCode);
      setPendingFlight(primaryFlight);
      setPendingBooking(newBooking);
      setActiveBottomTab("payment");
      setStatusMessage(`Đã tạo mã đặt vé ${bookingCode}. Vui lòng hoàn tất thanh toán.`);
    } catch (err) {
      setStatusMessage("Lỗi khi đặt vé: " + (err.message || "Vui lòng thử lại."));
    }
  };

  const handleFareOptionSelect = (fareLabel, optionType, totalPrice) => {
    setSelectedFareOption({ fareLabel, optionType, totalPrice });
    setStatusMessage(
      `Đã chọn ${fareLabel} - ${optionType === "with" ? "Có hành lý" : "Không hành lý"}: ${totalPrice.toLocaleString("vi-VN")} VND.`,
    );
  };

  const handleSelectFlightResult = (flight) => {
    // Chuyến bay phải cất cánh ít nhất 1 tiếng từ bây giờ
    if (flight.departureDate && flight.departureTime) {
      const depDt = new Date(`${flight.departureDate}T${flight.departureTime}:00`);
      if (!isNaN(depDt.getTime()) && depDt < new Date(Date.now() + 60 * 60 * 1000)) {
        setStatusMessage(`Chuyến bay ${flight.flightCode} khởi hành trong vòng 1 tiếng. Vui lòng chọn chuyến khác.`);
        return;
      }
    }
    if (isRoundTripFlow && roundTripStep === "depart") {
      setSelectedDepartFlight(flight);
      setRoundTripStep("return");

      const returnCriteria = {
        ...search,
        from: search.to,
        to: search.from,
        departDate: search.returnDate,
      };

      runFlightSearch(returnCriteria, true);
      setStatusMessage(
        `Đã chọn chuyến đi ${flight.flightCode}. Vui lòng chọn chuyến về.`,
      );
      return;
    }

    if (isRoundTripFlow && roundTripStep === "return") {
      setSelectedReturnFlight(flight);
      setFlightListVisible(false);
      setFareSelectionVisible(true);
      setStatusMessage(
        `Đã chọn khứ hồi: đi ${selectedDepartFlight?.flightCode || "-"}, về ${flight.flightCode}.`,
      );
      return;
    }

    setSelectedDepartFlight(flight);
    setSelectedReturnFlight(null);
    setFlightListVisible(false);
    setFareSelectionVisible(true);
    setStatusMessage(
      `Đã chọn ${flight.flightCode} - ${flight.fromCode} đến ${flight.toCode}`,
    );
  };

  const openBookingInputFromFlight = (flight) => {
    pushBackAction(() => {
      setTravelerInfoVisible(false);
      setFlightListVisible(true);
    });

    setSelectedDepartFlight(flight);
    setSelectedReturnFlight(null);
    setSelectedFareOption(farePackages[0] || selectedFareOption || null);
    setFareSelectionVisible(false);
    setFlightListVisible(false);
    setBookingInfoVisible(false);
    setTravelerStep("list");
    setTravelerInfoVisible(true);
    setStatusMessage(`Đã mở trang nhập thông tin đặt vé cho ${flight.flightCode}.`);
  };

  const toggleAirline = (airline) => {
    setSelectedAirlines((current) =>
      current.includes(airline)
        ? current.filter((item) => item !== airline)
        : [...current, airline],
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <View style={styles.contentWrap}>
        {SERVICE_SCREENS[activeBottomTab] ? (
          <View style={styles.servicesHostView}>
            <ServicesHub
              key={pendingBookingCode || "default"}
              initialScreen={SERVICE_SCREENS[activeBottomTab]}
              hideNavigation
              preloadedBookingCode={pendingBookingCode}
              extraBooking={pendingBooking}
              extraFlight={pendingFlight}
            />
            <Pressable
              style={styles.serviceMenuFab}
              onPress={openMenuDrawer}
            >
              <Text style={styles.serviceMenuFabText}>☰</Text>
            </Pressable>
          </View>
        ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.screen}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {activeBottomTab === "search" ? (
            <>
              <View style={styles.heroSection}>
                <View style={styles.heroDecorTop} />
                <View style={styles.heroDecorBottom} />
                <View style={styles.heroRow}>
                  <View style={styles.utilityBar}>
                    {authenticatedUser ? (
                      <Pressable
                        style={styles.utilityLoggedRow}
                        onPress={() =>
                          setStatusMessage(`Tài khoản đang đăng nhập: ${authDisplayName}.`)
                        }
                      >
                        <View style={styles.userDot}>
                          <Text style={styles.userDotIcon}>●</Text>
                        </View>
                        <Text numberOfLines={1} style={styles.utilityLoggedText}>
                          {authDisplayName}
                        </Text>
                      </Pressable>
                    ) : (
                      <View style={styles.utilityAuthRow}>
                        <View style={styles.userDot}>
                          <Text style={styles.userDotIcon}>●</Text>
                        </View>
                        <Pressable onPress={() => openAuthModal("register")}>
                          <Text style={styles.utilityText}>Đăng ký</Text>
                        </Pressable>
                        <Text style={styles.utilityAuthDivider}>|</Text>
                        <Pressable onPress={() => openAuthModal("login")}>
                          <Text style={styles.utilityText}>Đăng nhập</Text>
                        </Pressable>
                      </View>
                    )}

                    <Pressable
                      style={styles.languageButton}
                      onPress={openLanguagePicker}
                    >
                      <Text style={styles.languageText}>{selectedLanguage}</Text>
                      <Text style={styles.languageCaret}>▾</Text>
                    </Pressable>

                    <Pressable
                      style={styles.menuButton}
                      onPress={openMenuDrawer}
                    >
                      <Text style={styles.menuIcon}>☰</Text>
                    </Pressable>
                  </View>
                </View>

                <Text style={styles.heroTitle}>Tổng hợp ưu đãi bay</Text>
                <Text style={styles.heroSubtitle}>
                  Ghế săn deal hời, chốt ngay giá tốt
                </Text>

                <View style={styles.promoDots}>
                  {[0, 1, 2, 3, 4, 5].map((index) => (
                    <View
                      key={index}
                      style={[
                        styles.promoDot,
                        index === promoIndex && styles.promoDotActive,
                      ]}
                    />
                  ))}
                </View>

                <View style={styles.percentBubbleLeft}>
                  <Text style={styles.percentBubbleText}>%</Text>
                </View>
                <View style={styles.percentBubbleRight}>
                  <Text style={styles.percentBubbleText}>%</Text>
                </View>
              </View>

              {/* Promo apply area (only on payment) */}
              <View style={styles.payPromoSection}>
                <Text style={styles.payPromoLabel}>Mã có thể áp dụng</Text>
                <View style={styles.payPromoRow}>
                  <TextInput
                    style={styles.promoInput}
                    placeholder="Nhập mã hoặc chọn từ danh sách"
                    placeholderTextColor="#9ca3af"
                    value={promoInput}
                    onChangeText={setPromoInput}
                  />
                  <Pressable
                    style={[styles.promoApplyBtn, promoApplied && styles.promoApplyBtnSuccess]}
                    onPress={() => {
                      applyPromoByCode(promoInput);
                    }}
                  >
                    <Text style={[styles.promoApplyText, promoApplied && styles.promoApplyTextSuccess]}>
                      {promoApplied ? 'Đã áp' : 'Áp mã'}
                    </Text>
                  </Pressable>
                </View>

                {collectedPromoCodes.length > 0 && (
                  <View style={styles.payPromoChipsRow}>
                    {applicableCollectedPromos.map((promo) => (
                      <Pressable
                        key={`payp-${promo.code}`}
                        style={styles.promoChip}
                        onPress={() => {
                          applyPromoByCode(promo.code);
                        }}
                      >
                        <Text style={styles.promoChipText}>{promo.code}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.searchCard}>
                <View style={styles.tabRow}>
                  {tabs.map((tab, index) => (
                    <Pressable
                      key={tab}
                      style={styles.tabItem}
                      onPress={() => setActiveTab(index)}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          activeTab === index && styles.tabTextActive,
                        ]}
                      >
                        {tab}
                      </Text>
                      {activeTab === index ? (
                        <View style={styles.tabUnderline} />
                      ) : null}
                    </Pressable>
                  ))}
                </View>

                <View style={styles.fieldGroup}>
                  <SearchField
                    label=""
                    icon="✈"
                    value={search.from}
                    placeholder="TP HCM (SGN)"
                    returnKeyType="search"
                    onFocus={() => setFocusedField("from")}
                    onBlur={() => handleInputBlur("from")}
                    onSubmitEditing={handleSearch}
                    onChangeText={(value) =>
                      setSearch((current) => ({ ...current, from: value }))
                    }
                  />

                  <View style={styles.swapButtonWrap}>
                    <Pressable
                      onPress={handleSwapRoute}
                      style={styles.swapButton}
                      hitSlop={8}
                    >
                      <Text style={styles.swapButtonText}>⇅</Text>
                    </Pressable>
                  </View>

                  <SearchField
                    label=""
                    icon="🛬"
                    value={search.to}
                    placeholder="Đà Nẵng (DAD)"
                    returnKeyType="search"
                    onFocus={() => setFocusedField("to")}
                    onBlur={() => handleInputBlur("to")}
                    onSubmitEditing={handleSearch}
                    onChangeText={(value) =>
                      setSearch((current) => ({ ...current, to: value }))
                    }
                  />

                  {focusedField ? (
                    <View style={styles.inputQuickPanel}>
                      {routeQuickSuggestions.length > 0 ? (
                        <>
                          <Text style={styles.inputQuickSectionTitle}>
                            Tuyến nhanh
                          </Text>
                          {routeQuickSuggestions.map((preset) => (
                            <Pressable
                              key={`route-${preset.id}`}
                              style={styles.inputQuickItem}
                              onPress={() => applyRouteQuickSuggestion(preset)}
                            >
                              <Text style={styles.inputQuickItemTitle}>
                                {preset.title}
                              </Text>
                              <Text style={styles.inputQuickItemSub}>
                                {preset.from} → {preset.to}

                              </Text>
                            </Pressable>
                          ))}
                        </>
                      ) : null}

                      {locationQuickSuggestions.length > 0 ? (
                        <>
                          <Text style={styles.inputQuickSectionTitle}>
                            Gợi ý địa điểm
                          </Text>
                          {locationQuickSuggestions.map((option) => (
                            <Pressable
                              key={`place-${option}`}
                              style={styles.inputQuickItem}
                              onPress={() => applyLocationQuickSuggestion(option)}
                            >
                              <Text style={styles.inputQuickItemTitle}>
                                {option}
                              </Text>
                            </Pressable>
                          ))}
                        </>
                      ) : null}

                      {routeQuickSuggestions.length === 0 &&
                      locationQuickSuggestions.length === 0 ? (
                        <Text style={styles.inputQuickEmptyText}>
                          Không có gợi ý nhanh phù hợp.
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                <View style={styles.dateRow}>
                  <Pressable
                    style={styles.flexOne}
                    onPress={() => openDateModal("departDate")}
                  >
                    <DateField
                      label={getWeekdayShortLabel(search.departDate)}
                      icon="📅"
                      value={search.departDate}
                    />
                  </Pressable>

                  {activeTab === 1 ? (
                    <Pressable
                      style={styles.flexOne}
                      onPress={() => openDateModal("returnDate")}
                    >
                      <DateField
                        label={getWeekdayShortLabel(search.returnDate)}
                        icon="📅"
                        value={search.returnDate}
                      />
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.tripRow}>
                  <Pressable onPress={openPassengerModal}>
                    <CounterCell icon="👤" value={passengerCounts.adult} />
                  </Pressable>
                  <Pressable onPress={openPassengerModal}>
                    <CounterCell icon="👥" value={passengerCounts.child} />
                  </Pressable>
                  <Pressable onPress={openPassengerModal}>
                    <CounterCell icon="◌" value={passengerCounts.infant} />
                  </Pressable>
                  <Pressable style={styles.classCell} onPress={openClassModal}>
                    <Text style={styles.classIcon}>🛋</Text>
                    <Text numberOfLines={1} style={styles.classText}>
                      {search.classType}
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={handleSearch}
                  style={({ pressed }) => [
                    styles.searchButton,
                    pressed && styles.searchButtonPressed,
                  ]}
                >
                  {loading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.searchButtonText}>Tìm kiếm</Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionIcon}>⟲</Text>
                  <Text style={styles.sectionTitle}>Tìm kiếm gần đây</Text>
                </View>
                <Pressable onPress={() => setRecentSearches([])}>
                  <Text style={styles.clearText}>XÓA TẤT CẢ</Text>
                </Pressable>
              </View>

              {recentSearches.length === 0 ? (
                <View style={styles.emptyRecentCard}>
                  <Text style={styles.emptyRecentText}>
                    Chưa có lịch sử tìm kiếm.
                  </Text>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.recentScrollContent}
                >
                  {recentSearches.map((item) => (
                    <Pressable
                      key={item.route}
                      style={styles.recentCard}
                      onPress={() => applyRecentSearch(item)}
                    >
                      <Text style={styles.recentRoute}>{item.route}</Text>
                      <Text style={styles.recentDetail}>{item.detail}</Text>
                      <View style={styles.recentFooter}>
                        <Text style={styles.recentMeta}>{item.meta}</Text>
                        <Pressable
                          style={styles.recentArrowButton}
                          onPress={() => applyRecentSearch(item)}
                        >
                          <Text style={styles.recentArrow}>›</Text>
                        </Pressable>
                      </View>
                      <View style={styles.priceHintBar}>
                        <Text style={styles.priceHintText}>
                          Nhấp vào để xem mức giá
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              <Text style={styles.giftTitle}>Quà Tặng Bạn Mới</Text>

              <View style={styles.offerCard}>
                <View style={styles.offerHeader}>
                  <View style={styles.offerIconBox}>
                    <Text style={styles.offerIcon}>✈</Text>
                  </View>
                  <View style={styles.offerHeaderText}>
                    <Text style={styles.offerTitle}>
                      {featuredPromo.title}
                    </Text>
                    <Text style={styles.offerSubtitle}>
                      {featuredPromo.note}
                    </Text>
                  </View>
                  <Text style={styles.offerInfo}>i</Text>
                </View>

                <View style={styles.offerPillRow}>
                  <Text style={styles.offerPillLabel}>Dành cho</Text>
                  <Text style={styles.offerPill}>✈</Text>
                  <Text style={styles.offerPill}>🏨</Text>
                  <Text style={styles.offerPill}>🚗</Text>
                  <Text style={styles.offerPill}>+1</Text>
                </View>

                <View style={styles.offerActions}>
                  <Pressable
                    style={styles.addButton}
                    onPress={() => {
                      setAddedOffer(true);
                      setStatusMessage("Đã thêm voucher vào ví ưu đãi.");
                    }}
                  >
                    <Text style={styles.addButtonText}>
                      {addedOffer ? "✓" : "+"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.receiveButton}
                    onPress={() => {
                      if (!collectedPromoCodes.includes(featuredPromo.code)) {
                        setCollectedPromoCodes((c) => [...c, featuredPromo.code]);
                        setStatusMessage(`Đã nhận mã ${featuredPromo.code} vào ví ưu đãi.`);
                      } else {
                        setStatusMessage(`Bạn đã có mã ${featuredPromo.code} trong ví.`);
                      }
                      setReceivedOffer(true);
                    }}
                  >
                    <Text
                      style={[
                        styles.receiveButtonText,
                        receivedOffer && styles.receiveButtonTextMuted,
                      ]}
                    >
                      Nhận
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.suggestionSection}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <Text style={styles.sectionIcon}>★</Text>
                    <Text style={styles.sectionTitle}>Chuyến bay gợi ý</Text>
                  </View>
                  <Text style={styles.seatsText}>{totalSeats} ghế</Text>
                </View>

                {mlSuggestions.length > 0 ? (
                  <SmartSuggestionsWidget
                    suggestions={mlSuggestions}
                    preferences={userPrefs}
                    onSelectFlight={(flight) => {
                      openBookingInputFromFlight(flight);
                    }}
                    onShowPrediction={(flight) => setPriceWidgetFlight(flight)}
                  />
                ) : (
                  suggestions.map((flight) => (
                    <SuggestionCard
                      key={flight.id}
                      flight={flight}
                      onPress={() => openBookingInputFromFlight(flight)}
                    />
                  ))
                )}
              </View>

              <View style={styles.statusCard}>
                <Text style={styles.statusText}>{statusMessage}</Text>
              </View>
            </>
          ) : (
            <View style={styles.discoverPage}>
              {!discoverSearchSubmitted ? (
                <>
                  <View style={styles.discoverTopBar}>
                    <Pressable style={styles.discoverTopIconBtn} onPress={handleDiscoverBack}>
                      <Text style={styles.discoverTopIcon}>←</Text>
                    </Pressable>
                    <Text style={styles.discoverTopTitle}>Chuyến bay</Text>
                    <View style={styles.discoverTopIconSpacer} />
                  </View>

                  <View style={styles.discoverHero}>
                    <Text style={styles.discoverHeroTitle}>
                      Bạn muốn tìm cảm hứng du lịch?
                    </Text>
                    <Text style={styles.discoverHeroText}>
                      Tìm chuyến bay đến bất kỳ nơi nào trên thế giới, vào bất kỳ thời gian nào trong năm - và tìm cảm hứng!
                    </Text>

                    <View style={styles.discoverCard}>
                      <View style={styles.discoverFieldRow}>
                        <Pressable
                          style={styles.discoverFieldHalf}
                          onPress={() => discoverFromInputRef.current?.focus()}
                        >
                          <Text style={styles.discoverFieldLabel}>Từ</Text>
                          <TextInput
                            ref={discoverFromInputRef}
                            value={discoverFrom}
                            onChangeText={setDiscoverFrom}
                            onFocus={() => setDiscoverFocusedField("from")}
                            onBlur={handleDiscoverInputBlur}
                            placeholder="TP HCM (SGN)"
                            placeholderTextColor="#9ca3af"
                            style={styles.discoverFieldInput}
                          />
                          {discoverFocusedField === "from" ? (
                            <View style={styles.discoverQuickList}>
                              {discoverFromSuggestions.map((item) => (
                                <Pressable
                                  key={`discover-from-${item}`}
                                  style={styles.discoverQuickItem}
                                  onPress={() => selectDiscoverSuggestion(item)}
                                >
                                  <Text style={styles.discoverQuickItemText}>{item}</Text>
                                </Pressable>
                              ))}
                            </View>
                          ) : null}
                        </Pressable>
                        <Pressable
                          style={styles.discoverFieldHalf}
                          onPress={openDiscoverDatePicker}
                        >
                          <Text style={styles.discoverFieldLabel}>Khoảng ngày</Text>
                          <View style={styles.discoverFieldBox}>
                            <Text style={styles.discoverFieldIcon}>📅</Text>
                            <Text style={styles.discoverFieldValue}>{discoverDateRange}</Text>
                          </View>
                        </Pressable>
                      </View>

                      <Pressable
                        style={styles.discoverSingleField}
                        onPress={() => discoverToInputRef.current?.focus()}
                      >
                        <Text style={styles.discoverFieldLabel}>Đến</Text>
                        <TextInput
                          ref={discoverToInputRef}
                          value={discoverTo}
                          onChangeText={setDiscoverTo}
                          onFocus={() => setDiscoverFocusedField("to")}
                          onBlur={handleDiscoverInputBlur}
                          placeholder="Đà Nẵng"
                          placeholderTextColor="#9ca3af"
                          style={styles.discoverFieldInput}
                        />
                        {discoverFocusedField === "to" ? (
                          <View style={styles.discoverQuickList}>
                            {discoverToSuggestions.map((item) => (
                              <Pressable
                                key={`discover-to-${item}`}
                                style={styles.discoverQuickItem}
                                onPress={() => selectDiscoverSuggestion(item)}
                              >
                                <Text style={styles.discoverQuickItemText}>{item}</Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null}
                      </Pressable>

                      <Pressable
                        style={styles.discoverSearchButton}
                        onPress={handleDiscoverSearch}
                      >
                        <Text style={styles.discoverSearchButtonText}>Tìm nguồn cảm hứng</Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              ) : (
                <ScrollView
                  style={styles.discoverResultsScroll}
                  contentContainerStyle={styles.discoverResultsContent}
                  showsVerticalScrollIndicator={false}
                >
                  <View style={styles.discoverResultsTopBar}>
                    <Pressable style={styles.discoverResultsBackBtn} onPress={() => setDiscoverSearchSubmitted(false)}>
                      <Text style={styles.discoverResultsBackIcon}>←</Text>
                    </Pressable>
                    <View style={styles.discoverResultsTitleWrap}>
                      <Text style={styles.discoverResultsTitle}>{discoverFrom} → {discoverTo}</Text>
                      <Text style={styles.discoverResultsSubtitle}>Khám phá chuyến bay theo cảm hứng du lịch</Text>
                    </View>
                    <View style={styles.discoverResultsMenuSpacer} />
                  </View>

                  <View style={styles.discoverFilterPanel}>
                    <View style={styles.discoverFilterRow}>
                      <View style={styles.discoverFilterHalf}>
                        <Text style={styles.discoverFilterLabel}>Khoảng ngày</Text>
                        <Pressable style={styles.discoverFilterBox} onPress={openDiscoverDatePicker}>
                          <Text style={styles.discoverFilterBoxText}>{discoverDateRange}</Text>
                          <Text style={styles.discoverFilterChevron}>⌄</Text>
                        </Pressable>
                      </View>
                      <View style={styles.discoverFilterHalf}>
                        <Text style={styles.discoverFilterLabel}>Loại chuyến đi</Text>
                        <Pressable style={styles.discoverFilterBox} onPress={handleDiscoverSearch}>
                          <Text style={styles.discoverFilterBoxText}>Khứ hồi</Text>
                          <Text style={styles.discoverFilterChevron}>⌄</Text>
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.discoverChipRow}>
                      <Pressable style={styles.discoverSortChip}>
                        <Text style={styles.discoverSortChipText}>Sắp xếp</Text>
                        <Text style={styles.discoverSortChipIcon}>⇅</Text>
                      </Pressable>
                      <Pressable style={styles.discoverLocationChip}>
                        <Text style={styles.discoverLocationChipText}>{discoverTo}</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.discoverBannerCard}>
                    <View style={styles.discoverBannerOverlay} />
                    <Text style={styles.discoverBannerCity}>{discoverTo}</Text>
                    <Text style={styles.discoverBannerSub}>
                      Bãi biển Mỹ Khê, Cầu Rồng, Sơn Trà
                    </Text>
                  </View>

                  {discoverInspirationItems.map((item) => (
                    <Pressable
                      key={item.id}
                      style={styles.discoverResultCard}
                      onPress={() => {
                        setSearch((current) => ({
                          ...current,
                          from: discoverFrom,
                          to: item.city,
                          departDate: discoverDateRange,
                        }));
                        setActiveBottomTab("search");
                      }}
                    >
                      <View style={styles.discoverResultLeft}>
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.discoverResultRoute}>{discoverFrom} → {item.city}</Text>
                        <Text style={styles.discoverResultDay}>{item.dayText}</Text>
                        <Text numberOfLines={2} ellipsizeMode="tail" style={styles.discoverResultMeta}>{item.subtitle}</Text>
                      </View>
                      <View style={styles.discoverResultRight}>
                        <Text style={styles.discoverResultLabel}>Khứ hồi từ</Text>
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.discoverResultPrice}>{item.price}</Text>
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.discoverResultAction}>Tìm chuyến bay ›</Text>
                      </View>
                    </Pressable>
                  ))}

                  <View style={styles.discoverMapButton}>
                    <Text style={styles.discoverMapButtonText}>Khám phá trên bản đồ</Text>
                    <Text style={styles.discoverMapIcon}>◎</Text>
                  </View>
                </ScrollView>
              )}
            </View>
          )}
        </ScrollView>
        )}

        <Pressable style={styles.chatFab} onPress={() => setChatVisible(true)}>
          <Text style={styles.chatFabIcon}>💬</Text>
        </Pressable>

        <View style={styles.bottomNav}>
          <Pressable
            style={
              activeBottomTab === "search"
                ? styles.bottomNavItemActive
                : styles.bottomNavItem
            }
            onPress={() => {
              setPendingBookingCode("");
              setPendingBooking(null);
              setPendingFlight(null);
              setActiveBottomTab("search");
              if (search.from.trim() && search.to.trim()) {
                runFlightSearch(search, true);
                setFlightListVisible(true);
              }
            }}
          >
            <Text
              style={
                activeBottomTab === "search"
                  ? styles.bottomNavIconActive
                  : styles.bottomNavIcon
              }
            >
              ⌕
            </Text>
            <Text
              style={
                activeBottomTab === "search"
                  ? styles.bottomNavLabelActive
                  : styles.bottomNavLabel
              }
            >
              Tìm kiếm
            </Text>
          </Pressable>
        </View>

        <Modal
          transparent
          visible={menuDrawerVisible}
          animationType="slide"
          onRequestClose={closeMenuDrawer}
        >
          <View style={styles.menuDrawerOverlay}>
            <Pressable style={styles.menuDrawerBackdrop} onPress={closeMenuDrawer} />

            <View style={styles.menuDrawerPanel}>
              <Pressable
                style={styles.menuDrawerAuthRow}
                onPress={() => {
                  if (authenticatedUser) {
                    setStatusMessage(`Tài khoản đang đăng nhập: ${authDisplayName}.`);
                    closeMenuDrawer();
                    return;
                  }
                  closeMenuDrawer();
                  openAuthModal("login");
                }}
              >
                <View style={styles.menuDrawerAuthIconWrap}>
                  <Text style={styles.menuDrawerAuthIcon}>●</Text>
                </View>
                <Text numberOfLines={1} style={styles.menuDrawerAuthText}>
                  {authenticatedUser ? `Xin chào, ${authDisplayName}` : "Đăng ký/Đăng nhập"}
                </Text>
              </Pressable>

              <ScrollView
                style={styles.menuDrawerListScroll}
                contentContainerStyle={styles.menuDrawerListContent}
                showsVerticalScrollIndicator={false}
              >
                {menuDrawerItems.map((item) => (
                  <Pressable
                    key={item.id}
                    style={styles.menuDrawerItemRow}
                    onPress={() => {
                      if (item.id === "settings") {
                        closeMenuDrawer();
                        openSettingsPage();
                        return;
                      }
                      if (SERVICE_SCREENS[item.id]) {
                        setActiveBottomTab(item.id);
                      } else {
                        setPendingBookingCode("");
                        setPendingBooking(null);
                        setPendingFlight(null);
                        setActiveBottomTab("search");
                      }
                      setStatusMessage(`Đã chọn ${item.label}.`);
                      closeMenuDrawer();
                    }}
                  >
                    <View style={styles.menuDrawerItemLeft}>
                      <Text style={styles.menuDrawerItemIcon}>{item.icon}</Text>
                      <Text style={styles.menuDrawerItemLabel}>{item.label}</Text>
                    </View>
                    {item.hasArrow ? (
                      <Text style={styles.menuDrawerItemArrow}>›</Text>
                    ) : null}
                  </Pressable>
                ))}

                {authenticatedUser ? (
                  <Pressable style={styles.menuDrawerItemRow} onPress={logoutAccount}>
                    <View style={styles.menuDrawerItemLeft}>
                      <Text style={styles.menuDrawerItemIcon}>⎋</Text>
                      <Text style={styles.menuDrawerItemLabel}>Đăng xuất</Text>
                    </View>
                  </Pressable>
                ) : null}
              </ScrollView>

              <View style={styles.menuDrawerAccentWrap}>
                <View style={styles.menuDrawerAccentGreen} />
                <View style={styles.menuDrawerAccentYellow} />
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={authModalVisible}
          animationType="slide"
          onRequestClose={closeAuthModal}
        >
          <SafeAreaView style={styles.authSafeArea}>
            <StatusBar barStyle="light-content" />

            <View style={styles.authHeader}>
              <Pressable style={styles.authHeaderBtn} onPress={closeAuthModal}>
                <Text style={styles.authHeaderBtnText}>←</Text>
              </Pressable>
              <Text style={styles.authHeaderTitle}>
                {isLoginMode ? "ĐĂNG NHẬP" : "ĐĂNG KÝ"}
              </Text>
              <Pressable
                style={styles.authHeaderBtn}
                onPress={() => {
                  closeAuthModal();
                  openMenuDrawer();
                }}
              >
                <Text style={styles.authHeaderBtnText}>☰</Text>
              </Pressable>
            </View>

            <View style={styles.authCloudArea}>
              <View style={styles.authCloudA} />
              <View style={styles.authCloudB} />
              <View style={styles.authCloudC} />

              <ScrollView
                style={styles.authScroll}
                contentContainerStyle={styles.authContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.authFormTitle}>
                  {isLoginMode ? "Đăng nhập" : "Đăng ký"}
                </Text>

                {!isLoginMode ? (
                  <TextInput
                    value={authName}
                    onChangeText={setAuthName}
                    placeholder="Họ và tên"
                    placeholderTextColor="#9ca3af"
                    style={styles.authNameInput}
                  />
                ) : null}

                <View style={styles.authPhoneRow}>
                  <Pressable
                    style={styles.authCodeBox}
                    onPress={() => setStatusMessage("Đang chọn mã quốc gia.")}
                  >
                    <Text style={styles.authCodeText}>(+84)</Text>
                    <Text style={styles.authCodeCaret}>▾</Text>
                  </Pressable>
                  <TextInput
                    value={authPhone}
                    onChangeText={(text) => setAuthPhone(text.replace(/\D/g, "").slice(0, 10))}
                    placeholder="Số điện thoại (VD: 0912345678)"
                    placeholderTextColor="#e11d48"
                    keyboardType="phone-pad"
                    maxLength={10}
                    style={[
                      styles.authPhoneInput,
                      authPhone.trim().length > 0 && !isValidVNPhone(authPhone.trim()) && styles.authPhoneInputWarning,
                    ]}
                  />
                </View>

                {authPhone.trim().length > 0 && !isValidVNPhone(authPhone.trim()) ? (
                  <Text style={styles.authRequiredText}>Số điện thoại không hợp lệ (VD: 0912345678)</Text>
                ) : !isAuthSubmitEnabled ? (
                  <Text style={styles.authRequiredText}>Thông tin bắt buộc</Text>
                ) : (
                  <View style={styles.authRequiredSpacer} />
                )}

                {authInlineError ? (
                  <Text style={styles.authInlineErrorText}>{authInlineError}</Text>
                ) : null}

                <Pressable
                  style={[
                    styles.authSubmitBtn,
                    !isAuthSubmitEnabled && styles.authSubmitBtnDisabled,
                  ]}
                  disabled={!isAuthSubmitEnabled}
                  onPress={submitAuthForm}
                >
                  <Text
                    style={[
                      styles.authSubmitText,
                      !isAuthSubmitEnabled && styles.authSubmitTextDisabled,
                    ]}
                  >
                    {isLoginMode ? "Đăng nhập" : "Đăng ký"}
                  </Text>
                </Pressable>

                {isLoginMode && biometricAvailable ? (
                  <View style={styles.faceShortcutWrap}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.faceIdMiniButton,
                        isFaceIdEnabledForPhone(authPhone.trim()) && styles.faceIdMiniButtonActive,
                        pressed && styles.faceIdMiniButtonPressed,
                      ]}
                      android_ripple={{ color: "rgba(15,52,96,0.12)" }}
                      onPress={() => {
                        if (isFaceIdEnabledForPhone(authPhone.trim())) {
                          setAuthModalVisible(false);
                          setFaceAuthMode("login");
                          setFaceAuthVisible(true);
                        } else {
                          setShowFaceIdPrompt(true);
                        }
                      }}
                    >
                      <View style={[styles.faceIdMiniIconBox, isFaceIdEnabledForPhone(authPhone.trim()) && styles.faceIdMiniIconBoxActive]}>
                        <FaceIdGlyph active={isFaceIdEnabledForPhone(authPhone.trim())} compact size={0.82} />
                      </View>
                    </Pressable>
                  </View>
                ) : null}

                <View style={styles.authSwitchRow}>
                  <Text style={styles.authSwitchLabel}>
                    {isLoginMode ? "Bạn chưa có tài khoản? " : "Bạn đã có tài khoản? "}
                  </Text>
                  <Pressable
                    onPress={() => setAuthMode((current) => (current === "login" ? "register" : "login"))}
                  >
                    <Text style={styles.authSwitchLink}>
                      {isLoginMode ? "Đăng ký ngay" : "Đăng nhập ngay"}
                    </Text>
                  </Pressable>
                </View>
              </ScrollView>
            </View>
          </SafeAreaView>
        </Modal>

        <Modal
          transparent
          visible={languagePickerVisible}
          animationType="fade"
          onRequestClose={closeLanguagePicker}
        >
          <View style={styles.languagePickerOverlay}>
            <Pressable style={styles.languagePickerBackdrop} onPress={closeLanguagePicker} />
            <View style={styles.languagePickerCard}>
              <Text style={styles.languagePickerTitle}>Chọn ngôn ngữ</Text>

              <Pressable
                style={styles.languagePickerItem}
                onPress={() => selectLanguageOption("VI", "Tiếng Việt")}
              >
                <Text style={styles.languagePickerItemText}>Tiếng Việt (VI)</Text>
                {selectedLanguage === "VI" ? (
                  <Text style={styles.languagePickerCheck}>✓</Text>
                ) : null}
              </Pressable>

              <Pressable
                style={styles.languagePickerItem}
                onPress={() => selectLanguageOption("EN", "English")}
              >
                <Text style={styles.languagePickerItemText}>English (EN)</Text>
                {selectedLanguage === "EN" ? (
                  <Text style={styles.languagePickerCheck}>✓</Text>
                ) : null}
              </Pressable>
            </View>
          </View>
        </Modal>

        <Modal
          visible={flightListVisible}
          animationType="slide"
          onRequestClose={closeFlightListPage}
        >
          <SafeAreaView style={styles.flightListPageSafeArea}>
            <StatusBar barStyle="light-content" />
            <View style={styles.flightListHeader}>
              <Pressable
                onPress={closeFlightListPage}
                style={styles.flightListBackButton}
              >
                <Text style={styles.flightListBackText}>←</Text>
              </Pressable>
              <View style={styles.flightListHeaderTextWrap}>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightListRouteText}>
                  {listFrom} → {listTo}
                </Text>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightListMetaText}>
                  {getWeekdayShortLabel(listDate)}, {listDate} · {search.passengers} khách · {search.classType}
                  {isRoundTripFlow
                    ? roundTripStep === "depart"
                      ? " · Chọn chuyến đi"
                      : " · Chọn chuyến về"
                    : ""}
                </Text>
              </View>
            </View>

            <ScrollView
              style={styles.flightListPageScroll}
              contentContainerStyle={styles.flightListPageContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.resultSection}>
                <View style={styles.resultDateHeaderWrap}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.resultDateStrip}
                  >
                    {(() => {
                      const activeTabId = dateLabelToIso(listDate);
                      const tabPrices = resultDateTabs.filter(t => t.lowestPrice).map(t => t.lowestPrice);
                      const minTabPrice = tabPrices.length ? Math.min(...tabPrices) : 0;
                      const maxTabPrice = tabPrices.length ? Math.max(...tabPrices) : 1;
                      const tabPriceRange = maxTabPrice - minTabPrice || 1;
                      return resultDateTabs.map((item) => {
                        const isActive = item.id === activeTabId;
                        const barFill = item.lowestPrice
                          ? Math.max(0.15, (item.lowestPrice - minTabPrice) / tabPriceRange)
                          : 0;
                        return (
                          <Pressable
                            key={item.id}
                            style={[styles.resultDateItem, isActive && styles.resultDateItemActive]}
                            onPress={() => {
                              const [y, m, d] = item.id.split('-').map(Number);
                              const newLabel = buildDateLabel(d, m, y);
                              const updatedSearch = showingReturnStep
                                ? { ...search, returnDate: newLabel }
                                : { ...search, departDate: newLabel };
                              setSearch(updatedSearch);
                              runFlightSearch(updatedSearch, true);
                            }}
                          >
                            <Text style={styles.resultDateDay}>{item.weekday}</Text>
                            <Text style={styles.resultDateLabel}>{item.label}</Text>
                            <Text style={[styles.resultDatePrice, !item.lowestPrice && { color: '#94a3b8' }]}>
                              {item.lowestPrice
                                ? `${item.lowestPrice.toLocaleString("vi-VN")}đ`
                                : "—"}
                            </Text>
                            {tabPrices.length > 0 && (
                              <View style={styles.resultDateBarTrack}>
                                <View
                                  style={[
                                    styles.resultDateBarFill,
                                    { width: `${Math.round(barFill * 100)}%`, backgroundColor: isActive ? '#ffffff' : '#1d4ed8' },
                                  ]}
                                />
                              </View>
                            )}
                          </Pressable>
                        );
                      });
                    })()}
                  </ScrollView>
                  <Pressable
                    style={styles.resultCalendarButton}
                    onPress={() =>
                      openDateModal(showingReturnStep ? "returnDate" : "departDate")
                    }
                  >
                    <Text style={styles.resultCalendarButtonText}>📅</Text>
                  </Pressable>
                </View>

                {/* ── Sort row ── */}
                <View style={styles.resultSortOnlyBar}>
                  <Pressable
                    onPress={() => setSortMode((c) => c === "lowest" ? "highest" : "lowest")}
                    style={styles.resultSortWrap}
                  >
                    <Text style={styles.resultSortText}>{sortLabel}</Text>
                    <Text style={styles.resultSortArrow}>{sortMode === "lowest" ? "⌄" : "⌃"}</Text>
                  </Pressable>
                  {(selectedAirlines.length > 0 || promoOnly || selectedPriceMax > 0) && (
                    <Pressable
                      style={styles.inlineResetBtn}
                      onPress={() => { setSelectedAirlines([]); setPromoOnly(false); setSelectedPriceMax(0); }}
                    >
                      <Text style={styles.inlineResetText}>✕ Xóa lọc</Text>
                    </Pressable>
                  )}
                </View>

                {/* ── Price chips ── */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.resultChipRow}>
                  {[
                    { key: 0, label: "Tất cả giá" },
                    { key: 1500000, label: "< 1.5 triệu" },
                    { key: 2000000, label: "< 2 triệu" },
                    { key: 3000000, label: "< 3 triệu" },
                  ].map((item) => {
                    const active = selectedPriceMax === item.key && !(item.key === 0 && selectedPriceMax === 0 && false);
                    const isActive = item.key === 0 ? selectedPriceMax === 0 : selectedPriceMax === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        style={[styles.resultChip, isActive && styles.resultChipActive]}
                        onPress={() => setSelectedPriceMax(item.key)}
                      >
                        <Text style={[styles.resultChipText, isActive && styles.resultChipTextActive]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* ── Airline + promo chips ── */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.resultChipRow}>
                  {airlinePriceOptions.map((item) => {
                    const active = selectedAirlines.includes(item.airline);
                    return (
                      <Pressable
                        key={item.airline}
                        style={[styles.resultChip, active && styles.resultChipActive]}
                        onPress={() => toggleAirline(item.airline)}
                      >
                        <Text style={[styles.resultChipText, active && styles.resultChipTextActive]}>
                          {item.airline}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    style={[styles.resultChip, promoOnly && styles.resultChipActive]}
                    onPress={() => setPromoOnly((c) => !c)}
                  >
                    <Text style={[styles.resultChipText, promoOnly && styles.resultChipTextActive]}>
                      Ưu đãi
                    </Text>
                  </Pressable>
                </ScrollView>

                {!hasSearched || filteredResults.length === 0 ? (
                  <View style={styles.emptyRecentCard}>
                    <Text style={styles.emptyRecentText}>
                      Không có chuyến bay phù hợp điều kiện bạn chọn.
                    </Text>
                  </View>
                ) : (
                  filteredResults.map((flight, index) => (
                    <Pressable key={`${flight.id}-${flight.flightCode}-${flight.departureTime}`} onPress={() => handleSelectFlightResult(flight)}>
                      <FlightResultCard flight={flight} highlight={index === 0} />
                    </Pressable>
                  ))
                )}
              </View>

              <View style={styles.statusCard}>
                <Text style={styles.statusText}>{statusMessage}</Text>
              </View>
            </ScrollView>

            {/* ── Footer: single price forecast button ── */}
            <View style={styles.flightListForecastFooter}>
              <Pressable
                style={styles.flightListForecastBtn}
                onPress={() => setAirlineForecastVisible(true)}
              >
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.flightListForecastBtnText}>📊 Dự đoán giá theo hãng & thời gian</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Modal>

        <Modal
          visible={fareSelectionVisible}
          animationType="slide"
          onRequestClose={closeFareSelectionPage}
        >
          <SafeAreaView style={styles.farePageSafeArea}>
            <StatusBar barStyle="dark-content" />

            <View style={styles.farePageHeader}>
              <Pressable
                onPress={closeFareSelectionPage}
                style={styles.farePageBackButton}
              >
                <Text style={styles.farePageBackText}>←</Text>
              </Pressable>
              <View style={styles.farePageHeaderTextWrap}>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.farePageRouteText}>
                  {activeTab === 1 ? `${search.from} ⇄ ${search.to}` : `${search.from} → ${search.to}`}
                </Text>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.farePageMetaText}>
                  {selectedLegFlights.length === 2 ? "Khứ hồi" : "Một chiều"} · {search.passengers} khách
                </Text>
              </View>
            </View>

            <ScrollView
              style={styles.farePageScroll}
              contentContainerStyle={styles.farePageContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.journeySummaryCard}>
                {selectedLegFlights.map((item) => {
                  const stopText = getStopText(item.flight.stops);
                  const dateLabel = formatIsoDateToLabel(item.flight.departureDate);
                  const departureDate = new Date(
                    `${item.flight.departureDate}T${item.flight.departureTime}:00`,
                  );
                  const arrivalDate = new Date(
                    `${item.flight.departureDate}T${item.flight.arrivalTime}:00`,
                  );
                  if (arrivalDate < departureDate) {
                    arrivalDate.setDate(arrivalDate.getDate() + 1);
                  }
                  const durationMinutes = Math.max(
                    0,
                    Math.round((arrivalDate.getTime() - departureDate.getTime()) / 60000),
                  );
                  const durationHour = Math.floor(durationMinutes / 60);
                  const durationMinute = durationMinutes % 60;
                  const durationText = `${durationHour}h\u00A0${String(durationMinute).padStart(2, "0")}m`;

                  return (
                    <View key={item.id} style={styles.journeySegmentBlock}>
                      <View style={styles.journeySegmentTopRow}>
                        <Text style={styles.journeySegmentChip}>{item.label}</Text>
                        <Text style={styles.journeySegmentDate}>{dateLabel}</Text>
                        <Text style={styles.journeySegmentDivider}>|</Text>
                        <Text style={styles.journeySegmentMetaTop}>{durationText}</Text>
                        <Text style={styles.journeySegmentDivider}>|</Text>
                        <Text style={styles.journeySegmentStop}>{stopText}</Text>
                      </View>

                      <View style={styles.journeyTimelineRow}>
                        <View style={styles.journeyTimelineTimeCol}>
                          <Text numberOfLines={1} style={styles.journeyTimelineTime}>
                            {item.flight.departureTime}
                          </Text>
                          <Text numberOfLines={1} style={styles.journeyTimelineTime}>
                            {item.flight.arrivalTime}
                          </Text>
                        </View>

                        <View style={styles.journeyTimelineBarCol}>
                          <View style={styles.journeyTimelineDotTop} />
                          <View style={styles.journeyTimelineLine} />
                          <View style={styles.journeyTimelineDotBottom} />
                        </View>

                        <View style={styles.journeyTimelineCityCol}>
                          <View style={styles.journeyTimelineCityRow}>
                            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyTimelineCityName}>{item.flight.fromCity}</Text>
                            <Text style={styles.journeyTimelineCityCode}>{item.flight.fromCode}</Text>
                          </View>

                          <View style={styles.journeyTimelineAirlineRowMiddle}>
                            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyAirlineText}>{item.flight.airline}</Text>
                            <Text style={styles.journeyAirlineDivider}>|</Text>
                            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyAirlineClass}>{search.classType}</Text>
                            <Text style={styles.journeyAirlineDivider}>|</Text>
                            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyAirlineCode}>{item.flight.flightCode}</Text>
                          </View>

                          <View style={styles.journeyTimelineCityRowBottom}>
                            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyTimelineCityNameDestination}>{item.flight.toCity}</Text>
                            <Text style={styles.journeyTimelineCityCode}>{item.flight.toCode}</Text>
                          </View>
                        </View>
                      </View>

                      <Text style={styles.journeySegmentMeta}>
                        {item.flight.airline} · {item.flight.flightCode} · Giá cơ bản {item.flight.price.toLocaleString("vi-VN")} VND/khách
                      </Text>

                      <View style={styles.journeyTagRow}>
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyTagRed}>Ưu đãi mừng Đại Lễ</Text>
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.journeyTagBlue}>Mã Khuyến Mãi Mới 'TVLKBANMOI'</Text>
                        <Text style={styles.journeyTagMore}>+1</Text>
                      </View>
                    </View>
                  );
                })}
              </View>

              <Text style={styles.farePageSectionTitle}>Chọn loại vé và hành lý</Text>

              {farePackages.flatMap((pkg) => {
                const options = [
                  {
                    id: `${pkg.key}-none`,
                    fareLabel: pkg.label,
                    optionType: "none",
                    title: pkg.label,
                    pricePerPassenger: pkg.noBaggagePrice,
                    totalPrice: pkg.noBaggagePrice * passengerCount,
                    checkedBaggageKg: 0,
                  },
                  {
                    id: `${pkg.key}-with`,
                    fareLabel: pkg.label,
                    optionType: "with",
                    title: `${pkg.label} | Hành lý+`,
                    pricePerPassenger: pkg.withBaggagePrice,
                    totalPrice: pkg.withBaggagePrice * passengerCount,
                    checkedBaggageKg: pkg.baggageKg + 20,
                  },
                ];

                return options.map((option) => {
                  const selected =
                    selectedFareOption?.fareLabel === option.fareLabel &&
                    selectedFareOption?.optionType === option.optionType;

                  return (
                    <Pressable
                      key={option.id}
                      style={[styles.fareSampleCard, selected && styles.fareSampleCardSelected]}
                      onPress={() => handleFareOptionSelect(option.fareLabel, option.optionType, option.totalPrice)}
                    >
                      <View style={styles.fareSampleTopRow}>
                        <View style={styles.fareSampleHeaderWrap}>
                          <Text style={styles.fareSampleName}>{option.title}</Text>
                          <Text style={styles.fareSamplePrice}>
                            {option.pricePerPassenger.toLocaleString("vi-VN")} VND
                            <Text style={styles.fareSamplePriceUnit}>/khách</Text>
                          </Text>
                        </View>
                        <Pressable
                          style={[
                            styles.fareSamplePickButton,
                            selected && styles.fareSamplePickButtonActive,
                          ]}
                          onPress={() => {
                            handleFareOptionSelect(
                              option.fareLabel,
                              option.optionType,
                              option.totalPrice,
                            );
                          }}
                        >
                          <Text
                            style={[
                              styles.fareSamplePickButtonText,
                              selected && styles.fareSamplePickButtonTextActive,
                            ]}
                          >
                            {selected ? "Đã chọn" : "Chọn"}
                          </Text>
                        </Pressable>
                      </View>

                      <View style={styles.fareSampleFeatureList}>
                        <Text style={styles.fareSampleFeatureText}>
                          💼 Hành lý xách tay {pkg.carryOnKg} kg
                        </Text>
                        <Text style={styles.fareSampleFeatureText}>
                          🧳 Hành lý ký gửi {option.checkedBaggageKg} kg
                        </Text>
                        <Text style={styles.fareSampleFeatureText}>
                          📅 Phí đổi lịch bắt đầu từ {pkg.changeFeeFrom.toLocaleString("vi-VN")} VND
                        </Text>
                        <Text style={styles.fareSampleFeatureText}>
                          {pkg.supportRefund
                            ? `💱 Phí hoàn tiền bắt đầu từ ${pkg.refundFeeFrom.toLocaleString("vi-VN")} VND`
                            : "💱 Không áp dụng hoàn vé"}
                        </Text>
                        <Text style={styles.fareSampleFeatureText}>✅ Có thể cung cấp hóa đơn VAT</Text>
                      </View>

                      <Pressable
                        onPress={() =>
                          setStatusMessage(
                            `Chi tiết điều kiện vé ${option.title} đang được cập nhật.`,
                          )
                        }
                      >
                        <Text style={styles.fareSampleLearnMore}>Tìm hiểu thêm</Text>
                      </Pressable>
                    </Pressable>
                  );
                });
              })}
            </ScrollView>

            <View style={styles.farePageFooter}>
              <Text style={styles.farePageFooterPrice}>
                {selectedFareOption?.totalPrice
                  ? `${selectedFareOption.totalPrice.toLocaleString("vi-VN")} VND`
                  : `${selectedJourneyPricePerPassenger
                      .toLocaleString("vi-VN")} VND/khách`}
              </Text>
              <Pressable
                style={styles.fareContinueButton}
                onPress={openTravelerInfoPage}
              >
                <Text style={styles.fareContinueButtonText}>Tiếp tục</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Modal>

        <Modal
          visible={travelerInfoVisible}
          animationType="slide"
          onRequestClose={closeTravelerInfoPage}
        >
          <SafeAreaView style={styles.travelerPageSafeArea}>
            <StatusBar barStyle="light-content" />

            {travelerStep === "list" && <>
            <View style={styles.travelerTopHeader}>
              <View style={styles.travelerHeaderRow}>
                <Pressable onPress={closeTravelerInfoPage} style={styles.travelerBackBtn}>
                  <Text style={styles.travelerBackText}>←</Text>
                </Pressable>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerHeaderTitle}>Thêm thông tin hành khách</Text>
                <Text style={styles.travelerStepText}>1 - 2 - 3</Text>
              </View>
              <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerHeaderSub}>◌ Hãy hoàn tất đặt vé ngay!</Text>
            </View>

            <ScrollView
              style={styles.travelerPageScroll}
              contentContainerStyle={styles.travelerPageContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.travelerFlightCard}>
                {selectedLegFlights.map((item) => {
                  const departureDate = new Date(
                    `${item.flight.departureDate}T${item.flight.departureTime}:00`,
                  );
                  const arrivalDate = new Date(
                    `${item.flight.departureDate}T${item.flight.arrivalTime}:00`,
                  );
                  if (arrivalDate < departureDate) {
                    arrivalDate.setDate(arrivalDate.getDate() + 1);
                  }
                  const durationMinutes = Math.max(
                    0,
                    Math.round((arrivalDate.getTime() - departureDate.getTime()) / 60000),
                  );
                  const durationHour = Math.floor(durationMinutes / 60);
                  const durationMinute = durationMinutes % 60;
                  const dateLabel = formatIsoDateToLabel(item.flight.departureDate);

                  return (
                    <View key={`traveler-${item.id}`} style={styles.travelerFlightBlock}>
                      <View style={styles.travelerFlightTopRow}>
                        <Text style={styles.travelerTripChip}>{item.label}</Text>
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerDateText}>{dateLabel}</Text>
                      </View>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerRouteCodeText}>
                        {item.flight.fromCode} → {item.flight.toCode}
                      </Text>
                      <Text numberOfLines={2} ellipsizeMode="tail" style={styles.travelerTimeMetaText}>
                        {item.flight.departureTime} - {item.flight.arrivalTime} | {durationHour}h {String(durationMinute).padStart(2, "0")}m | {getStopText(item.flight.stops)}
                      </Text>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerFareMetaText}>
                        {item.flight.airline} · {selectedFareOption?.fareLabel || search.classType}
                      </Text>
                    </View>
                  );
                })}

                <View style={styles.travelerTagRow}>
                  <Text style={styles.travelerTagGreen}>Có áp dụng đổi lịch</Text>
                  <Text style={styles.travelerTagGray}>Không có thông tin hoàn vé</Text>
                </View>
              </View>

              <View style={styles.travelerSectionCard}>
                <Text style={styles.travelerSectionTitle}>Hành khách</Text>
                {selectablePassengerTotal >= 2 ? (
                  <View style={styles.travelerPassengerHintBanner}>
                    <Text style={styles.travelerPassengerHintIcon}>ℹ</Text>
                    <Text style={styles.travelerPassengerHintText}>
                      Chọn {passengerCounts.adult} Người lớn{passengerCounts.child > 0 ? `, ${passengerCounts.child} Trẻ em` : ""}
                    </Text>
                  </View>
                ) : null}

                {travelerItems.map((item) => {
                  const form = passengerForms[item.index] || {};
                  const isFilled = form.lastName?.trim() && form.firstName?.trim();
                  return (
                    <Pressable
                      key={item.id}
                      style={[styles.travelerPassengerItem, isFilled && styles.travelerPassengerItemFilled]}
                      onPress={() => openAdultPassengerForm(item.index)}
                    >
                      <View style={[styles.travelerPassengerCheckBox, isFilled && styles.travelerPassengerCheckBoxFilled]}>
                        {isFilled && <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>✓</Text>}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.travelerPassengerName, !isFilled && { color: "#6b7280" }]}>
                          {isFilled ? item.label : `${item.type === "adult" ? "Người lớn" : "Trẻ em"} ${item.index + 1} — Chưa nhập`}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          {confirmedPassengerTypes[item.index] ? (
                            <Text style={{ fontSize: 11, color: confirmedPassengerTypes[item.index] === 'adult' ? '#1d4ed8' : '#7c3aed', fontWeight: '600' }}>
                              ✓ {confirmedPassengerTypes[item.index] === 'adult' ? 'Người lớn' : 'Trẻ em'}
                            </Text>
                          ) : isFilled ? (
                            <Text style={{ fontSize: 11, color: '#6b7280' }}>
                              {item.type === 'adult' ? 'Người lớn' : 'Trẻ em'}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <View style={styles.travelerPassengerEditWrap}>
                        <Text style={styles.travelerPassengerEditText}>{isFilled ? "Sửa" : "Nhập"}</Text>
                        <Text style={styles.travelerPassengerEditIcon}>✎</Text>
                      </View>
                    </Pressable>
                  );
                })}

              </View>

              <Text style={styles.travelerStandaloneTitle}>Liên hệ <Text style={{ color: "#ef4444", fontSize: 14 }}>*</Text></Text>
              <View style={styles.travelerContactCard}>
                <View style={styles.travelerContactTopRow}>
                  <Text style={styles.travelerContactAvatar}>◉</Text>
                  <Text style={styles.travelerContactLogin}>
                    {authenticatedUser ? "Bạn đã đăng nhập" : "Thông tin liên hệ"}
                  </Text>
                </View>
                <Text style={styles.travelerContactHint}>Vé điện tử sẽ được gửi đến email bên dưới.</Text>
                {contactForm.fullName || contactForm.phone ? (
                  <Pressable hitSlop={20} style={styles.travelerContactFilledRow} onPress={openContactForm}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.travelerContactFilledName}>{contactForm.fullName || "—"}</Text>
                      <Text style={styles.travelerContactFilledMeta}>
                        {contactForm.countryCode} {contactForm.phone}{contactForm.email ? `  ·  ${contactForm.email}` : ""}
                      </Text>
                    </View>
                    <Text style={styles.travelerPassengerEditIcon}>✎</Text>
                  </Pressable>
                ) : (
                  <Pressable hitSlop={20} style={styles.travelerContactInputRow} onPress={openContactForm}>
                    <Text style={styles.travelerContactInputText}>Điền thông tin liên hệ <Text style={{ color: "#ef4444" }}>*</Text></Text>
                    <Text style={styles.travelerPassengerPlus}>⊕</Text>
                  </Pressable>
                )}
              </View>

              <Text style={styles.travelerStandaloneTitle}>Nhu yếu phẩm chuyến bay</Text>
              <View style={styles.travelerBaggageCard}>
                <View style={styles.travelerBaggageHeaderRow}>
                  <Text style={styles.travelerBaggageTitle}>🎒 Hành lý</Text>
                </View>
                <Text style={styles.travelerBaggageDesc}>
                  Bạn có thể mang {baseCheckedBaggageKg} kg kiện/khách. Cần mua thêm? Chạm tại đây.
                </Text>
                {isRoundTripSelected ? (
                  <>
                    <Text style={styles.travelerBaggageCurrentTitle}>Hạn mức hành lý hiện tại của bạn</Text>
                    <View style={styles.travelerBaggageRoundTripGrid}>
                      {selectedLegFlights.map((leg, index) => (
                        <View key={`bag-leg-${leg.id}`} style={styles.travelerBaggageLegCard}>
                          <Text style={styles.travelerBaggageLegRoute}>
                            {index + 1}. {leg.flight.fromCode} → {leg.flight.toCode}
                          </Text>
                          <Text style={styles.travelerBaggageLegMeta}>🧳 Khoang {selectedFarePackage.carryOnKg}kg/khách</Text>
                          <Text style={styles.travelerBaggageLegMeta}>🧰 {baseCheckedBaggageKg}kg/khách</Text>
                        </View>
                      ))}
                    </View>
                    <View style={styles.travelerBaggageRoundTripFooter}>
                      <Text style={styles.travelerSeatPriceText}>
                        Từ <Text style={styles.travelerSeatPriceValue}>266.000 VND</Text>
                      </Text>
                      <Pressable style={styles.travelerSeatPickBtn} onPress={() => setStatusMessage("Đang mở chọn hành lý nâng cao.") }>
                        <Text style={styles.travelerSeatPickText}>Chọn ›</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.travelerBaggageTripRow}>
                      <Text style={styles.travelerTripChip}>Chuyến đi</Text>
                      <Text style={styles.travelerBaggageRoute}>
                        {selectedLegFlights[0]?.flight.fromCode} → {selectedLegFlights[0]?.flight.toCode}
                      </Text>
                    </View>
                    <View style={styles.travelerBaggageAirlineRow}>
                      <Text style={styles.travelerAirlineLogoMark}>
                        {selectedLegFlights[0]?.flight.airline || "Hãng hàng không"}
                      </Text>
                      <Text style={styles.travelerBaggageDetailLink}>Chính sách hành lý áp dụng theo hạng vé đã chọn</Text>
                    </View>

                    <View style={styles.travelerBaggageDivider} />

                    <Text style={styles.travelerPassengerBaggageTitle}>
                      {[primaryPassengerForm.lastName, primaryPassengerForm.firstName].filter(Boolean).join(" ") || "Người lớn 1"}
                    </Text>
                    <View style={styles.travelerBaggageMetricRow}>
                      <Text style={styles.travelerBaggageMetricLabel}>🧳 hành lý xách tay</Text>
                      <Text style={styles.travelerBaggageMetricValue}>{selectedFarePackage.carryOnKg}kg</Text>
                    </View>
                    <View style={styles.travelerBaggageMetricRow}>
                      <Text style={styles.travelerBaggageMetricLabel}>🧰 Tổng hành lý ký gửi</Text>
                      <Text style={styles.travelerBaggageMetricValue}>
                        {totalCheckedBaggageKg} kg
                      </Text>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.travelerBaggageOptionRow}
                    >
                      {baggageAddOnOptions.map((option) => {
                        const active = selectedExtraBaggageKg === option.kg;
                        return (
                          <Pressable
                            key={`extra-${option.kg}`}
                            style={[
                              styles.travelerBaggageOptionChip,
                              active && styles.travelerBaggageOptionChipActive,
                            ]}
                            onPress={() => selectExtraBaggage(option.kg)}
                          >
                            <Text
                              style={[
                                styles.travelerBaggageOptionTop,
                                active && styles.travelerBaggageOptionTopActive,
                              ]}
                            >
                              +{option.kg} kg
                            </Text>
                            <Text
                              style={[
                                styles.travelerBaggageOptionBottom,
                                active && styles.travelerBaggageOptionBottomActive,
                              ]}
                            >
                              {option.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </>
                )}
              </View>

              <View style={styles.travelerSeatCard}>
                <View style={styles.travelerSeatTopRow}>
                  <Text style={styles.travelerSeatIcon}>💺</Text>
                  <Text style={styles.travelerSeatTitle}>Số ghế</Text>
                </View>
                <Text style={styles.travelerSeatDesc}>
                  Đảm bảo chỗ ngồi của bạn ngay bây giờ để đảm bảo rằng bạn không ngồi riêng với bạn bè/gia đình của mình.
                </Text>
                {seatSelectionCompleted ? (
                  <View style={[styles.travelerSeatBottomRow, styles.travelerSeatBottomRowSelected]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.travelerSeatSelectedText}>
                        {(confirmedSeatSelection.depart || []).map((s, i) => `${i + 1}.${s}`).join('  ') || 'Đã chọn ghế'}
                      </Text>
                      {selectedSeatFee > 0 && (
                        <Text style={{ fontSize: 12, color: '#15803d', marginTop: 2 }}>
                          +{selectedSeatFee.toLocaleString('vi-VN')} VND
                        </Text>
                      )}
                    </View>
                    <Pressable style={styles.travelerSeatPickBtn} onPress={openSeatForm}>
                      <Text style={styles.travelerSeatPickText}>Chỉnh sửa</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.travelerSeatBottomRow}>
                    <View>
                      <Text style={styles.travelerSeatPriceText}>
                        Từ <Text style={styles.travelerSeatPriceValue}>MIỄN PHÍ</Text>
                      </Text>
                      <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
                        Cần chọn {selectablePassengerTotal} ghế
                      </Text>
                    </View>
                    <Pressable style={styles.travelerSeatPickBtn} onPress={openSeatForm}>
                      <Text style={styles.travelerSeatPickText}>Chọn ›</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </ScrollView>

            <View style={styles.travelerBottomBar}>
              <View style={styles.travelerBottomInfo}>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerBottomLabel}>Tổng cộng ({selectablePassengerTotal} hành khách)</Text>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.travelerBottomPrice}>
                  {travelerTotalPrice.toLocaleString("vi-VN")} VND
                </Text>
              </View>
              {(() => {
                const primaryForm = passengerForms[0] || {};
                const isContactFilled = Boolean(contactForm.fullName?.trim() && contactForm.phone?.trim() && isValidVNPhone(contactForm.phone.trim()));
                const isPassengerFilled = Boolean(primaryForm.lastName?.trim() && primaryForm.firstName?.trim());
                const canContinue = isContactFilled && isPassengerFilled && seatSelectionCompleted;
                return (
                  <Pressable
                    style={[styles.travelerContinueBtn, !canContinue && styles.travelerContinueBtnDisabled]}
                    onPress={handleTravelerContinue}
                    disabled={!canContinue}
                  >
                    <Text style={styles.travelerContinueText}>Tiếp tục</Text>
                  </Pressable>
                );
              })()}
            </View>
            </>}
            {travelerStep === "form" && <>
            <View style={styles.adultFormHeader}>
              <Pressable onPress={closeAdultPassengerForm} style={styles.travelerBackBtn}>
                <Text style={styles.travelerBackText}>←</Text>
              </Pressable>
              <Text style={styles.adultFormTitle}>
                {activePassengerIndex < passengerCounts.adult
                  ? `Người lớn ${activePassengerIndex + 1}`
                  : `Trẻ em ${activePassengerIndex - passengerCounts.adult + 1}`}
              </Text>
              <View style={styles.travelerBackBtn} />
            </View>

            <ScrollView
              style={styles.adultFormScroll}
              contentContainerStyle={styles.adultFormContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.adultGuideCard}>
                <Text style={styles.adultGuideTitle}>Thông tin hành khách</Text>
                <Text style={styles.adultGuideText}>
                  · Vui lòng nhập tên bằng tiếng Anh không dấu (không có ký tự đặc biệt), chính xác như trên giấy tờ tùy thân.
                </Text>
                <Text style={styles.adultGuideText}>
                  · Đối với du lịch nước ngoài, hộ chiếu cần còn hiệu lực ít nhất 6 tháng sau ngày khởi hành.
                </Text>
              </View>

              <View style={styles.adultFieldBlock}>
                <Text style={styles.adultFieldLabel}>Giới tính</Text>
                <Pressable style={styles.adultSelectField} onPress={openGenderPicker}>
                  <View>
                    <Text
                      style={[
                        styles.adultSelectValue,
                        !(passengerForms[activePassengerIndex]?.gender) && styles.adultSelectValuePlaceholder,
                      ]}
                    >
                      {passengerForms[activePassengerIndex]?.gender || "Chọn giới tính"}
                    </Text>
                  </View>
                  <Text style={styles.adultSelectChevron}>⌄</Text>
                </Pressable>

                <Text style={styles.adultFieldLabel}>Họ <Text style={{ color: "#ef4444" }}>*</Text></Text>
                <TextInput
                  value={passengerForms[activePassengerIndex]?.lastName ?? ""}
                  onChangeText={(value) => updateAdultFormField("lastName", value)}
                  placeholder="VD: NGUYEN"
                  placeholderTextColor="#9ca3af"
                  autoCapitalize="characters"
                  style={[
                    styles.adultFieldInput,
                    !passengerForms[activePassengerIndex]?.lastName && styles.adultFieldInputRequired,
                  ]}
                />
                <Text style={styles.adultFieldHint}>Nhập chữ in hoa không dấu, như trên CMND</Text>

                <Text style={styles.adultFieldLabel}>Tên đệm và tên <Text style={{ color: "#ef4444" }}>*</Text></Text>
                <TextInput
                  value={passengerForms[activePassengerIndex]?.firstName ?? ""}
                  onChangeText={(value) => updateAdultFormField("firstName", value)}
                  placeholder="VD: VAN ANH"
                  placeholderTextColor="#9ca3af"
                  autoCapitalize="characters"
                  style={[
                    styles.adultFieldInput,
                    !passengerForms[activePassengerIndex]?.firstName && styles.adultFieldInputRequired,
                  ]}
                />
                <Text style={styles.adultFieldHint}>Nhập chữ in hoa không dấu, như trên CMND</Text>

                <Text style={styles.adultFieldLabel}>Ngày sinh</Text>
                <TextInput
                  value={passengerForms[activePassengerIndex]?.birthday ?? ""}
                  onChangeText={(value) => updateAdultFormField("birthday", value)}
                  placeholder="DD/MM/YYYY"
                  placeholderTextColor="#9ca3af"
                  keyboardType="numeric"
                  maxLength={10}
                  style={styles.adultFieldInput}
                />
                <Text style={styles.adultFieldHint}>
                  {activePassengerIndex < passengerCounts.adult
                    ? "Hành khách người lớn (từ 12 tuổi trở lên)"
                    : "Hành khách trẻ em (từ 2 đến dưới 12 tuổi)"}
                </Text>

                <Text style={styles.adultFieldLabel}>Quốc tịch</Text>
                <Pressable style={styles.adultSelectField} onPress={openCountryPicker}>
                  <View>
                    <Text
                      style={[
                        styles.adultSelectValue,
                        !(passengerForms[activePassengerIndex]?.nationality) && styles.adultSelectValuePlaceholder,
                      ]}
                    >
                      {passengerForms[activePassengerIndex]?.nationality || "Chọn quốc tịch"}
                    </Text>
                  </View>
                  <Text style={styles.adultSelectChevron}>⌄</Text>
                </Pressable>

                <Text style={styles.adultFieldLabel}>Số CMND/CCCD/Hộ chiếu</Text>
                <TextInput
                  value={passengerForms[activePassengerIndex]?.idNumber ?? ""}
                  onChangeText={(value) => updateAdultFormField("idNumber", value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="Nhập số CCCD (12 số)"
                  placeholderTextColor="#9ca3af"
                  keyboardType="numeric"
                  maxLength={12}
                  style={styles.adultFieldInput}
                />
                <Text style={styles.adultFieldHint}>
                  Đối với hành khách là trẻ em hoặc trẻ sơ sinh, vui lòng nhập giấy tờ tùy thân của người giám hộ đi cùng trẻ.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.adultFormBottomBar}>
              <Pressable
                style={styles.adultFormSaveBtn}
                onPress={() => {
                  const label = activePassengerIndex < passengerCounts.adult
                    ? `Người lớn ${activePassengerIndex + 1}`
                    : `Trẻ em ${activePassengerIndex - passengerCounts.adult + 1}`;
                  setStatusMessage(`Đã lưu thông tin hành khách ${label}.`);
                  closeAdultPassengerForm();
                }}
              >
                <Text style={styles.adultFormSaveText}>Lưu</Text>
              </Pressable>
            </View>
            </>}
            {travelerStep === "gender" && (
              <View style={styles.pickerOverlayInline}>
                <Pressable style={styles.pickerBackdrop} onPress={closeGenderPicker} />
                <View style={styles.genderSheet}>
                  <View style={styles.genderSheetHandle} />
                  <Text style={styles.genderSheetTitle}>Giới tính</Text>
                  {[
                    { label: "Nam", value: "Nam" },
                    { label: "Nữ", value: "Nữ" },
                  ].map((option) => {
                    const active = (passengerForms[activePassengerIndex]?.gender) === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        style={styles.genderOptionRow}
                        onPress={() => selectGender(option.value)}
                      >
                        <Text style={styles.genderOptionRadio}>{active ? "◉" : "◯"}</Text>
                        <Text style={styles.genderOptionText}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                  <Pressable style={styles.genderDoneButton} onPress={closeGenderPicker}>
                    <Text style={styles.genderDoneButtonText}>Hoàn tất</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {travelerStep === "country" && <>
              <View style={styles.countrySearchBarWrap}>
                <View style={styles.countrySearchInputWrap}>
                  <Text style={styles.countrySearchIcon}>⌕</Text>
                  <TextInput
                    value={countryKeyword}
                    onChangeText={setCountryKeyword}
                    placeholder="Nhập tên quốc gia"
                    placeholderTextColor="#9ca3af"
                    style={styles.countrySearchInput}
                  />
                </View>
                <Pressable onPress={closeCountryPicker}>
                  <Text style={styles.countryCancelText}>Hủy</Text>
                </Pressable>
              </View>
              <ScrollView
                style={styles.countryListScroll}
                contentContainerStyle={styles.countryListContent}
                showsVerticalScrollIndicator={false}
              >
                {filteredCountries.map((country) => (
                  <Pressable
                    key={country}
                    style={styles.countryItemRow}
                    onPress={() => selectCountry(country)}
                  >
                    <Text style={styles.countryItemText}>{country}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>}
          </SafeAreaView>
        </Modal>

        <Modal
          transparent
          visible={paymentSuccessVisible}
          animationType="fade"
          onRequestClose={() => {}}
        >
          <View style={styles.paySuccessOverlay}>
            <View style={styles.paySuccessCard}>
              <View style={styles.paySuccessIconCircle}>
                <Text style={styles.paySuccessIconText}>✓</Text>
              </View>
              <Text style={styles.paySuccessTitle}>Đặt vé thành công!</Text>
              <Text style={styles.paySuccessMessage}>
                Cảm ơn bạn đã đặt vé. Thông tin vé sẽ được gửi đến số điện thoại đã đăng ký.
              </Text>
              <Text style={styles.paySuccessCountdown}>
                Quay về trang chủ sau {paymentCountdown}s...
              </Text>
              <Pressable style={styles.paySuccessBtn} onPress={resetToHome}>
                <Text style={styles.paySuccessBtnText}>Về trang chủ ngay</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        <ChatWidget
          visible={chatVisible}
          onClose={() => setChatVisible(false)}
        />

        {/* ── FaceID prompt sau khi đăng nhập / đăng ký ── */}
        <Modal
          transparent
          visible={showFaceIdPrompt}
          animationType="fade"
          onRequestClose={() => setShowFaceIdPrompt(false)}
        >
          <View style={styles.facePromptOverlay}>
            <View style={styles.facePromptCard}>
              <View style={styles.facePromptHero}>
                <View style={styles.facePromptHeroIconWrap}>
                  <FaceIdGlyph active size={0.96} />
                </View>
                <Text style={styles.facePromptTitle}>Bạn có muốn kích hoạt Face ID cho các lần đăng nhập sau không?</Text>
                <Text style={styles.facePromptMsg}>
                  Hệ thống sẽ mở camera để quét và lưu dữ liệu khuôn mặt cục bộ trên thiết bị.
                  Từ lần sau bạn chỉ cần chạm vào biểu tượng khuôn mặt để đăng nhập nhanh hơn.
                </Text>
              </View>
              <View style={styles.facePromptBenefitRow}>
                <View style={styles.facePromptBenefitPill}><Text style={styles.facePromptBenefitText}>Quét 1 lần</Text></View>
                <View style={styles.facePromptBenefitPill}><Text style={styles.facePromptBenefitText}>Đăng nhập nhanh</Text></View>
                <View style={styles.facePromptBenefitPill}><Text style={styles.facePromptBenefitText}>Bật/tắt trong Cài đặt</Text></View>
              </View>
              <Pressable
                style={styles.facePromptBtnPrimary}
                onPress={() => {
                  setShowFaceIdPrompt(false);
                  setFaceAuthMode("register");
                  setFaceAuthVisible(true);
                }}
              >
                <Text style={styles.facePromptBtnPrimaryText}>Có, quét ngay</Text>
              </Pressable>
              <Pressable
                style={styles.facePromptBtnSecondary}
                onPress={() => {
                  if (authenticatedUser?.phone) {
                    setFaceIdPromptDismissedPhone(authenticatedUser.phone);
                  } else if (authPhone.trim()) {
                    setFaceIdPromptDismissedPhone(authPhone.trim());
                  }
                  setShowFaceIdPrompt(false);
                }}
              >
                <Text style={styles.facePromptBtnSecondaryText}>Không, để sau</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* ── Payment QR Modal (10-minute countdown) ── */}
        <Modal
          visible={paymentQRVisible}
          animationType="slide"
          onRequestClose={() => {
            if (paymentTimerRef2.current) clearInterval(paymentTimerRef2.current);
            setPaymentQRVisible(false);
            setPaymentSessionUrl('');
          }}
        >
          <SafeAreaView style={styles.payQRPage}>
            {/* Header */}
            <View style={styles.payQRHeader}>
              <Pressable
                style={styles.payQRBackBtn}
                onPress={() => {
                  if (paymentTimerRef2.current) clearInterval(paymentTimerRef2.current);
                  setPaymentQRVisible(false);
                  setPaymentSessionUrl('');
                }}
              >
                <Text style={styles.payQRBackTxt}>←</Text>
              </Pressable>
              <Text style={styles.payQRTitle}>Thanh toán chuyển khoản</Text>
              <View style={styles.payQRBackBtn} />
            </View>

            <ScrollView contentContainerStyle={styles.payQRContent}>
              {/* Timer */}
              <View style={[styles.payQRTimerRow, paymentTimerExpired && styles.payQRTimerRowExpired]}>
                <Text style={styles.payQRTimerLabel}>
                  {paymentTimerExpired ? 'Đã hết thời gian' : 'Thời gian còn lại'}
                </Text>
                <Text style={[styles.payQRTimerText, paymentTimerExpired && styles.payQRTimerTextExpired]}>
                  {String(Math.floor(paymentTimerSeconds / 60)).padStart(2, '0')}:{String(paymentTimerSeconds % 60).padStart(2, '0')}
                </Text>
              </View>

              {/* Amount summary */}
              <View style={styles.payQRAmountCard}>
                <Text style={styles.payQRAmountLabel}>Tổng phải trả</Text>
                <Text style={styles.payQRAmountValue}>{discountedBookingTotalPrice.toLocaleString('vi-VN')} VND</Text>
                <View style={styles.payQRBreakdown}>
                  <View style={styles.payQRBreakRow}>
                    <Text style={styles.payQRBreakLabel}>Giá vé ({passengerCount} khách)</Text>
                    <Text style={styles.payQRBreakValue}>{(selectedFareOption?.totalPrice || selectedJourneyPricePerPassenger).toLocaleString('vi-VN')} VND</Text>
                  </View>
                  {selectedSeatFee > 0 && (
                    <View style={styles.payQRBreakRow}>
                      <Text style={styles.payQRBreakLabel}>Phí chọn ghế</Text>
                      <Text style={styles.payQRBreakValue}>{selectedSeatFee.toLocaleString('vi-VN')} VND</Text>
                    </View>
                  )}
                  {selectedBaggageAddOn.fee > 0 && (
                    <View style={styles.payQRBreakRow}>
                      <Text style={styles.payQRBreakLabel}>Hành lý thêm</Text>
                      <Text style={styles.payQRBreakValue}>{selectedBaggageAddOn.fee.toLocaleString('vi-VN')} VND</Text>
                    </View>
                  )}
                  <View style={styles.payQRBreakRow}>
                    <Text style={styles.payQRBreakLabel}>Bảo hiểm du lịch</Text>
                    <Text style={styles.payQRBreakValue}>{insuranceFee.toLocaleString('vi-VN')} VND</Text>
                  </View>
                  <View style={styles.payQRBreakRow}>
                    <Text style={styles.payQRBreakLabel}>Tổng tiền</Text>
                    <Text style={styles.payQRBreakValue}>{bookingTotalPrice.toLocaleString('vi-VN')} VND</Text>
                  </View>
                  {promoApplied ? (
                    <View style={styles.payQRBreakRow}>
                      <Text style={styles.payQRBreakLabel}>Mã giảm giá {activePromoDetails?.code}</Text>
                      <Text style={styles.payQRBreakValue}>-{promoDiscountAmount.toLocaleString('vi-VN')} VND</Text>
                    </View>
                  ) : null}
                  <View style={[styles.payQRBreakRow, styles.payQRBreakTotalRow]}>
                    <Text style={styles.payQRBreakLabelTotal}>Tổng phải trả</Text>
                    <Text style={styles.payQRBreakValueTotal}>{discountedBookingTotalPrice.toLocaleString('vi-VN')} VND</Text>
                  </View>
                </View>
              </View>

              {/* QR Code section */}
              <View style={styles.payQRCodeSection}>
                <View style={[styles.payQRCodeWrap, paymentTimerExpired && styles.payQRCodeBlurred]}>
                  <QRCode
                    value={(() => {
                      if (paymentSessionUrl) return paymentSessionUrl;
                      const raw = buildVietQR(
                        '970422',
                        '0399399339',
                        discountedBookingTotalPrice,
                        `${[selectedDepartFlight?.flightCode, selectedReturnFlight?.flightCode].filter(Boolean).join('+')} ${contactForm.phone || authenticatedUser?.phone || ''}`.trim(),
                      );
                      const gatewayBase = API_BASE_URL && API_BASE_URL.includes(':3000') ? API_BASE_URL.replace(':3000', ':8787') : API_BASE_URL;
                      const booking = pendingBookingCode || (pendingBooking && pendingBooking.bookingCode) || '';
                      const amount = discountedBookingTotalPrice || '';
                      return /^https?:\/\//i.test(raw)
                        ? raw
                        : `${gatewayBase}/confirm?payload=${encodeURIComponent(raw)}&booking=${encodeURIComponent(booking)}&amount=${encodeURIComponent(amount)}`;
                    })()}
                    size={200}
                    color="#0f172a"
                    backgroundColor="#ffffff"
                  />
                    {paymentTimerExpired && (
                      <View style={styles.payQRExpiredOverlay}>
                        <Text style={styles.payQRExpiredIcon}>⏱</Text>
                        <Text style={styles.payQRExpiredText}>Đã quá thời gian thanh toán</Text>
                        <Pressable
                          style={styles.payQRRetryBtn}
                          onPress={() => {
                            setPaymentTimerExpired(false);
                            setPaymentTimerSeconds(600);
                            if (paymentTimerRef2.current) clearInterval(paymentTimerRef2.current);
                            let secs = 600;
                            paymentTimerRef2.current = setInterval(() => {
                              secs -= 1;
                              setPaymentTimerSeconds(secs);
                              if (secs <= 0) {
                                clearInterval(paymentTimerRef2.current);
                                paymentTimerRef2.current = null;
                                setPaymentTimerExpired(true);
                              }
                            }, 1000);
                          }}
                        >
                          <Text style={styles.payQRRetryTxt}>↺ Quay lại thanh toán</Text>
                        </Pressable>
                        <Pressable
                          style={styles.payQRCancelBtn}
                          onPress={() => {
                            setPaymentQRVisible(false);
                            resetToHome();
                          }}
                        >
                          <Text style={styles.payQRCancelTxt}>Hủy đặt vé</Text>
                        </Pressable>
                      </View>
                    )}
                </View>
                <Text style={styles.payQRHint}>Quét mã QR để chuyển khoản</Text>
                <Text style={styles.payQRBankInfo}>Ngân hàng: MB Bank · STK: 0399399339</Text>
                <Text style={styles.payQRBankInfo}>Nội dung: {[selectedDepartFlight?.flightCode, selectedReturnFlight?.flightCode].filter(Boolean).join('+')} {contactForm.phone || authenticatedUser?.phone || ''}</Text>
              </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {/* ── FaceAuthModal (native biometrics) ── */}
        <FaceAuthModal
          visible={faceAuthVisible}
          mode={faceAuthMode}
          account={
            faceAuthMode === "login"
              ? { phone: faceIdPhone }
              : authenticatedUser || { name: authName, phone: authPhone }
          }
          onSuccess={(phone) => {
            setFaceAuthVisible(false);
            if (faceAuthMode === "register") {
              setFaceIdEnabled(true);
              setFaceIdPhone(phone || authenticatedUser?.phone);
              setFaceIdPromptDismissedPhone(phone || authenticatedUser?.phone || null);
              setStatusMessage("Đã bật Face ID! Lần sau bấm icon khuôn mặt để đăng nhập.");
            } else if (faceAuthMode === "login") {
              // Tìm tài khoản theo phone đã lưu trong biometric
              biometricService.getStatus().then(({ phone: savedPhone }) => {
                const acct = registeredAccounts.find((a) => a.phone === savedPhone);
                if (acct) {
                  setAuthenticatedUser(acct);
                  setContactForm((c) => ({ ...c, fullName: acct.name || c.fullName, phone: acct.phone || c.phone }));
                  setAuthModalVisible(false);
                  setStatusMessage(`Xác minh thành công! Xin chào, ${acct.name}.`);
                } else {
                  setStatusMessage("Không tìm thấy tài khoản. Vui lòng đăng nhập bằng số điện thoại.");
                }
              });
            }
          }}
          onCancel={() => setFaceAuthVisible(false)}
        />

        {/* ── Settings modal ── */}
        <Modal
          visible={settingsVisible}
          animationType="slide"
          onRequestClose={closeSettingsPage}
        >
          <View style={styles.settingsPage}>
            <View style={styles.settingsHeader}>
              <Pressable style={styles.settingsHeaderBack} onPress={closeSettingsPage}>
                <Text style={styles.settingsHeaderBackText}>←</Text>
              </Pressable>
              <Text style={styles.settingsHeaderTitle}>Cài đặt</Text>
              <View style={styles.settingsHeaderBack} />
            </View>

            <ScrollView style={styles.settingsScroll} contentContainerStyle={styles.settingsContent}>
              {/* Bảo mật */}
              <Text style={styles.settingsSectionLabel}>Bảo mật & Xác thực</Text>

              <View style={styles.settingsCard}>
                <View style={styles.settingsRow}>
                  <View style={styles.settingsRowLeft}>
                    <View style={styles.settingsRowIconWrap}>
                      <FaceIdGlyph active={isFaceIdEnabledForPhone(authenticatedUser?.phone)} compact size={0.72} />
                    </View>
                    <View>
                      <Text style={styles.settingsRowTitle}>Đăng nhập bằng Face ID</Text>
                      <Text style={styles.settingsRowSub}>
                        {isFaceIdEnabledForPhone(authenticatedUser?.phone)
                          ? `Đang bật · Tài khoản: (+84) ${faceIdPhone}`
                          : biometricAvailable
                          ? "Chưa bật · Thiết bị hỗ trợ"
                          : "Thiết bị không hỗ trợ sinh trắc học"}
                      </Text>
                    </View>
                  </View>
                  {biometricAvailable && (
                    <Pressable
                      style={[
                        styles.settingsToggle,
                        isFaceIdEnabledForPhone(authenticatedUser?.phone) && styles.settingsToggleOn,
                      ]}
                      onPress={() => {
                        const isActiveForCurrentUser = isFaceIdEnabledForPhone(authenticatedUser?.phone);
                        if (isActiveForCurrentUser) {
                          biometricService.disable().then(() => {
                            setFaceIdEnabled(false);
                            setFaceIdPhone(null);
                            setStatusMessage("Đã tắt đăng nhập bằng Face ID.");
                          });
                        } else {
                          if (!authenticatedUser) {
                            closeSettingsPage();
                            setStatusMessage("Vui lòng đăng nhập trước khi bật Face ID.");
                            openAuthModal("login");
                            return;
                          }
                          setFaceAuthMode("register");
                          setFaceAuthVisible(true);
                        }
                      }}
                    >
                      <View
                        style={[
                          styles.settingsToggleThumb,
                          isFaceIdEnabledForPhone(authenticatedUser?.phone) && styles.settingsToggleThumbOn,
                        ]}
                      />
                    </Pressable>
                  )}
                </View>

                {isFaceIdEnabledForPhone(authenticatedUser?.phone) && (
                  <Pressable
                    style={styles.settingsDestructiveRow}
                    onPress={() => {
                      biometricService.disable().then(() => {
                        setFaceIdEnabled(false);
                        setFaceIdPhone(null);
                        setStatusMessage("Đã xóa đăng ký Face ID.");
                      });
                    }}
                  >
                    <Text style={styles.settingsDestructiveText}>Xóa đăng ký Face ID</Text>
                  </Pressable>
                )}
              </View>

              {/* Ngôn ngữ */}
              <Text style={styles.settingsSectionLabel}>Hiển thị</Text>
              <View style={styles.settingsCard}>
                <View style={styles.settingsRow}>
                  <View style={styles.settingsRowLeft}>
                    <Text style={styles.settingsRowIcon}>🌐</Text>
                    <View>
                      <Text style={styles.settingsRowTitle}>Ngôn ngữ</Text>
                      <Text style={styles.settingsRowSub}>Tiếng Việt</Text>
                    </View>
                  </View>
                  <Text style={styles.settingsRowArrow}>›</Text>
                </View>
              </View>

              {/* Tài khoản */}
              {authenticatedUser && (
                <>
                  <Text style={styles.settingsSectionLabel}>Tài khoản</Text>
                  <View style={styles.settingsCard}>
                    <View style={styles.settingsRow}>
                      <View style={styles.settingsRowLeft}>
                        <Text style={styles.settingsRowIcon}>👤</Text>
                        <View>
                          <Text style={styles.settingsRowTitle}>{authenticatedUser.name}</Text>
                          <Text style={styles.settingsRowSub}>(+84) {authenticatedUser.phone}</Text>
                        </View>
                      </View>
                    </View>
                    <Pressable
                      style={styles.settingsDestructiveRow}
                      onPress={() => {
                          setSettingsVisible(false);
                        logoutAccount();
                      }}
                    >
                      <Text style={styles.settingsDestructiveText}>Đăng xuất</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </Modal>

        {/* Promo Wallet Modal */}
        <Modal visible={promoWalletVisible} animationType="slide" onRequestClose={() => setPromoWalletVisible(false)}>
          <SafeAreaView style={styles.promoWalletPage}>
            <View style={styles.promoWalletHeader}>
              <Pressable onPress={() => setPromoWalletVisible(false)} style={styles.promoWalletBack}>
                <Text style={styles.promoWalletBackText}>←</Text>
              </Pressable>
              <Text style={styles.promoWalletTitle}>Ví mã giảm giá</Text>
              <View style={styles.promoWalletBack} />
            </View>
            <ScrollView contentContainerStyle={styles.promoWalletContent}>
              {collectedPromoCodes.length === 0 ? (
                <Text style={styles.promoWalletEmpty}>Bạn chưa có mã nào trong ví.</Text>
              ) : (
                collectedPromoCodes.map((c) => (
                  <View key={c} style={styles.promoWalletRow}>
                    <Text style={styles.promoWalletCode}>{c}</Text>
                    <View style={styles.promoWalletActions}>
                      <Pressable
                        style={styles.promoWalletUse}
                        onPress={() => {
                          // Prefill promo input but do not apply here — applying only allowed on payment screen
                          setPromoInput(c);
                          setPromoWalletVisible(false);
                          setStatusMessage(`Mã ${c} đã được chọn. Vui lòng áp mã trên trang thanh toán để kích hoạt.`);
                        }}
                      >
                        <Text style={styles.promoWalletUseText}>Chọn</Text>
                      </Pressable>
                      <Pressable
                        style={styles.promoWalletDelete}
                        onPress={() => {
                          setCollectedPromoCodes((prev) => prev.filter((x) => x !== c));
                        }}
                      >
                        <Text style={styles.promoWalletDeleteText}>Xóa</Text>
                      </Pressable>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {/* ── Airline Forecast Modal ── */}
        <Modal
          visible={airlineForecastVisible}
          animationType="slide"
          onRequestClose={() => setAirlineForecastVisible(false)}
        >
          <SafeAreaView style={styles.forecastSafe}>
            <StatusBar barStyle="light-content" />
            <View style={styles.forecastHeader}>
              <Pressable onPress={() => setAirlineForecastVisible(false)} style={styles.forecastBackBtn}>
                <Text style={styles.forecastBackTxt}>←</Text>
              </Pressable>
              <Text style={styles.forecastTitle}>Dự đoán giá theo hãng</Text>
              <View style={styles.forecastBackBtn} />
            </View>
            <ScrollView contentContainerStyle={styles.forecastContent} showsVerticalScrollIndicator={false}>
              <Text style={styles.forecastSubtitle}>
                {listFrom && listTo ? `${listFrom} → ${listTo}` : 'Tất cả tuyến'}
                {listDate ? ` · từ ${listDate}` : ''}
              </Text>
              {/* Per-airline cards */}
              {(() => {
                const airlineMap = {};
                (filteredResults.length > 0 ? filteredResults : featuredFlights).forEach((f) => {
                  if (!airlineMap[f.airline] || f.price < airlineMap[f.airline].price) {
                    airlineMap[f.airline] = f;
                  }
                });
                const airlines = Object.values(airlineMap);
                if (airlines.length === 0) {
                  return <Text style={styles.forecastEmpty}>Chưa có dữ liệu chuyến bay.</Text>;
                }
                const AIRLINE_COLORS = {
                  'Vietnam Airlines': '#1d4ed8',
                  'VietJet Air': '#ef4444',
                  'Bamboo Airways': '#16a34a',
                  'Vietravel Airlines': '#7c3aed',
                };
                return airlines.map((flight) => {
                  const pred = predictPrice({
                    fromCode: flight.fromCode || '',
                    toCode: flight.toCode || '',
                    airline: flight.airline || '',
                    departureDate: flight.departureDate || new Date().toISOString().split('T')[0],
                    daysBeforeDeparture: 14,
                    classType: 'economy',
                    currentPrice: flight.price || 0,
                  });
                  const pts = (pred?.predictedPrices || []).slice(0, 7);
                  const color = AIRLINE_COLORS[flight.airline] || '#374151';
                  const prices = pts.map((p) => p.price);
                  const maxP = Math.max(...prices, flight.price || 1);
                  const minP = Math.min(...prices, flight.price || 0);
                  const range = maxP - minP || 1;
                  const trendIcon = pred?.trend === 'rising' ? '⬆' : pred?.trend === 'falling' ? '⬇' : '→';
                  const trendColor = pred?.trend === 'rising' ? '#ef4444' : pred?.trend === 'falling' ? '#16a34a' : '#6b7280';
                  return (
                    <View key={flight.airline} style={styles.forecastCard}>
                      <View style={styles.forecastCardHeader}>
                        <View style={[styles.forecastAirlineDot, { backgroundColor: color }]} />
                        <Text style={styles.forecastAirlineName}>{flight.airline}</Text>
                        <Text style={[styles.forecastTrendBadge, { color: trendColor }]}>{trendIcon} {pred?.trend === 'rising' ? 'Tăng' : pred?.trend === 'falling' ? 'Giảm' : 'Ổn định'}</Text>
                      </View>
                      <Text style={styles.forecastCurrentPrice}>
                        Hiện tại: {(flight.price || 0).toLocaleString('vi-VN')} đ
                      </Text>
                      {/* 7-day bar sparkline */}
                      <View style={styles.forecastChartRow}>
                        {pts.map((pt, idx) => {
                          const barH = Math.max(4, Math.round(((pt.price - minP) / range) * 56));
                          const isMin = pt.price === Math.min(...prices);
                          return (
                            <View key={idx} style={styles.forecastBarWrap}>
                              <View style={[styles.forecastBar, { height: barH, backgroundColor: isMin ? '#16a34a' : color, opacity: 0.85 }]} />
                              <Text style={styles.forecastBarLabel}>
                                {new Date(pt.date).getDate()}/{new Date(pt.date).getMonth() + 1}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                      <Text style={styles.forecastBestTime}>
                        {pred?.recommendation || ''}
                      </Text>
                    </View>
                  );
                });
              })()}
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {priceWidgetFlight && (
          <PricePredictionWidget
            visible={!!priceWidgetFlight}
            flight={priceWidgetFlight}
            onClose={() => setPriceWidgetFlight(null)}
            onBook={() => {
              setPriceWidgetFlight(null);
              handleSelectFlightResult(priceWidgetFlight);
            }}
          />
        )}

        <Modal
          transparent
          visible={authRequiredVisible}
          animationType="fade"
          onRequestClose={closeAuthRequiredModal}
        >
          <View style={styles.authRequiredOverlay}>
            <Pressable style={styles.authRequiredBackdrop} onPress={closeAuthRequiredModal} />
            <View style={styles.authRequiredCard}>
              <Text style={styles.authRequiredTitle}>Thông báo</Text>
              <Text style={styles.authRequiredMessage}>
                Vui lòng đăng nhập để tiếp tục đặt vé.
              </Text>

              <View style={styles.authRequiredActionRow}>
                <Pressable
                  style={[styles.authRequiredBtn, styles.authRequiredBtnGhost]}
                  onPress={closeAuthRequiredModal}
                >
                  <Text style={styles.authRequiredBtnGhostText}>Để sau</Text>
                </Pressable>
                <Pressable
                  style={[styles.authRequiredBtn, styles.authRequiredBtnPrimary]}
                  onPress={openLoginFromAuthRequired}
                >
                  <Text style={styles.authRequiredBtnPrimaryText}>Đăng nhập ngay</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={contactFormVisible}
          animationType="slide"
          onRequestClose={closeContactForm}
        >
          <SafeAreaView style={styles.contactFormSafeArea}>
            <StatusBar barStyle="light-content" />

            <View style={styles.contactFormHeader}>
              <Pressable onPress={closeContactForm} style={styles.contactFormCloseBtn}>
                <Text style={styles.contactFormCloseText}>×</Text>
              </Pressable>
              <Text style={styles.contactFormHeaderTitle}>Thông tin liên hệ</Text>
              <View style={styles.contactFormCloseBtn} />
            </View>

            <ScrollView
              style={styles.contactFormScroll}
              contentContainerStyle={styles.contactFormContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.contactImportantCard}>
                <Text style={styles.contactImportantTitle}>Quan trọng</Text>
                <Text style={styles.contactImportantText}>
                  Người dưới đây sẽ nhận được vé điện tử và sẽ là người liên hệ liên quan đến bất kỳ yêu cầu hoàn tiền hoặc đổi lịch nào.
                </Text>

                <TextInput
                  value={contactForm.fullName}
                  onChangeText={(value) => updateContactFormField("fullName", value)}
                  placeholder="Họ tên"
                  placeholderTextColor="#c4c4c4"
                  style={styles.contactInput}
                />
                <Text style={styles.contactHintText}>
                  Người Việt: nhập Tên đệm + Tên chính + Họ. Người nước ngoài: nhập Tên + Họ.
                </Text>

                <Text style={styles.contactFieldLabel}>Mã quốc gia</Text>
                <View style={styles.contactPhoneRow}>
                  <TextInput
                    value={contactForm.countryCode}
                    onChangeText={(value) => updateContactFormField("countryCode", value)}
                    placeholder="+84"
                    placeholderTextColor="#111827"
                    style={[styles.contactInput, styles.contactInputCountryCode]}
                  />
                  <TextInput
                    value={contactForm.phone}
                    onChangeText={(value) => updateContactFormField("phone", value.replace(/\D/g, "").slice(0, 10))}
                    placeholder="Điện thoại di động (VD: 0912345678)"
                    placeholderTextColor="#c4c4c4"
                    keyboardType="phone-pad"
                    maxLength={10}
                    style={[
                      styles.contactInput,
                      styles.contactInputPhone,
                      contactForm.phone.length > 0 && !isValidVNPhone(contactForm.phone) && styles.contactInputError,
                    ]}
                  />
                </View>
                {contactForm.phone.length > 0 && !isValidVNPhone(contactForm.phone) ? (
                  <Text style={styles.contactErrorText}>Số điện thoại không hợp lệ (VD: 0912345678)</Text>
                ) : null}

                <TextInput
                  value={contactForm.email}
                  onChangeText={(value) => updateContactFormField("email", value)}
                  placeholder="Email"
                  placeholderTextColor="#c4c4c4"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.contactInput}
                />
                <Text style={styles.contactHintText}>VD: email@example.com</Text>
              </View>

              <Pressable style={styles.contactSaveButton} onPress={saveContactForm}>
                <Text style={styles.contactSaveButtonText}>Lưu</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {bookingInfoVisible ? (
        <Modal
          transparent
          visible
          animationType="none"
          onRequestClose={backToTravelerFromBooking}
        >
          <View style={styles.bookingOverlay}>
            <View style={styles.bookingSheet}>
              <View style={styles.bookingHandle} />
              <View style={styles.bookingHeaderRow}>
                <Text style={styles.bookingHeaderTitle}>Xác nhận & Đặt vé</Text>
                <Pressable style={styles.bookingCloseBtn} onPress={backToTravelerFromBooking}>
                  <Text style={styles.bookingCloseText}>×</Text>
                </Pressable>
              </View>

              <View style={styles.bookingTabsRow}>
                <Pressable
                  style={styles.bookingTabItem}
                  onPress={() => setBookingInfoTab("flight")}
                >
                  <Text
                    style={[
                      styles.bookingTabText,
                      bookingInfoTab === "flight" && styles.bookingTabTextActive,
                    ]}
                  >
                    Máy bay
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.bookingTabItem}
                  onPress={() => setBookingInfoTab("insurance")}
                >
                  <Text
                    style={[
                      styles.bookingTabText,
                      bookingInfoTab === "insurance" && styles.bookingTabTextActive,
                    ]}
                  >
                    Bảo hiểm
                  </Text>
                </Pressable>
              </View>
              <View style={styles.bookingTabUnderlineWrap}>
                <View
                  style={[
                    styles.bookingTabUnderline,
                    bookingInfoTab === "insurance" && styles.bookingTabUnderlineRight,
                  ]}
                />
              </View>

              <ScrollView
                style={styles.bookingScroll}
                contentContainerStyle={styles.bookingContent}
                showsVerticalScrollIndicator={false}
              >
                {bookingInfoTab === "flight" ? (
                  <>
                    {selectedLegFlights.map((leg) => {
                      const flight = leg.flight;
                      const dateLabel = formatIsoDateToLabel(flight.departureDate);
                      return (
                        <View key={`booking-${leg.id}`}>
                          <View style={styles.bookingSectionHeader}>
                            <Text style={styles.bookingSectionHeaderText}>{leg.label}</Text>
                          </View>

                          <View style={styles.bookingFlightTopRow}>
                            <Text style={styles.bookingFlightCodeText}>
                              {flight.airline} {flight.flightCode}
                            </Text>
                            <Text style={styles.bookingFlightClassText}>
                              {selectedFareOption?.fareLabel || search.classType}
                            </Text>
                          </View>

                          <View style={styles.bookingFlightTimelineWrap}>
                            <View style={styles.bookingTimelineItem}>
                              <Text style={styles.bookingAirportCodePill}>{flight.fromCode}</Text>
                              <View style={styles.bookingTimelineTextWrap}>
                                <Text style={styles.bookingAirportCity}>{flight.fromCity}</Text>
                                <Text style={styles.bookingAirportName}>Sân bay {flight.fromCity}</Text>
                              </View>
                              <View style={styles.bookingTimeWrap}>
                                <Text style={styles.bookingTimeText}>{flight.departureTime}</Text>
                                <Text style={styles.bookingDateText}>{dateLabel}</Text>
                              </View>
                            </View>

                            <View style={styles.bookingDurationRow}>
                              <Text style={styles.bookingDurationText}>
                                {(() => {
                                  const dep = new Date(`${flight.departureDate}T${flight.departureTime}:00`);
                                  const arr = new Date(`${flight.departureDate}T${flight.arrivalTime}:00`);
                                  if (arr < dep) arr.setDate(arr.getDate() + 1);
                                  const mins = Math.max(0, Math.round((arr - dep) / 60000));
                                  return `Thời gian bay: ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
                                })()}
                              </Text>
                            </View>

                            <View style={styles.bookingTimelineItem}>
                              <Text style={styles.bookingAirportCodePill}>{flight.toCode}</Text>
                              <View style={styles.bookingTimelineTextWrap}>
                                <Text style={styles.bookingAirportCity}>{flight.toCity}</Text>
                                <Text style={styles.bookingAirportName}>Sân bay {flight.toCity}</Text>
                              </View>
                              <View style={styles.bookingTimeWrap}>
                                <Text style={styles.bookingTimeText}>{flight.arrivalTime}</Text>
                                <Text style={styles.bookingDateText}>{dateLabel}</Text>
                              </View>
                            </View>
                          </View>
                        </View>
                      );
                    })}

                    <View style={styles.bookingSectionHeader}>
                      <Text style={styles.bookingSectionHeaderText}>Chính sách</Text>
                    </View>
                    <View style={styles.bookingPolicyRow}>
                      <Text style={styles.bookingPolicyOk}>Được hoàn vé</Text>
                      <Text style={styles.bookingPolicyLink}>CHI TIẾT</Text>
                    </View>
                    <View style={styles.bookingPolicyRow}>
                      <Text style={styles.bookingPolicyOk}>Có áp dụng đổi lịch</Text>
                      <Text style={styles.bookingPolicyLink}>CHI TIẾT</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.bookingSectionHeader}>
                      <Text style={styles.bookingSectionHeaderText}>Bảo hiểm</Text>
                    </View>
                    <View style={styles.bookingInsuranceCard}>
                      <Text style={styles.bookingInsuranceTitle}>Bảo hiểm du lịch toàn diện Chubb</Text>
                      <Text style={styles.bookingInsuranceDesc}>
                        Hỗ trợ chuyến đi trễ, hủy chuyến và tai nạn cá nhân.
                      </Text>
                      <Text style={styles.bookingInsurancePrice}>{insuranceFee.toLocaleString("vi-VN")} VND</Text>
                    </View>
                  </>
                )}

                <View style={styles.bookingSectionHeader}>
                  <Text style={styles.bookingSectionHeaderText}>Hành khách</Text>
                </View>
                <View style={styles.bookingPassengerInfoRow}>
                  <View>
                    <Text style={styles.bookingPassengerName}>
                      {primaryTravelerName || contactForm.fullName || authenticatedUser?.name || "—"}
                    </Text>
                    <Text style={styles.bookingPassengerSub}>Ngày sinh</Text>
                    <Text style={styles.bookingPassengerSub}>CMND/CCCD</Text>
                    {selectedLegFlights.map((leg) => (
                      <Text key={`bl-${leg.id}`} style={styles.bookingPassengerSub}>
                        Hành lý {leg.flight.fromCode} → {leg.flight.toCode}
                      </Text>
                    ))}
                    {selectedLegFlights.map((leg) => (
                      <Text key={`bs-${leg.id}`} style={styles.bookingPassengerSub}>
                        Ghế {leg.flight.fromCode} → {leg.flight.toCode}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.bookingPassengerValueWrap}>
                    <Text style={styles.bookingPassengerValue}>{primaryPassengerForm.birthday || "—"}</Text>
                    <Text style={styles.bookingPassengerValue}>{primaryPassengerForm.idNumber || "—"}</Text>
                    {selectedLegFlights.map((leg, i) => (
                      <Text key={`bv-${leg.id}`} style={styles.bookingPassengerValue}>{totalCheckedBaggageKg} kg</Text>
                    ))}
                    {selectedLegFlights.map((leg, i) => (
                      <Text key={`sv-${leg.id}`} style={styles.bookingPassengerValue}>
                        {i === 0
                          ? (confirmedSeatSelection.depart?.join(', ') || "Chưa chọn")
                          : (confirmedSeatSelection.return?.join(', ') || "Chưa chọn")}
                      </Text>
                    ))}
                  </View>
                </View>

                <View style={styles.bookingSectionHeader}>
                  <Text style={styles.bookingSectionHeaderText}>Chi tiết giá</Text>
                </View>
                <View style={styles.bookingPriceRow}>
                  <Text style={styles.bookingPriceLabel}>{selectedFareOption?.fareLabel || "Premium Economy"} ({passengerCount}x)</Text>
                  <Text style={styles.bookingPriceValue}>{(selectedFareOption?.totalPrice || selectedJourneyPricePerPassenger).toLocaleString("vi-VN")} VND</Text>
                </View>
                <View style={styles.bookingPriceRow}>
                  <Text style={styles.bookingPriceLabel}>
                    Hành lý {selectedLegFlights[0]?.flight.fromCode || ""}{selectedLegFlights[0] ? ` → ${selectedLegFlights[0].flight.toCode}` : ""}
                  </Text>
                  <Text style={styles.bookingPriceValue}>{selectedBaggageAddOn.fee > 0 ? `${selectedBaggageAddOn.fee.toLocaleString("vi-VN")} VND` : "MIỄN PHÍ"}</Text>
                </View>
                <View style={styles.bookingPriceRow}>
                  <Text style={styles.bookingPriceLabel}>Phí chọn ghế</Text>
                  <Text style={styles.bookingPriceValue}>{selectedSeatFee > 0 ? `${selectedSeatFee.toLocaleString("vi-VN")} VND` : "MIỄN PHÍ"}</Text>
                </View>
                <View style={styles.bookingPriceRow}>
                  <Text style={styles.bookingPriceLabel}>Bảo hiểm du lịch toàn diện Chubb</Text>
                  <Text style={styles.bookingPriceValue}>{insuranceFee.toLocaleString("vi-VN")} VND</Text>
                </View>
                <View style={styles.bookingTotalRow}>
                  <Text style={styles.bookingTotalLabel}>Tổng tiền</Text>
                  <Text style={styles.bookingTotalValue}>{bookingTotalPrice.toLocaleString("vi-VN")} VND</Text>
                </View>

                {promoApplied ? (
                  <View style={styles.bookingPromoRow}>
                    <Text style={styles.bookingPromoLabel}>Mã giảm giá {activePromoDetails?.code}</Text>
                    <Text style={styles.bookingPromoValue}>-{promoDiscountAmount.toLocaleString("vi-VN")} VND</Text>
                  </View>
                ) : null}

                <View style={styles.bookingTotalRow}>
                  <Text style={styles.bookingTotalLabel}>Tổng phải trả</Text>
                  <Text style={styles.bookingTotalValue}>{discountedBookingTotalPrice.toLocaleString("vi-VN")} VND</Text>
                </View>

                {/* Promo use area on booking confirmation (apply only here or in payment) */}
                <View style={styles.bookingUsePromoSection}>
                  <Text style={styles.bookingUsePromoLabel}>Sử dụng mã giảm giá</Text>
                  <View style={styles.bookingUsePromoRow}>
                    <TextInput
                      style={styles.bookingPromoInput}
                      placeholder="Nhập mã hoặc chọn mã trong ví"
                      placeholderTextColor="#9ca3af"
                      value={promoInput}
                      onChangeText={setPromoInput}
                    />
                    <Pressable
                      style={[styles.bookingPromoApplyBtn, promoApplied && styles.bookingPromoApplyBtnSuccess]}
                      onPress={() => {
                        applyPromoByCode(promoInput);
                      }}
                    >
                      <Text style={[styles.bookingPromoApplyText, promoApplied && styles.bookingPromoApplyTextSuccess]}>
                        {promoApplied ? 'Đã áp' : 'Áp mã'}
                      </Text>
                    </Pressable>
                  </View>

                  {collectedPromoCodes.length > 0 && (
                    <View style={styles.bookingPromoChipsRow}>
                      {applicableCollectedPromos.map((promo) => (
                        <Pressable
                          key={`bk-${promo.code}`}
                          style={styles.promoChip}
                          onPress={() => {
                            applyPromoByCode(promo.code);
                          }}
                        >
                          <Text style={styles.promoChipText}>{promo.code}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>

                {(contactForm.email || authenticatedUser?.email) ? (
                  <View style={styles.bookingRewardRow}>
                    <Text style={styles.bookingRewardText}>
                      Tài khoản {contactForm.email || authenticatedUser.email} sẽ được tích điểm thưởng chuyến bay này.
                    </Text>
                  </View>
                ) : null}
              </ScrollView>

              <View style={styles.bookingConfirmWrap}>
                <Pressable
                  style={[styles.bookingConfirmButton, { backgroundColor: '#22c55e' }]}
                  onPress={async () => {
                    setBookingInfoVisible(false);
                    setPaymentTimerSeconds(600);
                    setPaymentTimerExpired(false);
                    if (paymentTimerRef2.current) clearInterval(paymentTimerRef2.current);

                    // Create payment session first; then show QR modal so it points to confirmUrl
                    await createPaymentSession();

                    setPaymentQRVisible(true);
                    let secs = 600;
                    paymentTimerRef2.current = setInterval(() => {
                      secs -= 1;
                      setPaymentTimerSeconds(secs);
                      if (secs <= 0) {
                        clearInterval(paymentTimerRef2.current);
                        paymentTimerRef2.current = null;
                        setPaymentTimerExpired(true);
                      }
                    }, 1000);
                  }}
                >
                  <Text style={styles.bookingConfirmText}>Thanh toán</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
        ) : null}

        <Modal
          visible={seatFormVisible}
          animationType="slide"
          onRequestClose={closeSeatForm}
        >
          <SafeAreaView style={styles.seatFormSafeArea}>
            <StatusBar barStyle="light-content" />

            {/* ── Header ── */}
            <View style={styles.seatHeaderArea}>
              <View style={styles.seatHeaderRow}>
                <Pressable onPress={closeSeatForm} style={styles.seatHeaderBackBtn}>
                  <Text style={styles.seatHeaderBackText}>←</Text>
                </Pressable>
                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.seatHeaderTitle}>Chọn ghế</Text>
                  <Text style={styles.seatHeaderSub}>
                    {(() => {
                      const n = (draftSeatSelection[activeSeatLeg] || []).length;
                      return `Đã chọn ${n}/${selectablePassengerTotal} ghế`;
                    })()}
                  </Text>
                </View>
                <Pressable
                  style={styles.seatHeaderBackBtn}
                  onPress={() => setDraftSeatSelection((prev) => ({ ...prev, [activeSeatLeg]: [] }))}
                >
                  <Text style={[styles.seatHeaderBackText, { fontSize: 12, color: '#ef4444' }]}>Xóa</Text>
                </Pressable>
              </View>

              {/* Round-trip tabs */}
              {isRoundTripSelected ? (
                <View style={styles.seatLegTabsRow}>
                  {['depart', 'return'].map((leg) => (
                    <Pressable
                      key={leg}
                      style={[styles.seatLegTab, activeSeatLeg === leg && styles.seatLegTabActive]}
                      onPress={() => setActiveSeatLeg(leg)}
                    >
                      <Text style={[styles.seatLegTabText, activeSeatLeg === leg && styles.seatLegTabTextActive]}>
                        {leg === 'depart' ? 'Chuyến đi' : 'Chuyến về'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>

            {/* ── Legend ── */}
            <View style={styles.seatLegendRow}>
              <View style={styles.seatLegendItem}>
                <View style={[styles.seatLegendDot, { backgroundColor: '#f3f4f6', borderWidth: 1, borderColor: '#9ca3af' }]} />
                <Text style={styles.seatLegendText}>Phổ thông</Text>
              </View>
              <View style={styles.seatLegendItem}>
                <View style={[styles.seatLegendDot, { backgroundColor: '#dbeafe', borderWidth: 1, borderColor: '#1d4ed8' }]} />
                <Text style={styles.seatLegendText}>Thương gia</Text>
              </View>
              <View style={styles.seatLegendItem}>
                <View style={[styles.seatLegendDot, { backgroundColor: '#fef9c3', borderWidth: 1, borderColor: '#b45309' }]} />
                <Text style={styles.seatLegendText}>Hạng nhất</Text>
              </View>
              <View style={styles.seatLegendItem}>
                <View style={[styles.seatLegendDot, { backgroundColor: '#22c55e' }]} />
                <Text style={styles.seatLegendText}>Đang chọn</Text>
              </View>
              <View style={styles.seatLegendItem}>
                <View style={[styles.seatLegendDot, { backgroundColor: '#d1d5db' }]} />
                <Text style={styles.seatLegendText}>Đã đặt</Text>
              </View>
            </View>

            {/* ── Seat map ── */}
            <ScrollView
              style={styles.seatMapScroll}
              contentContainerStyle={{ paddingBottom: 120 }}
              showsVerticalScrollIndicator={false}
            >
              {/* Nose */}
              <View style={styles.planeNoseCap}>
                <View style={styles.planeNoseShape} />
              </View>

              {SEAT_CABINS.map((cabin) => {
                const legSeats = draftSeatSelection[activeSeatLeg] || [];
                return (
                  <View key={cabin.id} style={styles.cabinSection}>
                    {/* Cabin label bar */}
                    <View style={[styles.cabinLabelBar, { backgroundColor: cabin.accent }]}>
                      <Text style={styles.cabinLabelText}>{cabin.name}</Text>
                      <View style={styles.cabinFeeChip}>
                        <Text style={styles.cabinFeeChipText}>{cabin.shortFee}</Text>
                      </View>
                    </View>

                    {/* Column letters */}
                    <View style={styles.seatColHeaderWrap}>
                      {cabin.leftCols.map((c) => (
                        <View key={c} style={styles.seatColHeader}>
                          <Text style={styles.seatColHeaderTxt}>{c}</Text>
                        </View>
                      ))}
                      <View style={styles.seatAisleHeader} />
                      {cabin.rightCols.map((c) => (
                        <View key={c} style={styles.seatColHeader}>
                          <Text style={styles.seatColHeaderTxt}>{c}</Text>
                        </View>
                      ))}
                    </View>

                    {/* Rows */}
                    {cabin.rows.map((row) => (
                      <View key={row} style={styles.planeRow}>
                        {/* Left block */}
                        <View style={styles.seatGroup}>
                          {cabin.leftCols.map((col) => {
                            const code = `${row}${col}`;
                            const disabled = unavailableSeatSet.has(code);
                            const pIdx = legSeats.indexOf(code); // -1 if not selected
                            const selected = pIdx !== -1;
                            return (
                              <Pressable
                                key={code}
                                onPress={() => selectSeat(code, cabin)}
                                disabled={disabled}
                                style={[
                                  styles.seatBtn,
                                  { borderColor: cabin.accent },
                                  disabled  && styles.seatBtnDisabled,
                                  selected  && { backgroundColor: '#22c55e', borderColor: '#16a34a' },
                                  !disabled && !selected && { backgroundColor: cabin.bg },
                                ]}
                              >
                                <Text style={[
                                  styles.seatBtnTxt,
                                  selected  && { color: '#fff', fontWeight: '800', fontSize: 11 },
                                  disabled  && styles.seatBtnTxtDisabled,
                                ]}>
                                  {disabled ? '×' : selected ? String(pIdx + 1) : col}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>

                        {/* Row number */}
                        <View style={styles.seatRowNumWrap}>
                          <Text style={styles.seatRowNum}>{row}</Text>
                        </View>

                        {/* Right block */}
                        <View style={styles.seatGroup}>
                          {cabin.rightCols.map((col) => {
                            const code = `${row}${col}`;
                            const disabled = unavailableSeatSet.has(code);
                            const pIdx = legSeats.indexOf(code);
                            const selected = pIdx !== -1;
                            return (
                              <Pressable
                                key={code}
                                onPress={() => selectSeat(code, cabin)}
                                disabled={disabled}
                                style={[
                                  styles.seatBtn,
                                  { borderColor: cabin.accent },
                                  disabled  && styles.seatBtnDisabled,
                                  selected  && { backgroundColor: '#22c55e', borderColor: '#16a34a' },
                                  !disabled && !selected && { backgroundColor: cabin.bg },
                                ]}
                              >
                                <Text style={[
                                  styles.seatBtnTxt,
                                  selected  && { color: '#fff', fontWeight: '800', fontSize: 11 },
                                  disabled  && styles.seatBtnTxtDisabled,
                                ]}>
                                  {disabled ? '×' : selected ? String(pIdx + 1) : col}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    ))}
                  </View>
                );
              })}

              {/* Tail */}
              <View style={styles.planeTailCap} />

              {/* Economy note */}
              <View style={{ alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16 }}>
                <Text style={{ fontSize: 12, color: '#6b7280', textAlign: 'center' }}>
                  Không chọn ghế = Phổ thông (miễn phí, tự động gán khi check-in)
                </Text>
              </View>
            </ScrollView>

            {/* ── Bottom bar ── */}
            <View style={styles.seatBottomBar}>
              <View style={{ flex: 1 }}>
                {(() => {
                  const legSeats = draftSeatSelection[activeSeatLeg] || [];
                  const liveFee = legSeats.reduce((s, c) => s + getSeatFee(c), 0);
                  return (
                    <>
                      <Text style={styles.seatBottomLabel} numberOfLines={1}>
                        {legSeats.length > 0
                          ? legSeats.map((s, i) => `${i + 1}.${s}`).join('  ')
                          : `Chọn ${selectablePassengerTotal} ghế hoặc bỏ qua (Phổ thông)`}
                      </Text>
                      <Text style={styles.seatBottomPrice}>
                        {legSeats.length === 0
                          ? 'Phổ thông · Miễn phí (tự động)'
                          : legSeats.length < selectablePassengerTotal
                            ? `Cần thêm ${selectablePassengerTotal - legSeats.length} ghế nữa`
                            : `${legSeats.length} ghế · ${liveFee > 0 ? `+${liveFee.toLocaleString('vi-VN')} VND` : 'Miễn phí'}`}
                      </Text>
                    </>
                  );
                })()}
              </View>
              {(() => {
                const n = (draftSeatSelection[activeSeatLeg] || []).length;
                const canSave = n === 0 || n === selectablePassengerTotal;
                return (
                  <Pressable
                    style={[styles.seatSaveBtn, !canSave && { backgroundColor: '#9ca3af' }]}
                    onPress={saveSeatSelection}
                    disabled={!canSave}
                  >
                    <Text style={styles.seatSaveBtnText}>Xác nhận</Text>
                  </Pressable>
                );
              })()}
            </View>
          </SafeAreaView>
        </Modal>

        <Modal
          transparent
          visible={passengerModalVisible}
          animationType="slide"
          onRequestClose={closePassengerModal}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.passengerSheet}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle}>Thêm hành khách</Text>

              <View style={styles.sheetRow}>
                <View style={styles.sheetLeft}>
                  <Text style={styles.sheetIcon}>👤</Text>
                  <View>
                    <Text style={styles.sheetMainText}>Người lớn</Text>
                    <Text style={styles.sheetSubText}>Trên 12 tuổi</Text>
                  </View>
                </View>
                <View style={styles.sheetControlRow}>
                  <Pressable
                    onPress={() => adjustDraftPassenger("adult", -1)}
                    style={styles.sheetControlBtn}
                  >
                    <Text style={styles.sheetControlBtnText}>−</Text>
                  </Pressable>
                  <View style={styles.sheetValueBox}>
                    <Text style={styles.sheetValueText}>
                      {draftPassengerCounts.adult}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => adjustDraftPassenger("adult", 1)}
                    style={styles.sheetControlBtn}
                  >
                    <Text style={styles.sheetControlBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.sheetRow}>
                <View style={styles.sheetLeft}>
                  <Text style={styles.sheetIcon}>👥</Text>
                  <View>
                    <Text style={styles.sheetMainText}>Trẻ em</Text>
                    <Text style={styles.sheetSubText}>Từ 2 - 11 tuổi</Text>
                  </View>
                </View>
                <View style={styles.sheetControlRow}>
                  <Pressable
                    onPress={() => adjustDraftPassenger("child", -1)}
                    style={styles.sheetControlBtn}
                  >
                    <Text style={styles.sheetControlBtnText}>−</Text>
                  </Pressable>
                  <View style={styles.sheetValueBox}>
                    <Text style={styles.sheetValueText}>
                      {draftPassengerCounts.child}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => adjustDraftPassenger("child", 1)}
                    style={styles.sheetControlBtn}
                  >
                    <Text style={styles.sheetControlBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.sheetRow}>
                <View style={styles.sheetLeft}>
                  <Text style={styles.sheetIcon}>◌</Text>
                  <View>
                    <Text style={styles.sheetMainText}>Em bé</Text>
                    <Text style={styles.sheetSubText}>Dưới 2 tuổi</Text>
                  </View>
                </View>
                <View style={styles.sheetControlRow}>
                  <Pressable
                    onPress={() => adjustDraftPassenger("infant", -1)}
                    style={styles.sheetControlBtn}
                  >
                    <Text style={styles.sheetControlBtnText}>−</Text>
                  </Pressable>
                  <View style={styles.sheetValueBox}>
                    <Text style={styles.sheetValueText}>
                      {draftPassengerCounts.infant}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => adjustDraftPassenger("infant", 1)}
                    style={styles.sheetControlBtn}
                  >
                    <Text style={styles.sheetControlBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.sheetActions}>
                <Pressable
                  style={styles.sheetCancelBtn}
                  onPress={closePassengerModal}
                >
                  <Text style={styles.sheetCancelText}>Hủy</Text>
                </Pressable>
                <Pressable
                  style={styles.sheetConfirmBtn}
                  onPress={confirmPassengerCounts}
                >
                  <Text style={styles.sheetConfirmText}>Chọn</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          transparent
          visible={classModalVisible}
          animationType="slide"
          onRequestClose={closeClassModal}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.classSheet}>
              <View style={styles.sheetHandle} />
              <Text style={styles.classSheetTitle}>CHỌN HẠNG GHẾ CỦA BẠN</Text>

              {classOptions.map((option) => {
                const isActive = draftClassType === option.label;
                return (
                  <Pressable
                    key={option.label}
                    style={styles.classOptionRow}
                    onPress={() => setDraftClassType(option.label)}
                  >
                    <View
                      style={[
                        styles.classRadio,
                        isActive && styles.classRadioActive,
                      ]}
                    >
                      {isActive ? (
                        <View style={styles.classRadioInner} />
                      ) : null}
                    </View>
                    <View style={styles.classOptionTextWrap}>
                      <Text style={styles.classOptionTitle}>
                        {option.label}
                      </Text>
                      <Text style={styles.classOptionDescription}>
                        {option.description}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}

              <Pressable
                style={styles.classDoneButton}
                onPress={confirmClassType}
              >
                <Text style={styles.classDoneButtonText}>Xong</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        <Modal
          transparent
          visible={dateModalVisible}
          animationType="slide"
          onRequestClose={closeDateModal}
        >
          <View style={styles.dateOverlay}>
            <View style={styles.dateSheet}>
              <View style={styles.dateHeader}>
                <Pressable
                  onPress={closeDateModal}
                  style={styles.dateCloseButton}
                >
                  <Text style={styles.dateCloseIcon}>×</Text>
                </Pressable>
                <Text style={styles.dateHeaderTitle}>Chọn ngày</Text>
              </View>

              <View style={styles.datePickerTabsRow}>
                <Pressable
                  style={styles.datePickerTabItem}
                  onPress={() => setDatePickerTab("calendar")}
                >
                  <Text
                    style={[
                      styles.datePickerTabText,
                      datePickerTab === "calendar" &&
                        styles.datePickerTabTextActive,
                    ]}
                  >
                    📅 Lịch
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.datePickerTabItem}
                  onPress={() => setDatePickerTab("price")}
                >
                  <Text
                    style={[
                      styles.datePickerTabText,
                      datePickerTab === "price" &&
                        styles.datePickerTabTextActive,
                    ]}
                  >
                    ◼ Bảng giá
                  </Text>
                </Pressable>
              </View>

              <View style={styles.datePickerTabUnderlineWrap}>
                <View
                  style={[
                    styles.datePickerTabUnderline,
                    datePickerTab === "price" &&
                      styles.datePickerTabUnderlineRight,
                  ]}
                />
              </View>

              <View style={styles.datePickerTopBoxes}>
                <Pressable
                  style={styles.datePickerTopBox}
                  onPress={() => setActiveDateField("departDate")}
                >
                  <Text style={styles.datePickerTopBoxLabel}>Khởi hành</Text>
                  <Text style={styles.datePickerTopBoxValue}>
                    {formatCalendarBoxLabel(departPreview)}
                  </Text>
                </Pressable>

                <Pressable
                  style={styles.datePickerTopBox}
                  onPress={() =>
                    activeTab === 1 && setActiveDateField("returnDate")
                  }
                  disabled={activeTab === 0}
                >
                  <Text style={styles.datePickerTopBoxLabel}>Chuyến về</Text>
                  <Text
                    style={[
                      styles.datePickerTopBoxValue,
                      activeTab === 0 && styles.datePickerTopBoxDisabled,
                    ]}
                  >
                    {activeTab === 0
                      ? "+ Ngày về"
                      : formatCalendarBoxLabel(returnPreview)}
                  </Text>
                </Pressable>
              </View>

              <ScrollView
                style={styles.dateCalendarScroll}
                contentContainerStyle={styles.dateCalendarContent}
                showsVerticalScrollIndicator={false}
              >
                {yearMonths.map((monthItem) => (
                  <View key={monthItem.month} style={styles.monthBlock}>
                    <Text style={styles.monthTitle}>
                      {monthItem.label} 2026
                    </Text>

                    <View style={styles.weekHeaderRow}>
                      {weekLabels.map((label, index) => (
                        <Text
                          key={`${monthItem.month}-${label}`}
                          style={[
                            styles.weekHeaderText,
                            index === 6 && styles.sundayText,
                          ]}
                        >
                          {label}
                        </Text>
                      ))}
                    </View>

                    <View style={styles.calendarGrid}>
                      {monthItem.cells.map((day, index) => {
                        if (!day) {
                          return (
                            <View
                              key={`${monthItem.month}-empty-${index}`}
                              style={styles.calendarCell}
                            />
                          );
                        }

                        const price =
                          priceMapByMonth[monthItem.month]?.[day] || "";
                        const isSelected =
                          selectedDraftDate?.day === day &&
                          selectedDraftDate?.month === monthItem.month &&
                          selectedDraftDate?.year === 2026;
                        const weekIndex = index % 7;
                        const isSunday = weekIndex === 6;
                        return (
                          <Pressable
                            key={`${monthItem.month}-${day}`}
                            style={styles.calendarCell}
                            onPress={() =>
                              setDraftDateValue(
                                buildDateLabel(day, monthItem.month, 2026),
                              )
                            }
                          >
                            <View
                              style={[
                                styles.dayBadge,
                                isSelected && styles.dayBadgeActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.dayNumber,
                                  isSunday && styles.sundayNumber,
                                  isSelected && styles.dayNumberActive,
                                ]}
                              >
                                {day}
                              </Text>
                            </View>
                            {price ? (
                              <Text style={styles.dayPrice}>{price}</Text>
                            ) : (
                              <Text style={styles.dayPricePlaceholder}> </Text>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>

              <View style={styles.dateActionBar}>
                <Pressable
                  style={styles.classDoneButton}
                  onPress={confirmDateSelection}
                >
                  <Text style={styles.classDoneButtonText}>Xong</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#e9eef6",
  },
  contentWrap: {
    flex: 1,
  },
  servicesHostView: {
    flex: 1,
  },
  serviceMenuFab: {
    position: "absolute",
    top: 14,
    right: 14,
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 4,
    zIndex: 10,
  },
  serviceMenuFabText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },
  scrollView: {
    flex: 1,
  },
  screen: {
    paddingBottom: IS_SMALL_PHONE ? 24 : 28,
    backgroundColor: "#e9eef6",
  },
  heroSection: {
    backgroundColor: "#2596ef",
    paddingTop: 18,
    paddingHorizontal: PAGE_HORIZONTAL_PADDING,
    paddingBottom: 150,
    overflow: "hidden",
    position: "relative",
  },
  heroDecorTop: {
    position: "absolute",
    top: -40,
    right: -50,
    width: HERO_DECOR_TOP_SIZE,
    height: HERO_DECOR_TOP_SIZE,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.09)",
  },
  heroDecorBottom: {
    position: "absolute",
    left: -30,
    bottom: 46,
    width: HERO_DECOR_BOTTOM_SIZE,
    height: HERO_DECOR_BOTTOM_SIZE,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  heroRow: {
    marginBottom: 8,
  },
  utilityBar: {
    minHeight: 38,
    borderRadius: 9,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    alignSelf: "flex-end",
    paddingHorizontal: 7,
    gap: 6,
    boxShadow: "0px 2px 6px rgba(15,23,42,0.12)",
    elevation: 3,
  },
  utilityItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  utilityAuthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  utilityLoggedRow: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: Math.max(122, Math.min(160, SCREEN_WIDTH * 0.42)),
  },
  utilityLoggedText: {
    color: "#1f8ee6",
    fontSize: IS_SMALL_PHONE ? 11 : 12,
    fontWeight: "800",
    maxWidth: IS_SMALL_PHONE ? 112 : 136,
  },
  utilityAuthDivider: {
    color: "#1f8ee6",
    fontSize: 13,
    fontWeight: "700",
    marginHorizontal: 1,
  },
  utilityIcon: {
    color: "#1f8ee6",
    fontSize: 14,
    marginRight: 4,
    fontWeight: "700",
  },
  utilityText: {
    color: "#1f8ee6",
    fontSize: 13,
    fontWeight: "800",
  },
  userDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1.2,
    borderColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  userDotIcon: {
    color: "#1f8ee6",
    fontSize: 7,
    fontWeight: "900",
  },
  languageButton: {
    height: 30,
    borderRadius: 7,
    borderWidth: 1.2,
    borderColor: "#1f8ee6",
    paddingHorizontal: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  languageText: {
    color: "#1f8ee6",
    fontSize: 14,
    fontWeight: "900",
  },
  languageCaret: {
    color: "#1f8ee6",
    fontSize: 10,
    fontWeight: "900",
  },
  languagePickerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.28)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 22,
  },
  languagePickerBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  languagePickerCard: {
    width: "100%",
    maxWidth: OVERLAY_CARD_MAX_WIDTH,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingVertical: 10,
    overflow: "hidden",
  },
  languagePickerTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
  },
  languagePickerItem: {
    minHeight: 50,
    borderTopWidth: 1,
    borderTopColor: "#eef2f7",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  languagePickerItemText: {
    color: "#1f2937",
    fontSize: 16,
    fontWeight: "600",
  },
  languagePickerCheck: {
    color: "#1f8ee6",
    fontSize: 19,
    fontWeight: "900",
  },
  menuButton: {
    width: 26,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  menuIcon: {
    color: "#1f8ee6",
    fontSize: 18,
    fontWeight: "900",
  },
  menuDrawerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.28)",
    flexDirection: "row",
  },
  menuDrawerBackdrop: {
    flex: 1,
  },
  menuDrawerPanel: {
    width: MENU_DRAWER_WIDTH,
    backgroundColor: "#0557b5",
  },
  menuDrawerAuthRow: {
    minHeight: 76,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.5)",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 12,
    backgroundColor: "#044c9d",
  },
  menuDrawerAuthIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  menuDrawerAuthIcon: {
    color: "#044c9d",
    fontSize: 16,
    fontWeight: "900",
  },
  menuDrawerAuthText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 16 : 18,
    fontWeight: "900",
    flex: 1,
  },
  menuDrawerListScroll: {
    flex: 1,
  },
  menuDrawerListContent: {
    paddingBottom: 12,
  },
  menuDrawerItemRow: {
    minHeight: 58,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0660c4",
  },
  menuDrawerItemLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  menuDrawerItemIcon: {
    width: 30,
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 22 : 25,
    textAlign: "center",
    fontWeight: "700",
    marginRight: 14,
  },
  menuDrawerItemLabel: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 17 : 19,
    fontWeight: "500",
  },
  menuDrawerItemArrow: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 26 : 30,
    fontWeight: "500",
    lineHeight: 32,
  },
  menuDrawerAccentWrap: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 130,
    height: 85,
    overflow: "hidden",
  },
  menuDrawerAccentGreen: {
    position: "absolute",
    right: -20,
    bottom: -30,
    width: 130,
    height: 130,
    borderRadius: 70,
    backgroundColor: "#4cc3ff",
  },
  menuDrawerAccentYellow: {
    position: "absolute",
    right: 8,
    bottom: -22,
    width: 102,
    height: 102,
    borderRadius: 70,
    backgroundColor: "#8be6ff",
  },
  authSafeArea: {
    flex: 1,
    backgroundColor: "#f4f4f8",
  },
  authHeader: {
    minHeight: IS_SMALL_PHONE ? 58 : 62,
    backgroundColor: "#d90416",
    borderBottomWidth: 2,
    borderBottomColor: "#c90313",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 12 : 10) : 0,
  },
  authHeaderBtn: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  authHeaderBtnText: {
    color: "#ffffff",
    fontSize: 26,
    fontWeight: "900",
  },
  authHeaderTitle: {
    flex: 1,
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 16 : 18,
    fontWeight: "900",
    letterSpacing: 0.2,
    textAlign: "center",
    paddingHorizontal: 8,
    minWidth: 0,
  },
  authCloudArea: {
    flex: 1,
    backgroundColor: "#f6f0fb",
    overflow: "hidden",
  },
  authCloudA: {
    position: "absolute",
    width: "82%",
    aspectRatio: 1,
    borderRadius: 220,
    backgroundColor: "rgba(238,212,255,0.58)",
    top: 40,
    right: -90,
  },
  authCloudB: {
    position: "absolute",
    width: "80%",
    aspectRatio: 1,
    borderRadius: 210,
    backgroundColor: "rgba(226,241,255,0.52)",
    bottom: 80,
    left: -120,
  },
  authCloudC: {
    position: "absolute",
    width: "70%",
    aspectRatio: 1,
    borderRadius: 180,
    backgroundColor: "rgba(244,227,255,0.72)",
    bottom: -90,
    right: -70,
  },
  authScroll: {
    flex: 1,
  },
  authContent: {
    paddingHorizontal: 22,
    paddingTop: 120,
    paddingBottom: 54,
  },
  authFormTitle: {
    color: "#1f2937",
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 18,
  },
  authNameInput: {
    height: 56,
    borderWidth: 1,
    borderColor: "#d61b45",
    borderRadius: 9,
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    fontSize: 16,
    color: "#111827",
    marginBottom: 12,
  },
  authPhoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  authCodeBox: {
    width: 132,
    height: 56,
    borderRadius: 9,
    backgroundColor: "#f9fafb",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  authCodeText: {
    color: "#1f2937",
    fontSize: 16,
    fontWeight: "500",
  },
  authCodeCaret: {
    color: "#4b5563",
    fontSize: 18,
    fontWeight: "900",
  },
  authPhoneInput: {
    flex: 1,
    height: 56,
    borderWidth: 1,
    borderColor: "#eab308",
    borderRadius: 9,
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    fontSize: 16,
    color: "#1f2937",
  },
  authPhoneInputWarning: {
    borderColor: "#e11d48",
  },
  authRequiredText: {
    color: "#e11d48",
    fontSize: 14,
    textAlign: "center",
    marginTop: 8,
  },
  authRequiredSpacer: {
    height: 30,
  },
  authInlineErrorText: {
    color: "#dc2626",
    fontSize: 13,
    textAlign: "center",
    marginTop: -22,
    marginBottom: 12,
  },
  authSubmitBtn: {
    alignSelf: "center",
    minWidth: 180,
    height: 56,
    borderRadius: 14,
    backgroundColor: "#de0a1a",
    alignItems: "center",
    justifyContent: "center",
  },
  authSubmitBtnDisabled: {
    backgroundColor: "#f2eef3",
  },
  authSubmitText: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "900",
  },
  authSubmitTextDisabled: {
    color: "#d1cbd4",
  },
  authSwitchRow: {
    marginTop: 20,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    flexWrap: "wrap",
  },
  authSwitchLabel: {
    color: "#1f2937",
    fontSize: 14,
  },
  authSwitchLink: {
    color: "#2169cc",
    fontSize: 14,
    textDecorationLine: "underline",
  },
  chatFab: {
    position: "absolute",
    bottom: 80,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#0f3460",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 999,
  },
  chatFabIcon: {
    fontSize: 26,
  },
  faceAuthBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#0f3460",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    gap: 8,
  },
  faceAuthBtnIcon: { fontSize: 20, color: "#0f3460" },
  faceAuthBtnText: { color: "#0f3460", fontSize: 14, fontWeight: "600" },
  faceAuthBtnActive: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0f3460",
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    gap: 8,
  },
  faceAuthBtnActiveIcon: { fontSize: 20, color: "#fff" },
  faceAuthBtnActiveText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  faceShortcutWrap: {
    marginTop: 12,
    marginBottom: 4,
  },
  faceIdMiniButton: {
    width: 86,
    height: 86,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "#0f3460",
    backgroundColor: "#f8fbff",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  faceIdMiniButtonPressed: {
    backgroundColor: "#eef4fb",
    transform: [{ scale: 0.97 }],
  },
  faceIdMiniButtonActive: {
    paddingHorizontal: IS_SMALL_PHONE ? 12 : 16,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 10 : 8) : 10,
    paddingBottom: IS_SMALL_PHONE ? 8 : 10,
    width: 58,
    height: 58,
    minHeight: IS_SMALL_PHONE ? 64 : 72,
    borderWidth: 1.5,
    borderColor: "#0f3460",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  faceIdMiniIconBoxActive: {
    backgroundColor: "#f8fbff",
  },
  faceShortcutCard: {
    alignSelf: "center",
    width: 190,
    borderWidth: 1,
    borderColor: "#dbeafe",
    backgroundColor: "#f8fbff",
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 128,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  faceShortcutCardActive: {
    borderColor: "#0f3460",
    backgroundColor: "#0f3460",
  },
  faceShortcutIconBox: {
    width: 58,
    height: 58,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#0f3460",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  faceShortcutIconBoxActive: {
    backgroundColor: "rgba(255,255,255,0.12)",
    borderColor: "rgba(255,255,255,0.25)",
  },
  faceShortcutIcon: { fontSize: 24, color: "#0f3460", fontWeight: "900" },
  faceShortcutIconActive: { color: "#fff" },
  faceShortcutTitle: { fontSize: 15, color: "#0f3460", fontWeight: "900" },
  faceShortcutTitleActive: { color: "#fff" },
  faceShortcutSub: { fontSize: 12, color: "#64748b", marginTop: 4, textAlign: "center" },

  faceGlyph: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1.5,
    borderColor: "#0f3460",
    alignItems: "center",
    justifyContent: "center",
  },
  faceGlyphActive: {
    backgroundColor: "rgba(15,52,96,0.08)",
  },
  faceGlyphCompact: {
    width: 48,
    height: 48,
    borderRadius: 14,
  },
  faceGlyphFrame: {
    width: 32,
    height: 36,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#0f3460",
    alignItems: "center",
    justifyContent: "center",
  },
  faceGlyphFrameActive: {
    borderColor: "#0f3460",
    backgroundColor: "rgba(15,52,96,0.04)",
  },
  faceGlyphEye: {
    position: "absolute",
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#0f3460",
    top: 11,
  },
  faceGlyphEyeLeft: { left: 8 },
  faceGlyphEyeRight: { right: 8 },
  faceGlyphEyeActive: { backgroundColor: "#0f3460" },
  faceGlyphNose: {
    position: "absolute",
    top: 16,
    width: 3,
    height: 7,
    borderRadius: 2,
    backgroundColor: "#0f3460",
  },
  faceGlyphNoseActive: { backgroundColor: "#0f3460" },
  faceGlyphMouth: {
    position: "absolute",
    bottom: 8,
    width: 12,
    height: 4,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderWidth: 2,
    borderColor: "#0f3460",
    borderTopWidth: 0,
  },
  faceGlyphMouthActive: { borderColor: "#0f3460" },

  // FaceID prompt modal
  facePromptOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  facePromptCard: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: OVERLAY_CARD_MAX_WIDTH,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 10,
  },
  facePromptHero: { alignItems: "center" },
  facePromptHeroIconWrap: {
    width: 78,
    height: 78,
    borderRadius: 22,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  facePromptTitle: { fontSize: 20, fontWeight: "900", color: "#111827", marginBottom: 10, textAlign: "center", lineHeight: 28 },
  facePromptMsg: { fontSize: 14, color: "#516174", textAlign: "center", lineHeight: 22, marginBottom: 18 },
  facePromptBenefitRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginBottom: 18 },
  facePromptBenefitPill: { backgroundColor: "#f1f5f9", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  facePromptBenefitText: { fontSize: 12, fontWeight: "700", color: "#0f172a" },
  facePromptBtnPrimary: {
    backgroundColor: "#0f3460",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 40,
    marginBottom: 10,
    width: "100%",
    alignItems: "center",
  },
  facePromptBtnPrimaryText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  facePromptBtnSecondary: { paddingVertical: 10 },
  facePromptBtnSecondaryText: { color: "#9ca3af", fontSize: 13 },

  // Settings
  settingsPage: { flex: 1, backgroundColor: "#f3f4f6" },
  settingsHeader: {
    backgroundColor: "#0f3460",
    flexDirection: "row",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 16 : 14) : 14,
    paddingBottom: IS_SMALL_PHONE ? 12 : 16,
    paddingHorizontal: 16,
  },
  settingsHeaderBack: { width: 40, alignItems: "center" },
  settingsHeaderBackText: { color: "#fff", fontSize: 22, fontWeight: "700" },
  settingsHeaderTitle: { flex: 1, color: "#fff", fontSize: IS_SMALL_PHONE ? 16 : 18, fontWeight: "700", textAlign: "center" },
  settingsScroll: { flex: 1 },
  settingsContent: { padding: 16, paddingBottom: 40 },
  settingsSectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6b7280",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 20,
    marginBottom: 8,
    marginLeft: 4,
  },
  settingsCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
  },
  settingsRowLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  settingsRowIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  settingsRowTitle: { fontSize: 15, fontWeight: "600", color: "#111827" },
  settingsRowSub: { fontSize: 12, color: "#9ca3af", marginTop: 2 },
  settingsRowArrow: { fontSize: 20, color: "#d1d5db" },
  settingsToggle: {
    width: 50,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#d1d5db",
    padding: 3,
  },
  settingsToggleOn: { backgroundColor: "#16a34a" },
  settingsToggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#fff",
  },
  settingsToggleThumbOn: { marginLeft: 22 },
  settingsDestructiveRow: {
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
    padding: 14,
    alignItems: "center",
  },
  settingsDestructiveText: { color: "#dc2626", fontSize: 14, fontWeight: "600" },
  pricePredictBtn: {
    marginHorizontal: 12,
    marginTop: -4,
    marginBottom: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: "#eff6ff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    alignItems: "center",
  },
  pricePredictBtnText: {
    color: "#1d4ed8",
    fontSize: 13,
    fontWeight: "600",
  },
  paySuccessOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  paySuccessCard: {
    backgroundColor: "#fff",
    borderRadius: 24,
    paddingVertical: 36,
    paddingHorizontal: 28,
    alignItems: "center",
    width: "100%",
    maxWidth: WIDE_OVERLAY_CARD_MAX_WIDTH,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 10,
  },
  paySuccessIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "#16a34a",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  paySuccessIconText: {
    fontSize: 42,
    color: "#fff",
    fontWeight: "800",
    lineHeight: 48,
  },
  paySuccessTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 10,
    textAlign: "center",
  },
  paySuccessMessage: {
    fontSize: 14,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  paySuccessCountdown: {
    fontSize: 14,
    color: "#16a34a",
    fontWeight: "700",
    marginBottom: 24,
  },
  paySuccessBtn: {
    backgroundColor: "#1d4ed8",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  paySuccessBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  authRequiredOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 22,
  },
  authRequiredBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  authRequiredCard: {
    width: "100%",
    maxWidth: WIDE_OVERLAY_CARD_MAX_WIDTH,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
  },
  authRequiredTitle: {
    color: "#111827",
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 8,
  },
  authRequiredMessage: {
    color: "#374151",
    fontSize: 16,
    lineHeight: 23,
  },
  authRequiredActionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 16,
    flexWrap: "wrap",
  },
  authRequiredBtn: {
    minWidth: IS_SMALL_PHONE ? 96 : 112,
    height: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  authRequiredBtnGhost: {
    backgroundColor: "#f3f4f6",
  },
  authRequiredBtnPrimary: {
    backgroundColor: "#1f8ee6",
  },
  authRequiredBtnGhostText: {
    color: "#374151",
    fontSize: 15,
    fontWeight: "700",
  },
  authRequiredBtnPrimaryText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
  },
  authProviderWrap: {
    marginTop: 160,
    alignItems: "center",
  },
  authProviderText: {
    color: "#6b7280",
    fontSize: 13,
    marginBottom: 8,
  },
  authBrandText: {
    color: "#de0a1a",
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 14,
  },
  authInfoLink: {
    color: "#1d70d6",
    fontSize: 13,
    textDecorationLine: "underline",
  },
  heroTitle: {
    color: "#ffffff",
    fontSize: 34,
    fontWeight: "900",
    lineHeight: 40,
    textAlign: "left",
    marginTop: 2,
  },
  heroSubtitle: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 17,
    marginTop: 8,
    fontWeight: "500",
  },
  promoDots: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 18,
  },
  promoDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  promoDotActive: {
    backgroundColor: "#ffffff",
    width: 11,
    height: 11,
  },
  percentBubbleLeft: {
    position: "absolute",
    left: 22,
    top: 122,
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  percentBubbleRight: {
    position: "absolute",
    right: 92,
    top: 128,
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  percentBubbleText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  searchCard: {
    marginHorizontal: 18,
    marginTop: -112,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 18,
    boxShadow: "0px 8px 18px rgba(15,23,42,0.12)",
    elevation: 6,
  },
  tabRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 4,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    paddingBottom: 12,
  },
  tabText: {
    color: "#7c7c7c",
    fontSize: 16,
    fontWeight: "700",
  },
  tabTextActive: {
    color: "#1f6fbf",
  },
  tabUnderline: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#1f8ee6",
  },
  fieldGroup: {
    marginTop: 6,
    position: "relative",
  },
  searchField: {
    minHeight: 70,
    borderBottomWidth: 1,
    borderBottomColor: "#e6e6e6",
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingRight: 42,
  },
  searchFieldBody: {
    flex: 1,
  },
  searchFieldLabel: {
    color: "#1f1f1f",
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 2,
  },
  searchFieldInput: {
    color: "#1f1f1f",
    fontSize: 18,
    paddingVertical: 0,
  },
  inputQuickPanel: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fbff",
    padding: 10,
    gap: 6,
  },
  inputQuickSectionTitle: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 2,
  },
  inputQuickItem: {
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  inputQuickItemTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "700",
  },
  inputQuickItemSub: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "600",
  },
  inputQuickEmptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    paddingVertical: 6,
  },
  fieldIcon: {
    width: 34,
    textAlign: "center",
    fontSize: 24,
    color: "#2f2f2f",
    marginRight: 10,
  },
  swapButtonWrap: {
    position: "absolute",
    right: 0,
    top: 54,
    zIndex: 20,
    elevation: 6,
  },
  swapButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#eef4fb",
    alignItems: "center",
    justifyContent: "center",
  },
  swapButtonText: {
    color: "#3f3f3f",
    fontSize: 18,
    fontWeight: "900",
  },
  dateRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 14,
  },
  flexOne: {
    flex: 1,
  },
  dateField: {
    minHeight: 72,
    borderBottomWidth: 1,
    borderBottomColor: "#e8e8e8",
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 12,
  },
  dateLabel: {
    color: "#7e7e7e",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 3,
  },
  dateValue: {
    color: "#1f1f1f",
    fontSize: 16,
    fontWeight: "600",
  },
  tripRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    marginTop: 14,
  },
  counterCell: {
    minWidth: 62,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#ebebeb",
    paddingBottom: 8,
  },
  counterIcon: {
    fontSize: 20,
    width: 22,
    marginRight: 6,
    color: "#2f2f2f",
  },
  counterValue: {
    color: "#1f1f1f",
    fontSize: 14,
    fontWeight: "800",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.28)",
    justifyContent: "flex-end",
  },
  passengerSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 26,
  },
  sheetHandle: {
    width: 56,
    height: 6,
    borderRadius: 99,
    backgroundColor: "#d1d5db",
    alignSelf: "center",
  },
  sheetTitle: {
    marginTop: 16,
    marginBottom: 18,
    textAlign: "center",
    fontSize: 20,
    fontWeight: "800",
    color: "#101820",
  },
  sheetRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
  },
  sheetLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sheetIcon: {
    fontSize: 28,
    width: 42,
    textAlign: "center",
  },
  sheetMainText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1f2937",
  },
  sheetSubText: {
    marginTop: 2,
    fontSize: 12,
    color: "#6b7280",
  },
  sheetControlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sheetControlBtn: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetControlBtnText: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1f8ee6",
  },
  sheetValueBox: {
    width: 52,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetValueText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
  },
  sheetActions: {
    marginTop: 18,
    flexDirection: "row",
    gap: 12,
  },
  sheetCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCancelText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#1f8ee6",
  },
  sheetConfirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetConfirmText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#ffffff",
  },
  classCell: {
    flex: 1,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    borderLeftWidth: 1,
    borderLeftColor: "#e5e7eb",
    paddingLeft: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#ebebeb",
    paddingBottom: 8,
  },
  classIcon: {
    fontSize: 20,
    width: 24,
    marginRight: 6,
    color: "#2f2f2f",
  },
  classText: {
    color: "#1f1f1f",
    fontSize: 13,
    fontWeight: "700",
    flexShrink: 1,
  },
  classSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 0,
    paddingTop: 10,
    paddingBottom: 24,
  },
  classSheetTitle: {
    marginTop: 16,
    marginBottom: 10,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
  },
  classOptionRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
  },
  classRadio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#d1d5db",
    marginTop: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  classRadioActive: {
    borderColor: "#1f8ee6",
  },
  classRadioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#1f8ee6",
  },
  classOptionTextWrap: {
    marginLeft: 14,
    flex: 1,
  },
  classOptionTitle: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "700",
  },
  classOptionDescription: {
    marginTop: 6,
    color: "#6b7280",
    fontSize: 12,
    lineHeight: 18,
  },
  classDoneButton: {
    marginTop: 14,
    marginHorizontal: 18,
    height: 50,
    borderRadius: 10,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
  },
  classDoneButtonText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "800",
  },
  dateOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.28)",
    justifyContent: "flex-end",
  },
  dateSheet: {
    height: "92%",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 12,
    paddingBottom: 20,
  },
  dateHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  dateCloseButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  dateCloseIcon: {
    fontSize: 34,
    color: "#222",
    lineHeight: 34,
  },
  dateHeaderTitle: {
    marginLeft: 10,
    color: "#202124",
    fontSize: 20,
    fontWeight: "700",
  },
  datePickerTabsRow: {
    marginTop: 14,
    flexDirection: "row",
  },
  datePickerTabItem: {
    flex: 1,
    alignItems: "center",
    paddingBottom: 12,
  },
  datePickerTabText: {
    color: "#7b8088",
    fontSize: 14,
    fontWeight: "700",
  },
  datePickerTabTextActive: {
    color: "#1565c0",
  },
  datePickerTabUnderlineWrap: {
    height: 3,
    backgroundColor: "#d9f99d",
  },
  datePickerTabUnderline: {
    width: "50%",
    height: 3,
    backgroundColor: "#84cc16",
  },
  datePickerTabUnderlineRight: {
    marginLeft: "50%",
  },
  datePickerTopBoxes: {
    marginTop: 12,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
  },
  datePickerTopBox: {
    flex: 1,
  },
  datePickerTopBoxLabel: {
    color: "#2f3439",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 6,
  },
  datePickerTopBoxValue: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
    color: "#1f2937",
    fontSize: 13,
    fontWeight: "600",
  },
  datePickerTopBoxDisabled: {
    color: "#1f8ee6",
  },
  dateCalendarScroll: {
    flex: 1,
    marginTop: 6,
  },
  dateCalendarContent: {
    paddingBottom: 16,
  },
  monthBlock: {
    marginBottom: 6,
  },
  monthTitle: {
    marginTop: 18,
    marginHorizontal: 16,
    color: "#0f3a77",
    fontSize: 20,
    fontWeight: "900",
  },
  weekHeaderRow: {
    marginTop: 8,
    flexDirection: "row",
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    paddingBottom: 10,
  },
  weekHeaderText: {
    flex: 1,
    textAlign: "center",
    color: "#6b7280",
    fontWeight: "700",
    fontSize: 12,
  },
  sundayText: {
    color: "#e11d48",
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  calendarCell: {
    width: "14.285%",
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  dayBadge: {
    width: 44,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  dayBadgeActive: {
    borderWidth: 3,
    borderColor: "#84cc16",
    backgroundColor: "#d9f99d",
  },
  dayNumber: {
    fontSize: 14,
    color: "#0f3a77",
    fontWeight: "800",
  },
  sundayNumber: {
    color: "#e11d48",
  },
  dayNumberActive: {
    color: "#1f8ee6",
  },
  dayPrice: {
    marginTop: 2,
    fontSize: 10,
    color: "#6b7280",
    fontWeight: "700",
  },
  dayPricePlaceholder: {
    marginTop: 2,
    fontSize: 10,
    color: "transparent",
  },
  dateActionBar: {
    borderTopWidth: 1,
    borderTopColor: "#eef2f7",
    marginTop: 4,
    paddingTop: 8,
  },
  searchButton: {
    backgroundColor: "#1f92eb",
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  searchButtonPressed: {
    opacity: 0.92,
  },
  searchButtonText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "800",
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 18,
    paddingHorizontal: 14,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionIcon: {
    color: "#506070",
    fontSize: 20,
  },
  sectionTitle: {
    color: "#1e2a36",
    fontSize: 20,
    fontWeight: "900",
  },
  clearText: {
    color: "#1f8ee6",
    fontSize: 15,
    fontWeight: "800",
  },
  recentScrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 2,
    gap: 12,
  },
  recentCard: {
    width: Math.min(320, SCREEN_WIDTH - 36),
    backgroundColor: "#ffffff",
    borderRadius: 10,
    padding: 16,
    boxShadow: "0px 6px 12px rgba(15,23,42,0.08)",
    elevation: 4,
  },
  emptyRecentCard: {
    marginTop: 14,
    marginHorizontal: 18,
    backgroundColor: "#ffffff",
    borderRadius: 10,
    padding: 20,
    alignItems: "center",
  },
  emptyRecentText: {
    color: "#7b7b7b",
    fontSize: 14,
  },
  recentRoute: {
    color: "#101820",
    fontSize: 18,
    fontWeight: "900",
  },
  recentDetail: {
    color: "#7b7b7b",
    fontSize: 14,
    marginTop: 10,
  },
  recentFooter: {
    marginTop: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  recentMeta: {
    color: "#7b7b7b",
    fontSize: 14,
  },
  recentArrowButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#eef6fd",
    alignItems: "center",
    justifyContent: "center",
  },
  recentArrow: {
    color: "#1f8ee6",
    fontSize: 24,
    marginTop: -2,
  },
  priceHintBar: {
    marginTop: 14,
    backgroundColor: "#eef6fd",
    borderTopWidth: 1,
    borderTopColor: "#d9ebfb",
    marginHorizontal: -16,
    marginBottom: -16,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
  },
  priceHintText: {
    color: "#2d8fe0",
    fontSize: 14,
  },
  giftTitle: {
    color: "#101820",
    fontSize: 22,
    fontWeight: "900",
    marginTop: 18,
    marginHorizontal: 18,
  },
  offerCard: {
    marginTop: 10,
    marginHorizontal: 18,
    backgroundColor: "#fffef3",
    borderRadius: 14,
    padding: 16,
    boxShadow: "0px 6px 12px rgba(15,23,42,0.08)",
    elevation: 4,
  },
  offerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  offerIconBox: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
  },
  offerIcon: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900",
  },
  offerHeaderText: {
    flex: 1,
  },
  offerTitle: {
    color: "#1f1f1f",
    fontSize: 18,
    fontWeight: "900",
  },
  offerSubtitle: {
    color: "#7d7d7d",
    fontSize: 13,
    marginTop: 4,
  },
  offerInfo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#b8b8b8",
    textAlign: "center",
    lineHeight: 22,
    color: "#6d6d6d",
    fontWeight: "800",
  },
  offerPillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
    flexWrap: "wrap",
  },
  offerPillLabel: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "700",
    marginRight: 4,
  },
  offerPill: {
    color: "#1f8ee6",
    fontSize: 18,
    fontWeight: "900",
  },
  offerActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 18,
  },
  addButton: {
    backgroundColor: "#1f8ee6",
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  addButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
  },
  promoCard: {
    marginTop: 14,
    marginHorizontal: 18,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    boxShadow: "0px 6px 12px rgba(15,23,42,0.08)",
    elevation: 4,
  },
  promoCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  promoCardHint: {
    color: "#1d4ed8",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
  },
  promoOfferList: {
    marginTop: 12,
    gap: 10,
  },
  promoOfferItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  promoOfferTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  promoOfferTitle: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 2,
  },
  promoOfferNote: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  promoManualRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  promoInput: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#e6eefc",
    color: "#0f172a",
  },
  promoApplyBtn: {
    backgroundColor: "#1f8ee6",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  promoApplyBtnSuccess: {
    backgroundColor: "#16a34a",
  },
  promoApplyText: { color: "#fff", fontWeight: "800" },
  promoApplyTextSuccess: { color: "#ffffff" },
  promoSuggestionsRow: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  promoChip: { backgroundColor: "#eef6ff", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, marginRight: 8 },
  promoChipText: { color: "#1d4ed8", fontWeight: "800" },
  promoManageBtn: { backgroundColor: '#eef2ff', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, alignSelf: 'center' },
  promoManageBtnText: { color: '#1d4ed8', fontWeight: '800' },

  promoWalletPage: { flex: 1, backgroundColor: '#f8fafc' },
  promoWalletHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#e6eefc' },
  promoWalletBack: { width: 44, alignItems: 'center' },
  promoWalletBackText: { fontSize: 20, color: '#0f172a' },
  promoWalletTitle: { fontSize: 18, fontWeight: '900', color: '#0f172a' },
  promoWalletContent: { padding: 16, gap: 12 },
  promoWalletEmpty: { color: '#64748b', textAlign: 'center', marginTop: 40 },
  promoWalletRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#fff', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#e6eefc' },
  promoWalletCode: { fontWeight: '900', color: '#0f172a' },
  promoWalletActions: { flexDirection: 'row', gap: 8 },
  promoWalletUse: { backgroundColor: '#1f8ee6', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  promoWalletUseCollected: { backgroundColor: '#e5e7eb' },
  promoWalletUseText: { color: '#fff', fontWeight: '800' },
  promoWalletDelete: { backgroundColor: '#fee2e2', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  promoWalletDeleteText: { color: '#dc2626', fontWeight: '800' },
  promoCardTitle: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
  },
  promoCardCode: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
    marginTop: 4,
    letterSpacing: 0.5,
  },
  promoActionButton: {
    backgroundColor: "#1f8ee6",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  promoActionButtonActive: {
    backgroundColor: "#dbeafe",
  },
  promoActionText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  promoActionTextActive: {
    color: "#1d4ed8",
  },
  promoCardNote: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },
  promoAmountRow: {
    marginTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  promoAmountLabel: {
    color: "#334155",
    fontSize: 15,
    fontWeight: "700",
  },
  promoAmountValue: {
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "900",
  },
  promoAppliedText: {
    marginTop: 10,
    color: "#1d4ed8",
    fontSize: 12,
    fontWeight: "700",
  },
  receiveButton: {
    backgroundColor: "#1f8ee6",
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  receiveButtonCollected: {
    backgroundColor: "#e5e7eb",
  },
  receiveButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
  },
  receiveButtonTextMuted: {
    color: "#9ca3af",
  },
  suggestionSection: {
    marginTop: 18,
  },
  resultSection: {
    marginTop: 18,
  },
  resultDateHeaderWrap: {
    backgroundColor: "#1ea4f2",
    paddingTop: 8,
    paddingBottom: 12,
  },
  resultDateStrip: {
    paddingHorizontal: 18,
    gap: 10,
    paddingRight: 74,
  },
  resultDateItem: {
    width: IS_SMALL_PHONE ? 98 : 110,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.16)",
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  resultDateItemActive: {
    backgroundColor: "rgba(20,90,190,0.36)",
    borderColor: "rgba(255,255,255,0.25)",
  },
  resultDateDay: {
    color: "rgba(255,255,255,0.95)",
    fontSize: 12,
    fontWeight: "700",
  },
  resultDateLabel: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 4,
  },
  resultDatePrice: {
    marginTop: 6,
    color: "#d9f99d",
    fontSize: 13,
    fontWeight: "900",
  },
  resultDateBarTrack: {
    width: "100%",
    height: 4,
    backgroundColor: "rgba(255,255,255,0.25)",
    borderRadius: 2,
    marginTop: 6,
    overflow: "hidden",
  },
  resultDateBarFill: {
    height: 4,
    borderRadius: 2,
    opacity: 0.9,
  },
  resultCalendarButton: {
    position: "absolute",
    right: 16,
    top: 14,
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  resultCalendarButtonText: {
    fontSize: 26,
  },
  resultFilterBar: {
    marginTop: 4,
    marginHorizontal: 18,
    borderRadius: 22,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  resultFilterLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  resultFilterIcon: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "700",
  },
  resultFilterText: {
    color: "#1f2937",
    fontSize: 15,
    fontWeight: "800",
  },
  resultFilterBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#bef264",
    alignItems: "center",
    justifyContent: "center",
  },
  resultFilterBadgeText: {
    color: "#14532d",
    fontSize: 13,
    fontWeight: "900",
  },
  resultSortWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  resultSortText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "800",
    flexShrink: 1,
  },
  resultSortArrow: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginTop: -1,
  },
  resultChipRow: {
    paddingHorizontal: 18,
    gap: 10,
    marginTop: 12,
    marginBottom: 6,
  },
  resultChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  resultChipActive: {
    borderColor: "#1f8ee6",
    backgroundColor: "#ecf6ff",
  },
  resultChipText: {
    color: "#1f2937",
    fontSize: 13,
    fontWeight: "700",
  },
  resultChipTextActive: {
    color: "#1f8ee6",
  },
  flightCard: {
    marginHorizontal: IS_SMALL_PHONE ? 14 : 18,
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  flightCardHighlight: {
    borderColor: "#ef4444",
    borderWidth: 2,
  },
  flightCardBanner: {
    backgroundColor: "#ef4444",
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  flightCardBannerText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    fontWeight: "900",
    flexShrink: 1,
  },
  flightCardBody: {
    paddingHorizontal: IS_SMALL_PHONE ? 10 : 12,
    paddingVertical: 10,
  },
  flightTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 8,
  },
  flightTimelineWrap: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    flex: 1,
    minWidth: 0,
  },
  flightTimeText: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 14 : 15,
    fontWeight: "900",
    lineHeight: 18,
  },
  flightCodeText: {
    color: "#6b7280",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
  },
  flightDurationWrap: {
    alignItems: "center",
    marginTop: 4,
    minWidth: IS_SMALL_PHONE ? 76 : 84,
  },
  flightDurationText: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "800",
  },
  flightDurationLine: {
    color: "#9ca3af",
    marginTop: -2,
    fontSize: 9,
    lineHeight: 12,
  },
  flightDurationSub: {
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "700",
    marginTop: -1,
  },
  flightPriceWrap: {
    alignItems: "flex-end",
    marginLeft: 4,
    marginTop: IS_SMALL_PHONE ? 2 : 0,
    minWidth: IS_SMALL_PHONE ? 92 : 122,
    maxWidth: IS_SMALL_PHONE ? 128 : 156,
    flexShrink: 0,
    flexBasis: IS_SMALL_PHONE ? 104 : 132,
  },
  flightPriceValue: {
    color: "#f97316",
    fontSize: IS_SMALL_PHONE ? 12 : 14,
    fontWeight: "900",
    lineHeight: IS_SMALL_PHONE ? 15 : 17,
    textAlign: "right",
    width: "100%",
  },
  flightPriceUnit: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 9 : 11,
    fontWeight: "700",
    textAlign: "right",
  },
  flightAirlineText: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 11 : 12,
    fontWeight: "800",
    marginTop: 12,
  },
  flightMetaText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 11 : 12,
    fontWeight: "700",
    marginTop: 6,
    lineHeight: IS_SMALL_PHONE ? 16 : 17,
  },
  flightTagRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  flightTagRed: {
    color: "#dc2626",
    borderColor: "#fca5a5",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: IS_SMALL_PHONE ? 11 : 13,
    fontWeight: "800",
    maxWidth: "100%",
  },
  flightTagBlue: {
    color: "#0284c7",
    borderColor: "#7dd3fc",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: IS_SMALL_PHONE ? 11 : 13,
    fontWeight: "800",
    flexShrink: 1,
    maxWidth: "100%",
  },
  filterOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.28)",
    justifyContent: "flex-end",
  },
  filterSheet: {
    height: "90%",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  filterHeaderRow: {
    height: 76,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  filterHeaderBtn: {
    minWidth: 64,
    height: 40,
    justifyContent: "center",
  },
  filterCloseText: {
    color: "#6b7280",
    fontSize: 28,
    lineHeight: 28,
  },
  filterTitle: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
  },
  filterResetText: {
    color: "#1d9bf0",
    textAlign: "right",
    fontSize: 16,
    fontWeight: "800",
  },
  filterSummaryText: {
    color: "#6b7280",
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  filterSectionLabel: {
    marginTop: 14,
    marginHorizontal: 18,
    color: "#374151",
    fontSize: 16,
    fontWeight: "500",
  },
  stopFilterRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
  },
  stopFilterChip: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
    paddingVertical: 12,
    alignItems: "center",
  },
  stopFilterChipActive: {
    backgroundColor: "#e6f3ff",
  },
  stopFilterChipText: {
    color: "#1d9bf0",
    fontSize: 13,
    fontWeight: "800",
  },
  stopFilterChipTextActive: {
    color: "#0284c7",
  },
  filterAirlineHeader: {
    marginTop: 14,
    marginHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterSelectAll: {
    color: "#1d9bf0",
    fontSize: 15,
    fontWeight: "800",
  },
  filterAirlineList: {
    flex: 1,
    marginTop: 8,
  },
  filterAirlineListContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  filterAirlineItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  filterCheckBox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  filterCheckBoxActive: {
    backgroundColor: "#e0f2fe",
    borderColor: "#0ea5e9",
  },
  filterCheckMark: {
    color: "#0284c7",
    fontSize: 14,
    fontWeight: "900",
    lineHeight: 14,
  },
  filterAirlineName: {
    flex: 1,
    color: "#111827",
    fontSize: 15,
    fontWeight: "600",
  },
  filterAirlinePrice: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "500",
  },
  filterSaveButton: {
    marginHorizontal: 16,
    marginBottom: 16,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#1796e6",
    alignItems: "center",
    justifyContent: "center",
  },
  filterSaveButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
  },
  seatsText: {
    color: "#6b7280",
    fontWeight: "700",
  },
  suggestionCard: {
    marginHorizontal: 18,
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(31,142,230,0.08)",
  },
  suggestionTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  suggestionCode: {
    color: "#1e2a36",
    fontWeight: "900",
    fontSize: 16,
  },
  suggestionPrice: {
    color: "#1f8ee6",
    fontWeight: "900",
    fontSize: 16,
  },
  suggestionRoute: {
    color: "#263238",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 8,
  },
  suggestionMeta: {
    color: "#77818d",
    fontSize: 13,
    marginTop: 8,
    lineHeight: 18,
  },
  statusCard: {
    marginHorizontal: 18,
    marginTop: 18,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 14,
  },
  statusText: {
    color: "#314255",
    lineHeight: 20,
  },
  flightListPageSafeArea: {
    flex: 1,
    backgroundColor: "#eef3f9",
  },
  flightListHeader: {
    backgroundColor: "#1ea4f2",
    paddingHorizontal: IS_SMALL_PHONE ? 12 : 16,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 10 : 8) : 10,
    paddingBottom: IS_SMALL_PHONE ? 8 : 10,
    paddingRight: IS_SMALL_PHONE ? 10 : 16,
    flexDirection: "row",
    alignItems: "center",
    minHeight: IS_SMALL_PHONE ? 64 : 72,
    gap: 8,
  },
  flightListBackButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  flightListBackText: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900",
    lineHeight: 24,
  },
  flightListHeaderTextWrap: {
    marginLeft: 8,
    marginRight: 6,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  flightListRouteText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 13 : 15,
    fontWeight: "900",
    lineHeight: IS_SMALL_PHONE ? 16 : 18,
    flexShrink: 1,
  },
  flightListMetaText: {
    color: "rgba(255,255,255,0.95)",
    fontSize: IS_SMALL_PHONE ? 10 : 12,
    fontWeight: "600",
    marginTop: 2,
    lineHeight: IS_SMALL_PHONE ? 13 : 15,
    flexShrink: 1,
  },
  flightListPageScroll: {
    flex: 1,
  },
  flightListPageContent: {
    paddingBottom: 22,
  },
  farePageSafeArea: {
    flex: 1,
    backgroundColor: "#eef6ff",
  },
  farePageHeader: {
    paddingHorizontal: IS_SMALL_PHONE ? 12 : 16,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 10 : 8) : 10,
    paddingBottom: IS_SMALL_PHONE ? 8 : 10,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    minHeight: IS_SMALL_PHONE ? 64 : 72,
  },
  farePageBackButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f3f4f6",
  },
  farePageBackText: {
    color: "#111827",
    fontSize: 24,
    fontWeight: "900",
    lineHeight: 24,
  },
  farePageHeaderTextWrap: {
    marginLeft: 8,
    marginRight: 6,
    flex: 1,
    minWidth: 0,
  },
  farePageRouteText: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 13 : 15,
    fontWeight: "900",
    minWidth: 0,
    lineHeight: IS_SMALL_PHONE ? 16 : 18,
  },
  farePageMetaText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 10 : 12,
    fontWeight: "600",
    marginTop: 2,
    lineHeight: IS_SMALL_PHONE ? 13 : 15,
  },
  farePageScroll: {
    flex: 1,
  },
  farePageContent: {
    padding: 16,
    paddingBottom: 24,
  },
  journeySummaryCard: {
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbeafe",
    overflow: "hidden",
  },
  journeySegmentBlock: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  journeySegmentTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
    flexWrap: "wrap",
  },
  journeySegmentChip: {
    color: "#166534",
    backgroundColor: "#d9f99d",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 12,
    fontWeight: "800",
  },
  journeySegmentDate: {
    color: "#111827",
    fontSize: 11,
    fontWeight: "800",
  },
  journeySegmentDivider: {
    color: "#d1d5db",
    fontSize: 11,
    fontWeight: "700",
  },
  journeySegmentMetaTop: {
    color: "#6b7280",
    fontSize: 11,
    fontWeight: "700",
  },
  journeySegmentStop: {
    color: "#6b7280",
    fontSize: 11,
    fontWeight: "700",
  },
  journeyTimelineRow: {
    flexDirection: "row",
    alignItems: "stretch",
    marginTop: 2,
  },
  journeyTimelineTimeCol: {
    width: 74,
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  journeyTimelineTime: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "900",
    lineHeight: 30,
  },
  journeyTimelineBarCol: {
    width: 26,
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  journeyTimelineDotTop: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 3,
    borderColor: "#1d9bf0",
    backgroundColor: "#ffffff",
  },
  journeyTimelineLine: {
    width: 3,
    flex: 1,
    backgroundColor: "#1d9bf0",
    marginVertical: 4,
  },
  journeyTimelineDotBottom: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#1d9bf0",
  },
  journeyTimelineCityCol: {
    flex: 1,
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  journeyTimelineCityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  journeyTimelineCityRowBottom: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  journeyTimelineAirlineRowMiddle: {
    marginTop: 6,
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    minWidth: 0,
  },
  journeyTimelineCityName: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flexShrink: 1,
  },
  journeyTimelineCityNameDestination: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    flexShrink: 1,
  },
  journeyTimelineCityCode: {
    color: "#6b7280",
    fontSize: 11,
    fontWeight: "800",
    backgroundColor: "#f3f4f6",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  journeyAirlineText: {
    color: "#111827",
    fontSize: 11,
    fontWeight: "900",
    flexShrink: 1,
    maxWidth: "78%",
  },
  journeyAirlineDivider: {
    color: "#d1d5db",
    fontSize: 10,
    fontWeight: "700",
  },
  journeyAirlineClass: {
    color: "#6b7280",
    fontSize: 10,
    fontWeight: "700",
    flexShrink: 1,
  },
  journeyAirlineCode: {
    color: "#6b7280",
    fontSize: 10,
    fontWeight: "800",
    flexShrink: 1,
  },
  journeySegmentMeta: {
    marginTop: 6,
    color: "#6b7280",
    fontSize: 10,
    fontWeight: "700",
  },
  journeyTagRow: {
    marginTop: 10,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    flexWrap: "wrap",
  },
  journeyTagRed: {
    color: "#dc2626",
    borderColor: "#fca5a5",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "800",
    maxWidth: "100%",
  },
  journeyTagBlue: {
    color: "#0284c7",
    borderColor: "#7dd3fc",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "800",
    flexGrow: 1,
    flexShrink: 1,
    maxWidth: "100%",
  },
  journeyTagMore: {
    color: "#111827",
    borderColor: "#d1d5db",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "800",
  },
  farePageSectionTitle: {
    marginTop: 16,
    marginBottom: 8,
    color: "#1f2937",
    fontSize: 16,
    fontWeight: "900",
  },
  fareSampleCard: {
    marginTop: 10,
    borderRadius: 18,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 14,
  },
  fareSampleCardSelected: {
    borderColor: "#1f8ee6",
    backgroundColor: "#eef7ff",
  },
  fareSampleTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  fareSampleHeaderWrap: {
    flex: 1,
  },
  fareSampleName: {
    color: "#4b5563",
    fontSize: 14,
    fontWeight: "500",
  },
  fareSamplePrice: {
    marginTop: 4,
    color: "#111827",
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "900",
  },
  fareSamplePriceUnit: {
    color: "#4b5563",
    fontSize: 13,
    fontWeight: "700",
  },
  fareSamplePickButton: {
    minWidth: 98,
    height: 40,
    borderRadius: 999,
    backgroundColor: "#1f9cf0",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  fareSamplePickButtonActive: {
    backgroundColor: "#0b79cb",
  },
  fareSamplePickButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  fareSamplePickButtonTextActive: {
    color: "#ffffff",
  },
  fareSampleFeatureList: {
    marginTop: 12,
    gap: 6,
  },
  fareSampleFeatureText: {
    color: "#111827",
    fontSize: 12,
    lineHeight: 19,
    fontWeight: "500",
  },
  fareSampleLearnMore: {
    marginTop: 10,
    color: "#0284c7",
    fontSize: 12,
    fontWeight: "800",
  },
  farePageFooter: {
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#dbe5f0",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
  },
  farePageFooterPrice: {
    color: "#f97316",
    fontSize: IS_SMALL_PHONE ? 20 : 24,
    fontWeight: "900",
    marginBottom: 8,
  },
  fareContinueButton: {
    height: 50,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1f8ee6",
  },
  fareContinueButtonText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 17 : 20,
    fontWeight: "800",
  },
  travelerPageSafeArea: {
    flex: 1,
    backgroundColor: "#e5e7eb",
  },
  travelerTopHeader: {
    backgroundColor: "#1f8ee6",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  travelerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  travelerBackBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  travelerBackText: {
    color: "#ffffff",
    fontSize: 28,
    lineHeight: 28,
  },
  travelerHeaderTitle: {
    flex: 1,
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
    minWidth: 0,
  },
  travelerStepText: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 13,
    fontWeight: "700",
    minWidth: 54,
    textAlign: "right",
  },
  travelerHeaderSub: {
    marginTop: 10,
    color: "rgba(255,255,255,0.95)",
    fontSize: IS_SMALL_PHONE ? 15 : 16,
    fontWeight: "600",
    minWidth: 0,
    flexShrink: 1,
  },
  travelerPageScroll: {
    flex: 1,
    fontSize: IS_SMALL_PHONE ? 11 : 12,
  },
  travelerPageContent: {
    flexShrink: 0,
    padding: 12,
    paddingBottom: 24,
  },
  travelerFlightCard: {
    fontSize: IS_SMALL_PHONE ? 11 : 12,
    borderRadius: 16,
    flexShrink: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    padding: 12,
  },
  travelerFlightBlock: {
    paddingBottom: 4,
  },
  travelerFlightTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  travelerFromToLabel: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "700",
  },
  travelerFlightMainRow: {
    marginTop: 8,
    flexDirection: "row",
    gap: 10,
  },
  travelerAirlineLogoMark: {
    width: 70,
    color: "#ef4444",
    fontSize: 9,
    fontWeight: "900",
    textAlign: "center",
    alignSelf: "center",
    textTransform: "lowercase",
  },
  travelerFlightMainRight: {
    flex: 1,
  },
  travelerRouteDateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  travelerTripChip: {
    color: "#166534",
    backgroundColor: "#d9f99d",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 12,
    fontWeight: "800",
  },
  travelerDateText: {
    color: "#374151",
    fontSize: 11,
    fontWeight: "800",
    flexShrink: 1,
    minWidth: 0,
  },
  travelerRouteCodeText: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
    lineHeight: 26,
    flexShrink: 1,
  },
  travelerTimeMetaText: {
    marginTop: 4,
    color: "#374151",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
  },
  travelerMetaDivider: {
    color: "#d1d5db",
    fontWeight: "700",
  },
  travelerFareMetaText: {
    marginTop: 4,
    color: "#6b7280",
    fontSize: 11,
    fontWeight: "700",
    flexShrink: 1,
  },
  travelerFlightBottomRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  travelerTagRow: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  travelerTagGreen: {
    color: "#16a34a",
    borderWidth: 2,
    borderColor: "#84cc16",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: "800",
  },
  travelerTagGray: {
    color: "#6b7280",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: "700",
  },
  travelerExpandBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#d8f0ff",
    alignItems: "center",
    justifyContent: "center",
  },
  travelerExpandBtnText: {
    color: "#1f8ee6",
    fontSize: 24,
    lineHeight: 24,
    fontWeight: "900",
  },
  travelerSectionCard: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d1d5db",
    padding: 12,
  },
  travelerSectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  travelerPassengerHintBanner: {
    marginTop: 12,
    backgroundColor: "#ecf5fb",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  travelerPassengerHintIcon: {
    color: "#1f8ee6",
    fontSize: 24,
    lineHeight: 24,
    fontWeight: "800",
  },
  travelerPassengerHintText: {
    color: "#374151",
    fontSize: 13,
    fontWeight: "500",
  },
  travelerPassengerItem: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  travelerPassengerItemFilled: {
    borderColor: "#86efac",
    backgroundColor: "#f0fdf4",
  },
  travelerPassengerCheckBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "#d1d5db",
    backgroundColor: "#f3f4f6",
    marginRight: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  travelerPassengerCheckBoxFilled: {
    borderColor: "#22c55e",
    backgroundColor: "#22c55e",
  },
  travelerPassengerIcon: {
    color: "#1f8ee6",
    fontSize: 23,
    marginRight: 10,
  },
  travelerPassengerName: {
    flex: 1,
    color: "#111827",
    fontSize: 16,
    fontWeight: "800",
  },
  travelerPassengerEditWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  travelerPassengerEditText: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "800",
  },
  travelerPassengerEditIcon: {
    color: "#6b7280",
    fontSize: 22,
    lineHeight: 22,
    fontWeight: "700",
  },
  travelerPassengerPlus: {
    color: "#1f8ee6",
    fontSize: 26,
    fontWeight: "700",
  },
  travelerAddPassengerRow: {
    marginTop: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
  },
  travelerAddPassengerText: {
    color: "#1f8ee6",
    fontSize: 16,
    fontWeight: "800",
  },
  travelerStandaloneTitle: {
    marginTop: 14,
    marginLeft: 10,
    color: "#111827",
    fontSize: 19,
    fontWeight: "500",
  },
  travelerContactCard: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    overflow: "hidden",
    position: 'relative',
    zIndex: 50,
  },
  travelerContactTopRow: {
    backgroundColor: "#d8f0ff",
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  travelerContactAvatar: {
    color: "#6b7280",
    fontSize: 30,
  },
  travelerContactLogin: {
    color: "#1f2937",
    fontSize: 16,
    fontWeight: "700",
  },
  travelerContactHint: {
    color: "#6b7280",
    fontSize: 13,
    marginTop: 10,
    marginHorizontal: 12,
  },
  travelerContactInputRow: {
    marginHorizontal: 12,
    marginTop: 10,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 60,
    position: 'relative',
    pointerEvents: 'auto',
  },
  travelerContactInputText: {
    color: "#6b7280",
    fontSize: 16,
  },
  travelerContactFilledRow: {
    marginHorizontal: 12,
    marginTop: 10,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f0f9ff",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#bae6fd",
    zIndex: 60,
    position: 'relative',
    pointerEvents: 'auto',
  },
  travelerContactFilledName: {
    color: "#0369a1",
    fontSize: 16,
    fontWeight: "700",
  },
  travelerContactFilledMeta: {
    color: "#0284c7",
    fontSize: 13,
    marginTop: 2,
    flexShrink: 1,
  },
  travelerBaggageCard: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    overflow: "hidden",
  },
  travelerBaggageHeaderRow: {
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  travelerBaggageTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  travelerBaggageDesc: {
    marginTop: 8,
    marginHorizontal: 12,
    color: "#1f2937",
    fontSize: 14,
    lineHeight: 22,
  },
  travelerBaggageCurrentTitle: {
    marginTop: 8,
    marginHorizontal: 12,
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
  },
  travelerBaggageRoundTripGrid: {
    marginTop: 12,
    marginHorizontal: 12,
    flexDirection: IS_SMALL_PHONE ? "column" : "row",
    gap: 10,
  },
  travelerBaggageLegCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    backgroundColor: "#f8fafc",
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  travelerBaggageLegRoute: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
  },
  travelerBaggageLegMeta: {
    marginTop: 8,
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "700",
  },
  travelerBaggageRoundTripFooter: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  travelerBaggageTripRow: {
    marginTop: 12,
    marginHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  travelerBaggageRoute: {
    color: "#374151",
    fontSize: 15,
    fontWeight: "700",
  },
  travelerBaggageAirlineRow: {
    marginTop: 8,
    marginHorizontal: 12,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  travelerBaggageDetailLink: {
    color: "#1f8ee6",
    fontSize: 13,
    fontWeight: "800",
    flex: 1,
    textAlign: "right",
    minWidth: 0,
  },
  travelerBaggageDivider: {
    height: 1,
    backgroundColor: "#d1d5db",
  },
  travelerPassengerBaggageTitle: {
    marginTop: 10,
    marginHorizontal: 12,
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
  },
  travelerBaggageMetricRow: {
    marginHorizontal: 12,
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  travelerBaggageMetricLabel: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "600",
  },
  travelerBaggageMetricValue: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "800",
  },
  travelerBaggageOptionRow: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 10,
  },
  travelerBaggageOptionChip: {
    width: IS_SMALL_PHONE ? 106 : 118,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    backgroundColor: "#ffffff",
  },
  travelerBaggageOptionChipActive: {
    borderColor: "#1f8ee6",
    backgroundColor: "#e6f5ff",
  },
  travelerBaggageOptionTop: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },
  travelerBaggageOptionTopActive: {
    color: "#0369a1",
  },
  travelerBaggageOptionBottom: {
    marginTop: 3,
    color: "#111827",
    fontSize: 11,
    fontWeight: "700",
  },
  travelerBaggageOptionBottomActive: {
    color: "#0369a1",
  },
  travelerSeatCard: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d1d5db",
    overflow: "hidden",
  },
  travelerSeatTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  travelerSeatIcon: {
    fontSize: 28,
  },
  travelerSeatTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "500",
  },
  travelerSeatDesc: {
    marginTop: 10,
    marginHorizontal: 14,
    marginBottom: 14,
    color: "#6b7280",
    fontSize: 14,
    lineHeight: 21,
  },
  travelerSeatBottomRow: {
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  travelerSeatBottomRowSelected: {
    backgroundColor: "#e8f1fa",
  },
  travelerSeatSelectedText: {
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "500",
    flexShrink: 1,
  },
  travelerSeatPriceText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 13 : 15,
    fontWeight: "500",
  },
  travelerSeatPriceValue: {
    color: "#f97316",
    fontSize: IS_SMALL_PHONE ? 16 : 18,
    fontWeight: "900",
  },
  travelerSeatPickBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  travelerSeatPickText: {
    color: "#1f8ee6",
    fontSize: 18,
    fontWeight: "800",
  },
  travelerBottomBar: {
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
    paddingHorizontal: IS_SMALL_PHONE ? 12 : 14,
    paddingTop: IS_SMALL_PHONE ? 8 : 10,
    paddingBottom: IS_SMALL_PHONE ? 12 : 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  travelerBottomInfo: {
    flex: 1,
    minWidth: 0,
  },
  travelerBottomLabel: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  travelerBottomPrice: {
    marginTop: 2,
    color: "#f97316",
    fontSize: IS_SMALL_PHONE ? 18 : 20,
    fontWeight: "900",
    flexShrink: 1,
  },
  travelerContinueBtn: {
    minWidth: IS_SMALL_PHONE ? 96 : 116,
    height: IS_SMALL_PHONE ? 48 : 54,
    borderRadius: 999,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 18,
  },
  travelerContinueBtnDisabled: {
    backgroundColor: "#9fc6ef",
    opacity: 0.9,
  },
  travelerContinueText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 16 : 18,
    fontWeight: "800",
  },
  adultFormSafeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  adultFormHeader: {
    height: 74,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  adultFormCloseBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  adultFormCloseText: {
    color: "#6b7280",
    fontSize: 38,
    lineHeight: 38,
  },
  adultFormTitle: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "900",
  },
  adultFormScroll: {
    flex: 1,
  },
  adultFormContent: {
    padding: 12,
    paddingBottom: 90,
  },
  adultGuideCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 12,
  },
  adultGuideTitle: {
    color: "#1f2937",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 8,
  },
  adultGuideText: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 25,
    marginBottom: 4,
  },
  adultFieldBlock: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  adultFieldInput: {
    height: 52,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    color: "#111827",
    fontSize: 16,
    marginTop: 6,
    backgroundColor: "#f9fafb",
  },
  adultFieldInputRequired: {
    borderColor: "#fca5a5",
    backgroundColor: "#fff5f5",
  },
  adultFieldLabel: {
    marginTop: 16,
    color: "#374151",
    fontSize: 14,
    fontWeight: "600",
  },
  adultSelectField: {
    minHeight: 68,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  adultSelectLabel: {
    color: "#6b7280",
    fontSize: 19,
    marginBottom: 6,
  },
  adultSelectValue: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "500",
  },
  adultSelectValuePlaceholder: {
    color: "#9ca3af",
  },
  adultSelectChevron: {
    color: "#1f8ee6",
    fontSize: 28,
    lineHeight: 28,
    fontWeight: "800",
  },
  adultFieldHint: {
    marginTop: 8,
    color: "#9ca3af",
    fontSize: 13,
    lineHeight: 20,
  },
  adultFormBottomBar: {
    height: 68,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  adultFormSaveBtn: {
    width: "100%",
    height: 48,
    borderRadius: 12,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
  },
  adultFormSaveText: {
    color: "#ffffff",
    fontSize: 19,
    fontWeight: "800",
  },
  contactFormSafeArea: {
    flex: 1,
    backgroundColor: "#e5e7eb",
  },
  contactFormHeader: {
    minHeight: IS_SMALL_PHONE ? 70 : 74,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 14 : 12) : 0,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  contactFormCloseBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  contactFormCloseText: {
    color: "#6b7280",
    fontSize: 38,
    lineHeight: 38,
  },
  contactFormHeaderTitle: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 18 : 22,
    fontWeight: "900",
    flex: 1,
    textAlign: "center",
  },
  contactFormScroll: {
    flex: 1,
  },
  contactFormContent: {
    padding: 12,
    paddingBottom: 28,
  },
  contactImportantCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 12,
  },
  contactImportantTitle: {
    color: "#1f2937",
    fontSize: 20,
    fontWeight: "900",
  },
  contactImportantText: {
    marginTop: 10,
    color: "#374151",
    fontSize: 15,
    lineHeight: 30,
  },
  contactInput: {
    height: 56,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    color: "#111827",
    fontSize: 17,
    marginTop: 18,
    paddingVertical: 0,
  },
  contactHintText: {
    marginTop: 8,
    color: "#9ca3af",
    fontSize: 13,
    lineHeight: 20,
  },
  contactFieldLabel: {
    marginTop: 18,
    color: "#6b7280",
    fontSize: 17,
    fontWeight: "500",
  },
  contactPhoneRow: {
    flexDirection: "row",
    gap: 12,
  },
  contactInputCountryCode: {
    flex: 1,
    fontSize: 17,
  },
  contactInputPhone: {
    flex: 3,
  },
  contactInputError: {
    borderColor: "#ef4444",
    borderWidth: 1.5,
  },
  contactErrorText: {
    color: "#ef4444",
    fontSize: 12,
    marginTop: 4,
    marginBottom: 4,
  },
  contactSaveButton: {
    marginTop: 16,
    height: 58,
    borderRadius: 999,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
  },
  contactSaveButtonText: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "800",
  },
  bookingOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  bookingSheet: {
    height: "92%",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: "hidden",
  },
  bookingHandle: {
    width: 64,
    height: 6,
    borderRadius: 99,
    backgroundColor: "#e5e7eb",
    alignSelf: "center",
    marginTop: 12,
    marginBottom: 10,
  },
  bookingHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#d1d5db",
    flexWrap: "wrap",
    gap: 8,
  },
  bookingHeaderTitle: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 20 : 24,
    fontWeight: "900",
    flexShrink: 1,
    minWidth: 0,
  },
  bookingCloseBtn: {
    width: IS_SMALL_PHONE ? 48 : 56,
    height: IS_SMALL_PHONE ? 48 : 56,
    borderRadius: IS_SMALL_PHONE ? 24 : 28,
    backgroundColor: "#d8f0ff",
    alignItems: "center",
    justifyContent: "center",
  },
  bookingCloseText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 34 : 42,
    lineHeight: IS_SMALL_PHONE ? 34 : 42,
  },
  bookingTabsRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#d1d5db",
  },
  bookingTabItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 14,
  },
  bookingTabText: {
    color: "#6b7280",
    fontSize: 17,
    fontWeight: "800",
  },
  bookingTabTextActive: {
    color: "#1f8ee6",
  },
  bookingTabUnderlineWrap: {
    height: 4,
    backgroundColor: "#ffffff",
  },
  bookingTabUnderline: {
    width: "50%",
    height: 4,
    backgroundColor: "#1f9cf0",
  },
  bookingTabUnderlineRight: {
    marginLeft: "50%",
  },
  bookingScroll: {
    flex: 1,
  },
  bookingContent: {
    paddingBottom: 24,
  },
  bookingSectionHeader: {
    backgroundColor: "#f3f4f6",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  bookingSectionHeaderText: {
    color: "#374151",
    fontSize: 18,
    fontWeight: "900",
  },
  bookingFlightTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    flexWrap: "wrap",
    gap: 6,
  },
  bookingFlightCodeText: {
    color: "#374151",
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontWeight: "800",
    flexShrink: 1,
  },
  bookingFlightClassText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontWeight: "800",
    flexShrink: 1,
    textAlign: "right",
  },
  bookingFlightTimelineWrap: {
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  bookingTimelineItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    flexWrap: "wrap",
    gap: 8,
  },
  bookingAirportCodePill: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "800",
    backgroundColor: "#f3f4f6",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 10,
  },
  bookingTimelineTextWrap: {
    flex: 1,
  },
  bookingAirportCity: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 16 : 18,
    fontWeight: "800",
    flexShrink: 1,
  },
  bookingAirportName: {
    marginTop: 2,
    color: "#6b7280",
    fontSize: 12,
  },
  bookingTimeWrap: {
    alignItems: "flex-end",
  },
  bookingTimeText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    fontWeight: "700",
  },
  bookingDateText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 11 : 12,
    marginTop: 2,
  },
  bookingDurationRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  bookingDurationText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    flexShrink: 1,
  },
  bookingPolicyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    flexWrap: "wrap",
    gap: 8,
  },
  bookingPolicyOk: {
    color: "#16a34a",
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontWeight: "800",
    flexShrink: 1,
  },
  bookingPolicyLink: {
    color: "#1f8ee6",
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontWeight: "900",
    flexShrink: 1,
  },
  bookingPassengerInfoRow: {
    flexDirection: IS_SMALL_PHONE ? "column" : "row",
    justifyContent: "space-between",
    alignItems: IS_SMALL_PHONE ? "flex-start" : "stretch",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    gap: 8,
  },
  bookingPassengerName: {
    color: "#111827",
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontWeight: "900",
    marginBottom: 6,
  },
  bookingPassengerSub: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    marginBottom: 4,
  },
  bookingPassengerValueWrap: {
    alignItems: IS_SMALL_PHONE ? "flex-start" : "flex-end",
    paddingTop: IS_SMALL_PHONE ? 0 : 24,
  },
  bookingPassengerValue: {
    color: "#374151",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    marginBottom: 6,
  },
  bookingPriceRow: {
    flexDirection: IS_SMALL_PHONE ? "column" : "row",
    justifyContent: "space-between",
    alignItems: IS_SMALL_PHONE ? "flex-start" : "center",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingVertical: 10,
    gap: 4,
  },
  bookingPriceLabel: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    flex: 1,
    paddingRight: 12,
    flexShrink: 1,
  },
  bookingPriceValue: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    fontWeight: "500",
    flexShrink: 1,
    textAlign: IS_SMALL_PHONE ? "left" : "right",
  },
  bookingTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingVertical: 12,
    flexWrap: "wrap",
    gap: 6,
  },
  bookingTotalLabel: {
    color: "#374151",
    fontSize: IS_SMALL_PHONE ? 16 : 19,
    fontWeight: "700",
    flexShrink: 1,
  },
  bookingTotalValue: {
    color: "#374151",
    fontSize: IS_SMALL_PHONE ? 16 : 19,
    fontWeight: "700",
    flexShrink: 1,
  },
  bookingPromoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 20,
    paddingTop: 2,
    paddingBottom: 12,
    flexWrap: "wrap",
    gap: 6,
  },
  bookingPromoLabel: {
    color: "#1d4ed8",
    fontSize: IS_SMALL_PHONE ? 13 : 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  bookingPromoValue: {
    color: "#1d4ed8",
    fontSize: IS_SMALL_PHONE ? 13 : 15,
    fontWeight: "800",
    flexShrink: 1,
  },
  bookingRewardRow: {
    marginTop: 8,
    backgroundColor: "#ecf5fb",
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  bookingRewardText: {
    color: "#1f8ee6",
    fontSize: 15,
    lineHeight: 24,
  },
  bookingInsuranceCard: {
    marginHorizontal: 20,
    marginVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    padding: 14,
  },
  bookingInsuranceTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
  },
  bookingInsuranceDesc: {
    marginTop: 8,
    color: "#6b7280",
    fontSize: 15,
    lineHeight: 22,
  },
  bookingInsurancePrice: {
    marginTop: 10,
    color: "#f97316",
    fontSize: 20,
    fontWeight: "900",
  },
  bookingConfirmWrap: {
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  bookingConfirmButton: {
    height: 54,
    borderRadius: 14,
    backgroundColor: "#f97316",
    alignItems: "center",
    justifyContent: "center",
  },
  bookingConfirmText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
  },
  pickerOverlayInline: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
    zIndex: 10,
  },
  pickerBackdrop: {
    flex: 1,
  },
  genderSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 10,
    paddingBottom: 18,
  },
  genderSheetHandle: {
    width: 46,
    height: 6,
    borderRadius: 99,
    backgroundColor: "#d1d5db",
    alignSelf: "center",
    marginBottom: 10,
  },
  genderSheetTitle: {
    color: "#111827",
    fontSize: 22,
    textAlign: "center",
    fontWeight: "900",
    marginBottom: 10,
  },
  genderOptionRow: {
    height: 62,
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    paddingHorizontal: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  genderOptionRadio: {
    color: "#1f8ee6",
    fontSize: 26,
    width: 28,
    textAlign: "center",
  },
  genderOptionText: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "500",
  },
  genderDoneButton: {
    marginTop: 12,
    marginHorizontal: 16,
    height: 56,
    borderRadius: 10,
    paddingHorizontal: IS_SMALL_PHONE ? 12 : 16,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 10 : 8) : 10,
    paddingBottom: IS_SMALL_PHONE ? 8 : 10,
  },
  genderDoneButtonText: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "800",
    minHeight: IS_SMALL_PHONE ? 64 : 72,
  },
  countryPickerSafeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  countrySearchBarWrap: {
    backgroundColor: "#1f8ee6",
    paddingHorizontal: 10,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  countrySearchInputWrap: {
    flex: 1,
    height: 52,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  countrySearchIcon: {
    color: "#9ca3af",
    fontSize: 24,
    marginLeft: 8,
    marginRight: 6,
  },
  countrySearchInput: {
    flex: 1,
    color: "#111827",
    fontSize: 17,
  },
  countryCancelText: {
    fontSize: IS_SMALL_PHONE ? 13 : 15,
    color: "#ffffff",
    fontWeight: "700",
    lineHeight: IS_SMALL_PHONE ? 16 : 18,
  },
  countryListScroll: {
    flex: 1,
  },
  countryListContent: {
    paddingBottom: 20,
  },
  countryItemRow: {
    height: 62,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  countryItemText: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "500",
  },
  seatFormSafeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  seatHeaderArea: {
    backgroundColor: "#1f8ee6",
    paddingHorizontal: 12,
    paddingTop: Platform.OS === "ios" ? (IS_SMALL_PHONE ? 16 : 14) : 10,
    paddingBottom: IS_SMALL_PHONE ? 10 : 12,
  },
  seatHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  seatHeaderTitle: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontSize: IS_SMALL_PHONE ? 10 : 11,
    textAlign: "center",
    textAlign: "right",
  },
  seatHeaderSub: {
    color: "rgba(255,255,255,0.75)",
    fontSize: IS_SMALL_PHONE ? 10 : 12,
    marginTop: 2,
    textAlign: "center",
  },
  seatPassengerCard: {
    marginTop: 12,
    width: IS_SMALL_PHONE ? 156 : 180,
    backgroundColor: "#ffffff",
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#f97316",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  seatPassengerName: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "700",
  },
  seatPassengerSub: {
    marginTop: 4,
    color: "#6b7280",
    fontSize: 11,
  },
  seatFlightInfoCard: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  seatLegTabsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  seatLegTab: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#ffffff",
  },
  seatLegTabActive: {
    borderColor: "#1f8ee6",
    backgroundColor: "#ecf6ff",
  },
  seatLegTabText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "700",
  },
  seatLegTabTextActive: {
    color: "#1f8ee6",
  },
  seatFlightInfoTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  seatFlightInfoTextWrap: {
    flex: 1,
  },
  seatFlightRouteText: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  seatFlightMetaText: {
    marginTop: 2,
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "600",
  },
  seatDetailLink: {
    color: "#1f8ee6",
    fontSize: 16,
    fontWeight: "800",
  },
  seatFlightStatusRow: {
    marginTop: 8,
    flexDirection: "row",
    gap: 12,
    flexWrap: "wrap",
  },
  seatStatusUnavailable: {
    color: "#6b7280",
    fontSize: 11,
    fontWeight: "600",
  },
  seatStatusRefund: {
    color: "#16a34a",
    fontSize: 11,
    fontWeight: "700",
  },
  seatMapScroll: {
    flex: 1,
  },
  seatMapContent: {
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 120,
  },
  seatColumnHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    gap: 10,
  },
  seatHeaderLeftCols: {
    width: IS_SMALL_PHONE ? 144 : 168,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  seatHeaderRightCols: {
    width: IS_SMALL_PHONE ? 144 : 168,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  seatHeaderRowNumberSpace: {
    width: 28,
  },
  seatColHeaderText: {
    color: "#6b7280",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    width: IS_SMALL_PHONE ? 40 : 48,
    textAlign: "center",
  },
  seatRowWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginBottom: 6,
  },
  seatSideCols: {
    width: IS_SMALL_PHONE ? 144 : 168,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  seatRowNumberText: {
    width: 28,
    color: "#6b7280",
    fontSize: 14,
    textAlign: "center",
  },
  seatCell: {
    width: IS_SMALL_PHONE ? 40 : 48,
    height: IS_SMALL_PHONE ? 36 : 40,
    borderRadius: 8,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
  },
  seatCellDisabled: {
    backgroundColor: "#cfd8dc",
  },
  seatCellSelected: {
    backgroundColor: "#f97316",
  },
  seatCellText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 14 : 16,
    fontWeight: "800",
  },
  seatCellTextDisabled: {
    color: "#ffffff",
  },
  seatBottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
    paddingHorizontal: IS_SMALL_PHONE ? 10 : 12,
    paddingVertical: IS_SMALL_PHONE ? 8 : 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  seatBottomLabel: {
    color: "#6b7280",
    fontSize: 16,
    fontWeight: "500",
  },
  seatBottomPrice: {
    marginTop: 3,
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },
  seatSaveBtn: {
    minWidth: IS_SMALL_PHONE ? 86 : 110,
    height: IS_SMALL_PHONE ? 48 : 58,
    borderRadius: IS_SMALL_PHONE ? 8 : 10,
    backgroundColor: "#1f8ee6",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  seatSaveBtnText: {
    color: "#ffffff",
    fontSize: IS_SMALL_PHONE ? 13 : 16,
    fontWeight: "800",
  },
  bottomNav: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 10,
    paddingBottom: 18,
    borderTopWidth: 1,
    borderTopColor: "#e3e8ef",
  },
  bottomNavItemActive: {
    alignItems: "center",
    opacity: 1,
    flex: 1,
  },
  bottomNavItem: {
    alignItems: "center",
    opacity: 0.45,
    flex: 1,
  },
  bottomNavIconActive: {
    fontSize: 20,
    color: "#1f8ee6",
    fontWeight: "900",
  },
  bottomNavIcon: {
    fontSize: 20,
    color: "#8a8a8a",
    fontWeight: "900",
  },
  bottomNavLabelActive: {
    color: "#1f8ee6",
    marginTop: 4,
    fontSize: 11,
    fontWeight: "700",
  },
  bottomNavLabel: {
    color: "#7b7b7b",
    marginTop: 4,
    fontSize: 11,
    fontWeight: "700",
  },
  discoverPage: {
    flex: 1,
    backgroundColor: "#f5f8fc",
  },
  discoverTopBar: {
    height: 70,
    backgroundColor: "#1f96ef",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  discoverTopIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  discoverTopIcon: {
    color: "#ffffff",
    fontSize: 23,
    fontWeight: "900",
  },
  discoverTopTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  discoverTopIconSpacer: {
    width: 40,
    height: 40,
  },
  discoverHero: {
    backgroundColor: "#1f96ef",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
  },
  discoverHeroTitle: {
    color: "#ffffff",
    fontSize: 21,
    lineHeight: 28,
    fontWeight: "900",
    marginTop: 6,
  },
  discoverHeroText: {
    color: "#eaf6ff",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    marginTop: 10,
  },
  discoverCard: {
    marginTop: 18,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    boxShadow: "0px 6px 14px rgba(15,23,42,0.12)",
    elevation: 4,
  },
  discoverFieldRow: {
    flexDirection: "row",
    gap: 14,
  },
  discoverFieldHalf: {
    flex: 1,
  },
  discoverFieldLabel: {
    color: "#2f2f2f",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
  },
  discoverFieldBox: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d8dbe2",
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  discoverFieldInput: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d8dbe2",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: "#1f1f1f",
    fontSize: 14,
    fontWeight: "700",
  },
  discoverFieldBoxFull: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d8dbe2",
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  discoverFieldIcon: {
    color: "#2f2f2f",
    fontSize: 18,
    fontWeight: "900",
  },
  discoverFieldValue: {
    color: "#1f1f1f",
    fontSize: 14,
    fontWeight: "700",
    flex: 1,
  },
  discoverSingleField: {
    marginTop: 14,
  },
  discoverQuickList: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dbe4ef",
    backgroundColor: "#f8fbff",
    overflow: "hidden",
  },
  discoverQuickItem: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e6edf5",
    justifyContent: "center",
  },
  discoverQuickItemText: {
    color: "#1f2937",
    fontSize: 13,
    fontWeight: "700",
  },
  discoverSearchButton: {
    marginTop: 20,
    height: 56,
    borderRadius: 999,
    backgroundColor: "#ff6a1a",
    alignItems: "center",
    justifyContent: "center",
  },
  discoverSearchButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
  },
  discoverResultsTopBar: {
    backgroundColor: "#1f96ef",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 14,
  },
  discoverResultsBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  discoverResultsBackIcon: {
    color: "#ffffff",
    fontSize: 23,
    fontWeight: "900",
  },
  discoverResultsTitleWrap: {
    flex: 1,
    paddingHorizontal: 10,
  },
  discoverResultsTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  discoverResultsSubtitle: {
    marginTop: 2,
    color: "rgba(255,255,255,0.88)",
    fontSize: 11,
    fontWeight: "600",
  },
  discoverResultsMenuSpacer: {
    width: 36,
    height: 36,
  },
  discoverFilterPanel: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  discoverFilterRow: {
    flexDirection: "row",
    gap: 12,
  },
  discoverFilterHalf: {
    flex: 1,
  },
  discoverFilterLabel: {
    color: "#2f2f2f",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
  },
  discoverFilterBox: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  discoverFilterBoxText: {
    color: "#1f1f1f",
    fontSize: 14,
    fontWeight: "700",
    flex: 1,
  },
  discoverFilterChevron: {
    color: "#5b7ca8",
    fontSize: 18,
    fontWeight: "900",
    marginLeft: 8,
  },
  discoverChipRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  discoverSortChip: {
    height: 46,
    paddingHorizontal: 16,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  discoverSortChipText: {
    color: "#2f2f2f",
    fontSize: 14,
    fontWeight: "700",
  },
  discoverSortChipIcon: {
    color: "#1f8ee6",
    fontSize: 16,
    fontWeight: "900",
  },
  discoverLocationChip: {
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 23,
    backgroundColor: "#1f96ef",
    alignItems: "center",
    justifyContent: "center",
  },
  discoverLocationChipText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  discoverResultsScroll: {
    flex: 1,
  },
  discoverResultsContent: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 30,
    gap: 12,
  },
  discoverBannerCard: {
    height: 204,
    borderRadius: 0,
    overflow: "hidden",
    backgroundColor: "#79b7ea",
    justifyContent: "center",
    alignItems: "center",
    marginHorizontal: 14,
    marginTop: 12,
  },
  discoverBannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.08)",
  },
  discoverBannerCity: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900",
    textAlign: "center",
  },
  discoverBannerSub: {
    marginTop: 6,
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    paddingHorizontal: 16,
  },
  discoverResultCard: {
    backgroundColor: "#ffffff",
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#eceff3",
  },
  discoverResultLeft: {
    flex: 1,
    paddingRight: 14,
  },
  discoverResultRoute: {
    color: "#2f2f2f",
    fontSize: 16,
    fontWeight: "900",
  },
  discoverResultDay: {
    marginTop: 8,
    color: "#7b7b7b",
    fontSize: 12,
    fontWeight: "700",
  },
  discoverResultMeta: {
    marginTop: 8,
    color: "#6b7280",
    fontSize: 12,
    lineHeight: 18,
  },
  discoverResultRight: {
    alignItems: "flex-end",
    minWidth: IS_SMALL_PHONE ? 82 : 96,
    maxWidth: "42%",
    flexShrink: 1,
  },
  discoverResultLabel: {
    color: "#7b7b7b",
    fontSize: 12,
    fontWeight: "700",
  },
  discoverResultPrice: {
    color: "#ff6a1a",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 6,
    textAlign: "right",
  },
  discoverResultAction: {
    marginTop: 18,
    color: "#1f6fbf",
    fontSize: 14,
    fontWeight: "800",
  },
  discoverMapButton: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 20,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#1f96ef",
    boxShadow: "0px 4px 10px rgba(15,23,42,0.14)",
    elevation: 4,
  },
  discoverMapButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  discoverMapIcon: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },

  // ── Seat redesign styles ──
  planeNoseCap: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  planeNoseShape: { width: 60, height: 30, backgroundColor: '#e5e7eb', borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  planeTailCap: { height: 30, backgroundColor: '#e5e7eb', marginHorizontal: 20, borderBottomLeftRadius: 20, borderBottomRightRadius: 20, marginBottom: 8 },
  cabinSection: { marginHorizontal: 12, marginBottom: 6, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, elevation: 2 },
  cabinLabelBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8 },
  cabinLabelText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  cabinFeeChip: { backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  cabinFeeChipText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  seatColHeaderWrap: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#f9fafb' },
  seatColHeader: { flex: 1, alignItems: 'center' },
  seatColHeaderTxt: { fontSize: 11, color: '#6b7280', fontWeight: '600' },
  seatAisleHeader: { width: 36 },
  planeRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 3 },
  seatGroup: { flex: 1, flexDirection: 'row', gap: 3 },
  seatBtn: { flex: 1, height: 36, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  seatBtnDisabled: { backgroundColor: '#e5e7eb', borderColor: '#d1d5db' },
  seatBtnTxt: { fontSize: 11, fontWeight: '600', color: '#374151' },
  seatBtnTxtDisabled: { color: '#9ca3af' },
  seatRowNumWrap: { width: 36, alignItems: 'center' },
  seatRowNum: { fontSize: 11, color: '#9ca3af' },
  seatLegendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, paddingVertical: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  seatLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  seatLegendDot: { width: 14, height: 14, borderRadius: 3 },
  seatLegendText: { fontSize: 11, color: '#6b7280' },

  // ── Payment QR Modal styles ──
  payQRPage: { flex: 1, backgroundColor: '#f8fafc' },
  payQRHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: Platform.OS === 'ios' ? (IS_SMALL_PHONE ? 16 : 14) : 14, paddingBottom: IS_SMALL_PHONE ? 10 : 14, backgroundColor: '#0f172a' },
  payQRBackBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  payQRBackTxt: { color: '#fff', fontSize: 18, fontWeight: '700' },
  payQRTitle: { color: '#fff', fontSize: IS_SMALL_PHONE ? 15 : 17, fontWeight: '700', textAlign: 'center', flex: 1, minWidth: 0 },
  payQRContent: { padding: 16, gap: 14 },
  payQRTimerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#e0f2fe', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  payQRTimerRowExpired: { backgroundColor: '#fee2e2' },
  payQRTimerLabel: { fontSize: 13, color: '#0369a1', fontWeight: '600' },
  payQRTimerText: { fontSize: 22, fontWeight: '800', color: '#0369a1', letterSpacing: 1 },
  payQRTimerTextExpired: { color: '#dc2626' },
  payQRAmountCard: { backgroundColor: '#fff', borderRadius: 14, padding: 16, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  payQRAmountLabel: { fontSize: 13, color: '#6b7280', marginBottom: 4 },
  payQRAmountValue: { fontSize: IS_SMALL_PHONE ? 20 : 24, fontWeight: '800', color: '#0f172a', marginBottom: 12 },
  payQRBreakdown: { borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingTop: 10, gap: 6 },
  payQRBreakRow: { flexDirection: 'row', justifyContent: 'space-between' },
  payQRBreakLabel: { fontSize: 13, color: '#6b7280' },
  payQRBreakValue: { fontSize: 13, color: '#374151', fontWeight: '600' },
  payQRBreakTotalRow: { borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 8, marginTop: 2 },
  payQRBreakLabelTotal: { fontSize: 14, color: '#0f172a', fontWeight: '800' },
  payQRBreakValueTotal: { fontSize: 14, color: '#0f172a', fontWeight: '900' },
  payQRCodeSection: { backgroundColor: '#fff', borderRadius: 14, padding: 20, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  payPromoSection: { marginTop: 12, marginBottom: 8, marginHorizontal: 0, paddingHorizontal: 0 },
  payPromoLabel: { fontSize: 13, color: '#6b7280', marginBottom: 6 },
  payPromoRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  payPromoChipsRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  bookingUsePromoSection: { marginTop: 12, marginBottom: 12 },
  bookingUsePromoLabel: { fontSize: 13, color: '#6b7280', marginBottom: 6 },
  bookingUsePromoRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  bookingPromoInput: { flex: 1, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, padding: 8, color: '#111827' },
  bookingPromoApplyBtn: { backgroundColor: '#2563eb', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, marginLeft: 8 },
  bookingPromoApplyBtnSuccess: { backgroundColor: '#16a34a' },
  bookingPromoApplyText: { color: '#fff', fontWeight: '700' },
  bookingPromoApplyTextSuccess: { color: '#fff' },
  bookingPromoChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  promoChip: { backgroundColor: '#eef2ff', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  promoChipText: { color: '#1e40af', fontWeight: '700' },
  payQRCodeWrap: { position: 'relative', padding: 12, borderRadius: 12, borderWidth: 2, borderColor: '#e2e8f0' },
  payQRCodeBlurred: { opacity: 0.15 },
  payQRExpiredOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.85)', borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 10, zIndex: 10 },
  payQRExpiredIcon: { fontSize: 32 },
  payQRExpiredText: { color: '#fff', fontWeight: '700', fontSize: 15, textAlign: 'center' },
  payQRRetryBtn: { backgroundColor: '#1d4ed8', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 20 },
  payQRRetryTxt: { color: '#fff', fontWeight: '700', fontSize: 14 },
  payQRCancelBtn: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.4)', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 20 },
  payQRCancelTxt: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },
  payQRHint: { marginTop: 12, fontSize: 13, color: '#6b7280', textAlign: 'center' },
  payQRBankInfo: { fontSize: 12, color: '#374151', textAlign: 'center', marginTop: 2 },

  // ── Flight list forecast footer ──
  resultSortOnlyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  inlineResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#fee2e2',
    borderRadius: 8,
  },
  inlineResetText: {
    fontSize: 12,
    color: '#dc2626',
    fontWeight: '600',
  },
  flightListForecastFooter: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  flightListForecastBtn: {
    backgroundColor: '#0f172a',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  flightListForecastBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
    textAlign: 'center',
    paddingHorizontal: 10,
  },

  // ── Airline Forecast Modal ──
  forecastSafe: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  forecastHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0f172a',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  forecastBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  forecastBackTxt: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
  forecastTitle: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  forecastContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  forecastSubtitle: {
    fontSize: 13,
    color: '#6b7280',
    marginBottom: 4,
    textAlign: 'center',
  },
  forecastEmpty: {
    textAlign: 'center',
    color: '#9ca3af',
    fontSize: 14,
    marginTop: 40,
  },
  forecastCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  forecastCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  forecastAirlineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  forecastAirlineName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#1e293b',
  },
  forecastTrendBadge: {
    fontSize: 12,
    fontWeight: '700',
  },
  forecastCurrentPrice: {
    fontSize: 13,
    color: '#6b7280',
    marginBottom: 10,
  },
  forecastChartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 70,
    marginBottom: 6,
  },
  forecastBarWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  forecastBar: {
    width: '100%',
    borderRadius: 3,
    minHeight: 4,
  },
  forecastBarLabel: {
    fontSize: 9,
    color: '#9ca3af',
    marginTop: 2,
  },
  forecastBestTime: {
    fontSize: 12,
    color: '#374151',
    fontStyle: 'italic',
    marginTop: 4,
  },
});

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

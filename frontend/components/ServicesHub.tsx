import { useEffect, useMemo, useState } from 'react';
import Constants from 'expo-constants';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import QRCode from 'react-native-qrcode-svg';

type Flight = {
  flightId: string;
  from: string;
  to: string;
  departureTime: string;
  arrivalTime: string;
  price: number;
  airline: string;
};

type BookingStatus = 'reserved' | 'paid' | 'refunded' | 'exchanged' | 'cancelled';

type Booking = {
  bookingCode: string;
  passenger: string;
  flightId: string;
  status: BookingStatus;
  latestEvent: string;
  reason: string;
  totalPrice?: number;
};

type PaymentMethod = 'QR';

type Payment = {
  paymentId: string;
  bookingCode: string;
  method: PaymentMethod;
  amount: number;
  status: 'paid';
  timestamp: string;
};

type Refund = {
  refundId: string;
  bookingCode: string;
  type: 'refund';
  status: 'completed';
  reason: string;
  timestamp: string;
};

type Exchange = {
  exchangeId: string;
  bookingCode: string;
  oldFlightId: string;
  newFlightId: string;
  status: 'completed';
  timestamp: string;
};

type ScreenKey =
  | 'home'
  | 'order'
  | 'payment'
  | 'paymentSuccess'
  | 'status'
  | 'ticketDetail'
  | 'refundExchange'
  | 'contact';
type RequestType = 'refund' | 'exchange';
type TicketDetailSource = 'status' | 'refundExchange';
type RefundPayoutMethod = 'bank' | 'ewallet' | 'card';
type StatusFilterValue = 'all' | BookingStatus | 'pendingRefund' | 'pendingExchange';

type RefundExchangeTransactionLog = {
  transactionId: string;
  bookingCode: string;
  requestType: RequestType;
  payoutMethod: RefundPayoutMethod;
  amount: number;
  timestamp: string;
  status: 'success';
};

type RefundExchangeReceipt = {
  receiptId: string;
  bookingCode: string;
  requestType: RequestType;
  payoutMethod: RefundPayoutMethod;
  amount: number;
  timestamp: string;
  note: string;
};

type PersistedPaymentState = {
  paymentLookupCode: string;
  activeBookingCode: string;
  acceptPaymentTerms: boolean;
  paymentQrConfirmed: boolean;
  paymentQrScanned: boolean;
  isRefundExchangePayment: boolean;
  requestBookingCodeInput: string;
  actionBookingCode: string;
  refundPayoutMethod: RefundPayoutMethod | '';
  requestType: RequestType;
};



// Import các hàm fetch API từ services/api.ts
import {
  fetchFlights,
  fetchBookings,
  fetchPayments,
  fetchRefunds,
  fetchExchanges,
  updateBookingStatus,
  cancelBookingApi,
  createPaymentRecord,
  createRefundApi,
  createExchangeApi,
} from '../src/services/api';



const menuItems: { key: ScreenKey; label: string }[] = [
  { key: 'home', label: 'Tim kiem chuyen bay' },
  { key: 'order', label: 'Dat ve va giu cho' },
  { key: 'payment', label: 'Thanh toan' },
  { key: 'status', label: 'Trang thai ve' },
  { key: 'refundExchange', label: 'Hoan ve/Doi ve' },
  { key: 'contact', label: 'Lien he' },
];

const statusText: Record<BookingStatus, string> = {
  reserved: 'Đang giữ chỗ',
  paid: 'Đã thanh toán',
  refunded: 'Đã hoàn vé',
  exchanged: 'Đã đổi vé',
  cancelled: 'Đã hủy',
};

const statusColor: Record<BookingStatus, { bg: string; fg: string }> = {
  reserved: { bg: '#dfeaf7', fg: '#315d97' },
  paid: { bg: '#d9f2e3', fg: '#1f7b49' },
  refunded: { bg: '#f9e7da', fg: '#a25e1e' },
  exchanged: { bg: '#e7dbfa', fg: '#6f46a8' },
  cancelled: { bg: '#f3f4f6', fg: '#6b7280' },
};

const reasonOptions = [
  'Thay doi ke hoach ca nhan',
  'Suc khoe khong dam bao',
  'Can doi lich cong tac',
  'Loi lich bay ket noi',
  'Ly do khac',
];

const payoutMethodLabel: Record<RefundPayoutMethod, string> = {
  bank: 'Chuyen khoan ngan hang',
  ewallet: 'Vi dien tu',
  card: 'The tin dung',
};

const paymentStateStorageKey = 've-may-bay.payment-state';

function formatMoney(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(value))} d`;
}

function toDateLabel(iso: string) {
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function toDateKey(iso: string) {
  const date = new Date(iso);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type ServicesHubProps = {
  initialScreen?: ScreenKey;
  hideNavigation?: boolean;
  preloadedBookingCode?: string;
  extraBooking?: Booking | null;
  extraFlight?: Flight | null;
};

export default function ServicesHub({
  initialScreen = 'home',
  hideNavigation = false,
  preloadedBookingCode = '',
  extraBooking = null,
  extraFlight = null,
}: ServicesHubProps) {
  const { width } = useWindowDimensions();
  const isMobile = width < 980;

  const [activeScreen, setActiveScreen] = useState<ScreenKey>(initialScreen);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Khi parent đổi tab (payment → status → refundExchange) nhưng không remount,
  // đồng bộ screen hiện tại theo prop để người dùng thấy đúng màn.
  useEffect(() => {
    setActiveScreen(initialScreen);
  }, [initialScreen]);

  const [flights, setFlights] = useState<Flight[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);

  // Luôn lấy dữ liệu động từ backend
  useEffect(() => {
    const mergeExtra = <T extends { bookingCode?: string; flightId?: string }>(
      base: T[],
      extra: T | null,
      key: 'bookingCode' | 'flightId',
    ): T[] => {
      if (!extra) return base;
      const exists = base.some((item) => item[key] === extra[key]);
      return exists ? base : [extra, ...base];
    };
    fetchFlights().then((data) =>
      setFlights(mergeExtra(data || [], extraFlight, 'flightId')),
    );
    fetchBookings().then((data) =>
      setBookings(mergeExtra(data || [], extraBooking, 'bookingCode')),
    );
    fetchPayments().then((data) => setPayments(data || []));
    fetchRefunds().then((data) => setRefunds(data || []));
    fetchExchanges().then((data) => setExchanges(data || []));
  }, []);

  const [searchBookingCode, setSearchBookingCode] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');

  const [paymentLookupCode, setPaymentLookupCode] = useState(preloadedBookingCode);
  const [activeBookingCode, setActiveBookingCode] = useState(preloadedBookingCode);
  const [paymentMethod] = useState<PaymentMethod>('QR');
  const [acceptPaymentTerms, setAcceptPaymentTerms] = useState(false);
  const [paymentQrConfirmed, setPaymentQrConfirmed] = useState(false);
  const [paymentQrScanned, setPaymentQrScanned] = useState(false);
  const [paymentStep, setPaymentStep] = useState<'terms' | 'qr'>('terms');
  const [paymentSessionToken, setPaymentSessionToken] = useState('');
  const [paymentSessionUrl, setPaymentSessionUrl] = useState('');
  const [isCreatingPaymentSession, setIsCreatingPaymentSession] = useState(false);
  const [isRefundExchangePayment, setIsRefundExchangePayment] = useState(false);
  const [viewingRefundExchangeBookingCode, setViewingRefundExchangeBookingCode] = useState('');
  const [hasHydratedPaymentState, setHasHydratedPaymentState] = useState(false);

  const [requestBookingCodeInput, setRequestBookingCodeInput] = useState(preloadedBookingCode);
  const [actionBookingCode, setActionBookingCode] = useState(preloadedBookingCode);
  const [requestType, setRequestType] = useState<RequestType>('refund');
  const [requestReason, setRequestReason] = useState('');
  const [isReasonDropdownOpen, setIsReasonDropdownOpen] = useState(false);
  const [requestNote, setRequestNote] = useState('');
  const [selectedPassenger, setSelectedPassenger] = useState(true);
  const [exchangeFlightId, setExchangeFlightId] = useState('');
  const [exchangeDateFilter, setExchangeDateFilter] = useState('');
  const [exchangeOldFlightIdOverride, setExchangeOldFlightIdOverride] = useState('');
  const [detailBookingCode, setDetailBookingCode] = useState('');
  const [ticketDetailSource, setTicketDetailSource] = useState<TicketDetailSource>('status');
  const [lastSuccessPayment, setLastSuccessPayment] = useState<Payment | null>(null);
  const [cancelledCodes, setCancelledCodes] = useState<Set<string>>(new Set());
  const [refundPayoutMethod, setRefundPayoutMethod] = useState<RefundPayoutMethod | ''>('');
  const [refundExchangeLogs, setRefundExchangeLogs] = useState<RefundExchangeTransactionLog[]>([]);
  const [latestRefundExchangeReceipt, setLatestRefundExchangeReceipt] = useState<RefundExchangeReceipt | null>(null);
  const [lastRefundNotice, setLastRefundNotice] = useState('');

  const flightById = useMemo(() => {
    const map: Record<string, Flight> = {};
    flights.forEach((flight) => {
      map[flight.flightId] = flight;
    });
    return map;
  }, [flights]);

  const paymentMap = useMemo(() => {
    const map: Record<string, Payment> = {};
    payments.forEach((payment) => {
      map[payment.bookingCode] = payment;
    });
    return map;
  }, [payments]);

  const visibleBookings = useMemo(() => {
    return bookings.filter((booking) => {
      const byCode =
        booking.bookingCode.toLowerCase().includes(searchBookingCode.trim().toLowerCase()) ||
        booking.passenger.toLowerCase().includes(searchBookingCode.trim().toLowerCase());

      let byStatus = true;
      if (statusFilter === 'pendingRefund') {
        byStatus = booking.status === 'refunded' && !isRefundExchangeCompleted(booking);
      } else if (statusFilter === 'pendingExchange') {
        byStatus = booking.status === 'exchanged' && !isRefundExchangeCompleted(booking);
      } else if (statusFilter === 'refunded') {
        byStatus = booking.status === 'refunded' && isRefundExchangeCompleted(booking);
      } else if (statusFilter === 'exchanged') {
        byStatus = booking.status === 'exchanged' && isRefundExchangeCompleted(booking);
      } else if (statusFilter !== 'all') {
        byStatus = booking.status === statusFilter;
      }

      return byCode && byStatus;
    });
  }, [bookings, searchBookingCode, statusFilter]);

  const paymentBooking = useMemo(
    () => bookings.find((booking) => booking.bookingCode === activeBookingCode),
    [bookings, activeBookingCode]
  );

  const actionBooking = useMemo(
    () => bookings.find((booking) => booking.bookingCode === actionBookingCode),
    [bookings, actionBookingCode]
  );

  const actionFlight = actionBooking ? flightById[actionBooking.flightId] : undefined;

  const exchangeCandidates = useMemo(() => {
    const now = Date.now();
    const futureFlights = flights.filter((flight) => new Date(flight.departureTime).getTime() > now);

    if (!actionBooking || !actionFlight) {
      return futureFlights;
    }

    const sameRouteFutureFlights = futureFlights.filter(
      (flight) =>
        flight.flightId !== actionBooking.flightId &&
        flight.from === actionFlight.from &&
        flight.to === actionFlight.to
    );

    if (sameRouteFutureFlights.length > 0) {
      return sameRouteFutureFlights;
    }

    return futureFlights.filter((flight) => flight.flightId !== actionBooking.flightId);
  }, [flights, actionBooking, actionFlight]);

  const exchangeDateOptions = useMemo(() => {
    const uniqueDateKeys = Array.from(new Set(exchangeCandidates.map((flight) => toDateKey(flight.departureTime))));
    return uniqueDateKeys.sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  }, [exchangeCandidates]);

  const filteredExchangeCandidates = useMemo(() => {
    if (!exchangeDateFilter) {
      return exchangeCandidates;
    }

    return exchangeCandidates.filter((flight) => toDateKey(flight.departureTime) === exchangeDateFilter);
  }, [exchangeCandidates, exchangeDateFilter]);

  const targetExchangeFlight =
    flightById[exchangeFlightId] ?? filteredExchangeCandidates[0] ?? exchangeCandidates[0];

  useEffect(() => {
    if (requestType !== 'exchange') {
      return;
    }

    if (exchangeDateOptions.length === 0) {
      if (exchangeDateFilter !== '') {
        setExchangeDateFilter('');
      }
      return;
    }

    const effectiveDate =
      exchangeDateFilter && exchangeDateOptions.includes(exchangeDateFilter)
        ? exchangeDateFilter
        : exchangeDateOptions[0];

    if (effectiveDate !== exchangeDateFilter) {
      setExchangeDateFilter(effectiveDate);
      return;
    }

    const flightsOnDate = exchangeCandidates.filter((flight) => toDateKey(flight.departureTime) === effectiveDate);
    if (!flightsOnDate.some((flight) => flight.flightId === exchangeFlightId)) {
      setExchangeFlightId(flightsOnDate[0]?.flightId ?? '');
    }
  }, [
    requestType,
    exchangeDateOptions,
    exchangeDateFilter,
    exchangeCandidates,
    exchangeFlightId,
  ]);

  const detailBooking = useMemo(
    () => bookings.find((booking) => booking.bookingCode === detailBookingCode),
    [bookings, detailBookingCode]
  );
  const detailFlight = detailBooking ? flightById[detailBooking.flightId] : undefined;

  const paymentAmount = useMemo(() => {
    if (!paymentBooking) return 0;
    const storedPayment = paymentMap[paymentBooking.bookingCode];
    // Ưu tiên totalPrice đã lưu trong booking (bao gồm hành lý, ghế, bảo hiểm)
    const calculatedAmount = paymentBooking.totalPrice
      ? paymentBooking.totalPrice
      : (flightById[paymentBooking.flightId]?.price ?? 0) + 210000;
    if (storedPayment) {
      return Math.max(storedPayment.amount, calculatedAmount);
    }
    return calculatedAmount;
  }, [paymentBooking, paymentMap, flightById]);

  const paymentGatewayBaseUrl = useMemo(() => {
    // On web browser
    if (typeof window !== 'undefined' && window.location) {
      const protocol = window.location.protocol;
      const host = window.location.hostname;
      return `${protocol}//${host}:8787`;
    }
    // On React Native (Expo Go): lấy IP máy tính từ Expo host URI
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any).manifest?.debuggerHost ||
      (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
    if (hostUri) {
      const ip = hostUri.split(':')[0];
      return `http://${ip}:8787`;
    }
    return 'http://127.0.0.1:8787';
  }, []);

  const paymentQrValue = useMemo(() => {
    if (!paymentSessionUrl) return 'SKYBLUE|PAYMENT|PENDING';
    // If session URL is already a http(s) link, use it. Otherwise (raw EMV payload),
    // wrap it into a confirmation endpoint so scanning opens a confirmation page.
    if (/^https?:\/\//i.test(paymentSessionUrl)) return paymentSessionUrl;
    const booking = paymentBooking?.bookingCode || actionBooking?.bookingCode || '';
    const amount = paymentAmount || '';
    return `${paymentGatewayBaseUrl}/confirm?payload=${encodeURIComponent(paymentSessionUrl)}&booking=${encodeURIComponent(booking)}&amount=${encodeURIComponent(amount)}`;
  }, [paymentSessionUrl]);

  useEffect(() => {
    let cancelled = false;

    const hydratePaymentState = async () => {
      try {
        // When caller passes a preloadedBookingCode (e.g., right after a fresh booking),
        // skip hydrating persisted state so the new booking wins over any cached code.
        if (preloadedBookingCode) {
          await AsyncStorage.removeItem(paymentStateStorageKey);
          if (!cancelled) setHasHydratedPaymentState(true);
          return;
        }
        const storedValue = await AsyncStorage.getItem(paymentStateStorageKey);
        if (!storedValue || cancelled) {
          setHasHydratedPaymentState(true);
          return;
        }

        const parsed = JSON.parse(storedValue) as Partial<PersistedPaymentState>;
        if (parsed.paymentLookupCode) {
          setPaymentLookupCode(parsed.paymentLookupCode);
        }
        if (parsed.activeBookingCode) {
          setActiveBookingCode(parsed.activeBookingCode);
        }
        if (typeof parsed.acceptPaymentTerms === 'boolean') {
          setAcceptPaymentTerms(parsed.acceptPaymentTerms);
        }
        if (typeof parsed.paymentQrConfirmed === 'boolean') {
          setPaymentQrConfirmed(parsed.paymentQrConfirmed);
        }
        if (typeof parsed.paymentQrScanned === 'boolean') {
          setPaymentQrScanned(parsed.paymentQrScanned);
        }
        if (typeof parsed.isRefundExchangePayment === 'boolean') {
          setIsRefundExchangePayment(parsed.isRefundExchangePayment);
        }
        if (parsed.requestBookingCodeInput) {
          setRequestBookingCodeInput(parsed.requestBookingCodeInput);
        }
        if (parsed.actionBookingCode) {
          setActionBookingCode(parsed.actionBookingCode);
        }
        if (parsed.refundPayoutMethod === 'bank' || parsed.refundPayoutMethod === 'ewallet' || parsed.refundPayoutMethod === 'card' || parsed.refundPayoutMethod === '') {
          setRefundPayoutMethod(parsed.refundPayoutMethod);
        }
        if (parsed.requestType === 'refund' || parsed.requestType === 'exchange') {
          setRequestType(parsed.requestType);
        }
      } catch {
        // Ignore malformed saved state and continue with defaults.
      } finally {
        if (!cancelled) {
          setHasHydratedPaymentState(true);
        }
      }
    };

    void hydratePaymentState();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasHydratedPaymentState) {
      return;
    }

    const nextState: PersistedPaymentState = {
      paymentLookupCode,
      activeBookingCode,
      acceptPaymentTerms,
      paymentQrConfirmed,
      paymentQrScanned,
      isRefundExchangePayment,
      requestBookingCodeInput,
      actionBookingCode,
      refundPayoutMethod,
      requestType,
    };

    void AsyncStorage.setItem(paymentStateStorageKey, JSON.stringify(nextState));
  }, [
    hasHydratedPaymentState,
    paymentLookupCode,
    activeBookingCode,
    acceptPaymentTerms,
    paymentQrConfirmed,
    paymentQrScanned,
    isRefundExchangePayment,
    requestBookingCodeInput,
    actionBookingCode,
    refundPayoutMethod,
    requestType,
  ]);

  function isRefundExchangeCompleted(booking: Booking) {
    const latestEvent = booking.latestEvent.toLowerCase();

    if (booking.status === 'refunded') {
      return latestEvent.includes('hoan tat');
    }

    if (booking.status === 'exchanged') {
      return latestEvent.includes('hoan tat');
    }

    return false;
  }

  function getBookingLatestEventText(booking: Booking) {
    if (booking.status === 'refunded') {
      const latestEvent = booking.latestEvent.toLowerCase();
      return latestEvent.includes('hoan tat')
        ? 'Yêu cầu hoàn vé đã hoàn tất'
        : 'Thanh toán tiền hoàn cho người dùng';
    }

    if (booking.status === 'exchanged') {
      const latestEvent = booking.latestEvent.toLowerCase();
      return latestEvent.includes('hoan tat')
        ? 'Yêu cầu đổi vé đã hoàn tất'
        : latestEvent.includes('thanh toan tien doi ve cho nguoi dung')
          ? 'Thanh toán tiền đổi vé cho người dùng'
          : 'Người dùng thanh toán khi đổi vé';
    }

    return booking.latestEvent;
  }

  function getBookingStatusText(booking: Booking) {
    if (booking.status === 'refunded') {
      return isRefundExchangeCompleted(booking) ? 'Đã hoàn vé' : 'Chờ hoàn vé';
    }

    if (booking.status === 'exchanged') {
      return isRefundExchangeCompleted(booking) ? 'Đã đổi vé' : 'Chờ đổi vé';
    }

    return statusText[booking.status];
  }

  function buildPaymentQrLink(params: {
    type: 'ticket' | 'refund' | 'exchange';
    bookingCode: string;
    passenger: string;
    amount: number;
  }) {
    const query = new URLSearchParams({
      provider: 'skyblue',
      type: params.type,
      pnr: params.bookingCode,
      passenger: params.passenger,
      amount: String(Math.max(0, params.amount)),
      currency: 'VND',
    });

    return `https://pay.skyblue.vn/checkout?${query.toString()}`;
  }

  const refundOriginalFare = actionFlight?.price ?? 0;
  const refundAirportTax = 210000;
  const refundServiceFee = 300000;
  const refundRealAmount = Math.max(0, refundOriginalFare - refundAirportTax - refundServiceFee);

  function resetPaymentLookupState() {
    setActiveBookingCode('');
    setAcceptPaymentTerms(false);
    setPaymentQrConfirmed(false);
    setPaymentQrScanned(false);
    setPaymentStep('terms');
    setPaymentSessionToken('');
    setPaymentSessionUrl('');
    setIsCreatingPaymentSession(false);
    setIsRefundExchangePayment(false);
    setViewingRefundExchangeBookingCode('');
    void AsyncStorage.removeItem(paymentStateStorageKey);
  }
  async function createPaymentSessionForTicket() {
    if (!paymentBooking) {
      Alert.alert('Thong bao', 'Vui long tim ma dat cho truoc khi tao QR.');
      return;
    }

    try {
      setIsCreatingPaymentSession(true);
      const response = await fetch(`${paymentGatewayBaseUrl}/api/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'ticket',
          pnr: paymentBooking.bookingCode,
          passenger: paymentBooking.passenger,
          phone: paymentBooking.phone || '',
          amount: paymentAmount,
        }),
      });

      if (!response.ok) {
        throw new Error('create-session-failed');
      }

      const data = await response.json();
      if (!data?.token || !data?.confirmUrl) {
        throw new Error('invalid-session-response');
      }

      setPaymentSessionToken(data.token);
      setPaymentSessionUrl(data.confirmUrl);
      setPaymentStep('qr');
      setPaymentQrConfirmed(false);
    } catch {
      setPaymentSessionToken(`local-ticket-${Date.now()}`);
      setPaymentSessionUrl(
        buildPaymentQrLink({
          type: 'ticket',
          bookingCode: paymentBooking.bookingCode,
          passenger: paymentBooking.passenger,
          amount: paymentAmount,
        })
      );
      setPaymentStep('qr');
      setPaymentQrConfirmed(false);
      Alert.alert(
        'Thong bao',
        `Khong ket noi duoc server payment tai ${paymentGatewayBaseUrl}. Da mo QR mo phong de ban van co the tiep tuc.`
      );
    } finally {
      setIsCreatingPaymentSession(false);
    }
  }

  async function createPaymentSessionForRefundExchange(amount: number) {
    if (!actionBooking) {
      Alert.alert('Thong bao', 'Vui long tai booking truoc khi tao QR.');
      return;
    }

    try {
      setIsCreatingPaymentSession(true);
      const response = await fetch(`${paymentGatewayBaseUrl}/api/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: requestType,
          pnr: actionBooking.bookingCode,
          passenger: actionBooking.passenger,
          phone: actionBooking.phone || '',
          amount: Math.max(0, amount),
        }),
      });

      if (!response.ok) {
        throw new Error('create-session-failed');
      }

      const data = await response.json();
      if (!data?.token || !data?.confirmUrl) {
        throw new Error('invalid-session-response');
      }

      setPaymentSessionToken(data.token);
      setPaymentSessionUrl(data.confirmUrl);
      setPaymentQrScanned(false);
      setPaymentQrConfirmed(false);
    } catch {
      setPaymentSessionToken(`local-${requestType}-${Date.now()}`);
      setPaymentSessionUrl(
        buildPaymentQrLink({
          type: requestType,
          bookingCode: actionBooking.bookingCode,
          passenger: actionBooking.passenger,
          amount: Math.max(0, amount),
        })
      );
      setPaymentQrScanned(false);
      setPaymentQrConfirmed(false);
      Alert.alert(
        'Thong bao',
        `Khong ket noi duoc server payment tai ${paymentGatewayBaseUrl}. Da mo QR mo phong de ban van co the tiep tuc.`
      );
    } finally {
      setIsCreatingPaymentSession(false);
    }
  }

  useEffect(() => {
    const isLocalPaymentSession = paymentSessionToken.startsWith('local-');
    const readyForPolling = isRefundExchangePayment ? true : paymentStep === 'qr';

    if (!paymentSessionToken || !readyForPolling || paymentQrConfirmed || isLocalPaymentSession) {
      return;
    }

    let cancelled = false;

    const poll = async () => {
      try {
        const response = await fetch(`${paymentGatewayBaseUrl}/api/session/${encodeURIComponent(paymentSessionToken)}`);
        if (!response.ok) {
          return;
        }

        const data = await response.json();
        if (!cancelled && data?.confirmed) {
          if (isRefundExchangePayment) {
            setPaymentQrScanned(true);
            return;
          }

          setPaymentQrConfirmed(true);

          if (paymentBooking && paymentBooking.status !== 'paid') {
            const paymentId = `PMT${String(payments.length + 1).padStart(3, '0')}`;
            const record: Payment = {
              paymentId,
              bookingCode: paymentBooking.bookingCode,
              method: paymentMethod,
              amount: paymentAmount,
              status: 'paid',
              timestamp: new Date().toISOString(),
            };

            setPayments((prev) => [record, ...prev]);
            setBookings((prev) =>
              prev.map((booking) =>
                booking.bookingCode === paymentBooking.bookingCode
                  ? {
                      ...booking,
                      status: 'paid',
                      latestEvent: 'Cap nhat tu thanh toan',
                      reason: 'Da xac nhan tren dien thoai',
                    }
                  : booking
              )
            );
            setLastSuccessPayment(record);
            setDetailBookingCode(paymentBooking.bookingCode);

            // Persist lên backend
            createPaymentRecord(paymentBooking.bookingCode, paymentAmount, paymentMethod).catch(() => {});
          }
        }
      } catch {
        // Ignore polling errors; next tick will retry.
      }
    };

    const interval = setInterval(poll, 1500);
    void poll();

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [
    isRefundExchangePayment,
    paymentAmount,
    paymentBooking,
    paymentGatewayBaseUrl,
    paymentMethod,
    paymentQrConfirmed,
    paymentSessionToken,
    paymentStep,
    payments.length,
  ]);

  function handlePaymentLookupChange(text: string) {
    const nextValue = text.toUpperCase();
    setPaymentLookupCode(nextValue);

    if (nextValue.trim() === '') {
      resetPaymentLookupState();
    }
  }

  const exchangeOriginalFare = refundOriginalFare;
  const exchangeNewFare = targetExchangeFlight?.price ?? actionFlight?.price ?? 0;
  const exchangeChangeFee = 200000;
  const exchangeNeedPay = exchangeOriginalFare - exchangeNewFare - exchangeChangeFee;

  function navigate(screen: ScreenKey) {
    setActiveScreen(screen);

    if (screen === 'refundExchange') {
      setRequestBookingCodeInput('');
      setActionBookingCode('');
      setActiveBookingCode('');
      setRequestType('refund');
      setRequestReason('');
      setRequestNote('');
      setIsReasonDropdownOpen(false);
      setExchangeFlightId('');
      setExchangeDateFilter('');
      setExchangeOldFlightIdOverride('');
      setRefundPayoutMethod('');
      setLatestRefundExchangeReceipt(null);
      setLastRefundNotice('');
      setSelectedPassenger(true);
    }

    if (isMobile) {
      setIsMenuOpen(false);
    }
  }

  function openTicketDetail(bookingCode: string, source: TicketDetailSource = 'status') {
    setDetailBookingCode(bookingCode);
    setTicketDetailSource(source);
    setActiveBookingCode(bookingCode);
    setPaymentLookupCode(bookingCode);
    setActiveScreen('ticketDetail');
  }

  function loadPaymentBooking() {
    const code = paymentLookupCode.trim().toUpperCase();
    if (!code) {
      Alert.alert('Thong bao', 'Vui long nhap ma dat cho (PNR).');
      return;
    }
    const booking = bookings.find((item) => item.bookingCode === code);
    if (!booking) {
      Alert.alert('Thong bao', 'Khong tim thay ma dat cho.');
      return;
    }
    setActiveBookingCode(code);
    setActionBookingCode(code);
    setRequestBookingCodeInput(code);
    setAcceptPaymentTerms(false);
    setPaymentQrConfirmed(false);
    setPaymentQrScanned(false);
    setPaymentStep('terms');
    setPaymentSessionToken('');
    setPaymentSessionUrl('');
    setViewingRefundExchangeBookingCode('');
    setIsRefundExchangePayment(false);
    if (exchangeFlightId === '' && exchangeCandidates[0]) {
      setExchangeFlightId(exchangeCandidates[0].flightId);
    }
  }

  function cancelBooking(bookingCode: string) {
    setCancelledCodes((prev) => new Set([...prev, bookingCode]));
    // Persist lên backend (fire-and-forget, local state đã cập nhật)
    cancelBookingApi(bookingCode).catch(() => {});
    navigate('status');
  }

  function getEffectiveStatus(booking: Booking): BookingStatus {
    if (cancelledCodes.has(booking.bookingCode)) return 'cancelled';
    return booking.status;
  }

  function loadRequestBooking() {
    const code = requestBookingCodeInput.trim().toUpperCase();
    const booking = bookings.find((item) => item.bookingCode === code);
    if (!booking) {
      Alert.alert('Thong bao', 'Khong tim thay ma dat cho de xu ly hoan doi.');
      setActionBookingCode('');
      return;
    }

    setActionBookingCode(code);
    setActiveBookingCode(code);
    setPaymentLookupCode(code);
    setRequestReason('');
    setIsReasonDropdownOpen(false);
    setRefundPayoutMethod('');
    setLatestRefundExchangeReceipt(null);
    setLastRefundNotice('');

    const candidates = flights.filter((flight) => flight.flightId !== booking.flightId);
    if (candidates[0]) {
      setExchangeFlightId(candidates[0].flightId);
    } else if (flights[0]) {
      setExchangeFlightId(flights[0].flightId);
    }

    setExchangeDateFilter('');
    setExchangeOldFlightIdOverride('');
  }

  function confirmPayment() {
    if (!isRefundExchangePayment && !acceptPaymentTerms) {
      Alert.alert('Thong bao', 'Vui long dong y voi cac dieu khoan thanh toan.');
      return;
    }

    if (isRefundExchangePayment && !paymentQrScanned) {
      Alert.alert('Thong bao', 'Vui long quet QR va xac nhan tren dien thoai truoc khi nhan tien.');
      return;
    }

    if (isRefundExchangePayment) {
      if (!actionBooking) {
        Alert.alert('Thong bao', 'Vui long tai booking truoc khi thanh toan.');
        return;
      }

      if (!refundPayoutMethod) {
        Alert.alert('Thong bao', 'Vui long chon phuong thuc thanh toan truoc khi tiep tuc.');
        return;
      }

      const refundAmountForProcessing = Math.max(0, refundOriginalFare - refundAirportTax - refundServiceFee);
      const exchangeOriginalFlight = exchangeOldFlightIdOverride ? flightById[exchangeOldFlightIdOverride] : actionFlight;
      const exchangeOriginalFareForProcessing = exchangeOriginalFlight?.price ?? refundOriginalFare;
      const exchangeNewFareForProcessing = targetExchangeFlight?.price ?? refundOriginalFare;
      const exchangeNeedPayForProcessing = exchangeOriginalFareForProcessing - exchangeNewFareForProcessing - 200000;
      const settledAmount = requestType === 'refund' ? refundAmountForProcessing : Math.abs(exchangeNeedPayForProcessing);
      const reasonText = requestNote.trim() || requestReason;

      if (actionBooking.status === 'refunded' || actionBooking.status === 'exchanged') {
        const transactionId = `RTX${String(refundExchangeLogs.length + 1).padStart(3, '0')}`;
        const receiptId = `RCP${String(refundExchangeLogs.length + 1).padStart(3, '0')}`;

        setRefundExchangeLogs((prev) => [
          {
            transactionId,
            bookingCode: actionBooking.bookingCode,
            requestType,
            payoutMethod: refundPayoutMethod,
            amount: settledAmount,
            timestamp: new Date().toISOString(),
            status: 'success',
          },
          ...prev,
        ]);
        setLatestRefundExchangeReceipt({
          receiptId,
          bookingCode: actionBooking.bookingCode,
          requestType,
          payoutMethod: refundPayoutMethod,
          amount: settledAmount,
          timestamp: new Date().toISOString(),
          note: 'Xac nhan thanh toan bo sung/doi soat hoan doi da thanh cong.',
        });
        if (requestType === 'refund') {
          const refundId = `RF${String(refunds.length + 1).padStart(3, '0')}`;
          setRefunds((prev) => [
            {
              refundId,
              bookingCode: actionBooking.bookingCode,
              type: 'refund',
              status: 'completed',
              reason: reasonText,
              timestamp: new Date().toISOString(),
            },
            ...prev.filter((item) => item.bookingCode !== actionBooking.bookingCode),
          ]);
          setBookings((prev) =>
            prev.map((booking) =>
              booking.bookingCode === actionBooking.bookingCode
                ? {
                    ...booking,
                    status: 'refunded',
                    latestEvent: 'Yeu cau hoan ve hoan tat',
                    reason: reasonText,
                  }
                : booking
            )
          );
        } else if (requestType === 'exchange' && targetExchangeFlight) {
          const exchangeId = `EX${String(exchanges.length + 1).padStart(3, '0')}`;
          setExchanges((prev) => [
            {
              exchangeId,
              bookingCode: actionBooking.bookingCode,
              oldFlightId: exchangeOldFlightIdOverride || actionBooking.flightId,
              newFlightId: targetExchangeFlight.flightId,
              status: 'completed',
              timestamp: new Date().toISOString(),
            },
            ...prev.filter((item) => item.bookingCode !== actionBooking.bookingCode),
          ]);
          setBookings((prev) =>
            prev.map((booking) =>
              booking.bookingCode === actionBooking.bookingCode
                ? {
                    ...booking,
                    flightId: targetExchangeFlight.flightId,
                    status: 'exchanged',
                    latestEvent: 'Yeu cau doi ve hoan tat',
                    reason: reasonText,
                  }
                : booking
            )
          );
        }
        setLastRefundNotice(`Da gui Email/SMS xac nhan cho ${actionBooking.passenger}.`);
        setPaymentQrConfirmed(true);
        return;
      }

      if (requestType === 'refund') {
        const refundId = `RF${String(refunds.length + 1).padStart(3, '0')}`;
        const record: Refund = {
          refundId,
          bookingCode: actionBooking.bookingCode,
          type: 'refund',
          status: 'completed',
          reason: reasonText,
          timestamp: new Date().toISOString(),
        };

        setRefunds((prev) => [record, ...prev]);
        setBookings((prev) =>
          prev.map((booking) =>
            booking.bookingCode === actionBooking.bookingCode
              ? {
                  ...booking,
                  status: 'refunded',
                  latestEvent: 'Yeu cau hoan ve hoan tat',
                  reason: reasonText,
                }
              : booking
          )
        );
      } else if (requestType === 'exchange' && targetExchangeFlight) {
        const exchangeId = `EX${String(exchanges.length + 1).padStart(3, '0')}`;
        const record: Exchange = {
          exchangeId,
          bookingCode: actionBooking.bookingCode,
          oldFlightId: actionBooking.flightId,
          newFlightId: targetExchangeFlight.flightId,
          status: 'completed',
          timestamp: new Date().toISOString(),
        };

        setExchanges((prev) => [record, ...prev]);
        setBookings((prev) =>
          prev.map((booking) =>
            booking.bookingCode === actionBooking.bookingCode
              ? {
                  ...booking,
                  flightId: targetExchangeFlight.flightId,
                  status: 'exchanged',
                    latestEvent: 'Yeu cau doi ve hoan tat',
                  reason: reasonText,
                }
              : booking
          )
        );
      }

      const transactionId = `RTX${String(refundExchangeLogs.length + 1).padStart(3, '0')}`;
      const receiptId = `RCP${String(refundExchangeLogs.length + 1).padStart(3, '0')}`;
      setRefundExchangeLogs((prev) => [
        {
          transactionId,
          bookingCode: actionBooking.bookingCode,
          requestType,
          payoutMethod: refundPayoutMethod,
          amount: settledAmount,
          timestamp: new Date().toISOString(),
          status: 'success',
        },
        ...prev,
      ]);
      setLatestRefundExchangeReceipt({
        receiptId,
        bookingCode: actionBooking.bookingCode,
        requestType,
        payoutMethod: refundPayoutMethod,
        amount: settledAmount,
        timestamp: new Date().toISOString(),
        note: 'Da gui email va SMS thong bao chi tiet giao dich hoan doi.',
      });
      setLastRefundNotice(`Da gui Email/SMS xac nhan cho ${actionBooking.passenger}.`);

      setPaymentQrConfirmed(true);
      return;
    }

    if (!paymentBooking) {
      Alert.alert('Thong bao', 'Vui long tai thong tin ve truoc khi thanh toan.');
      return;
    }

    if (paymentBooking.status === 'paid') {
      Alert.alert('Thong bao', 'Booking nay da thanh toan truoc do.');
      return;
    }

    const paymentId = `PMT${String(payments.length + 1).padStart(3, '0')}`;
    const record: Payment = {
      paymentId,
      bookingCode: paymentBooking.bookingCode,
      method: paymentMethod,
      amount: paymentAmount,
      status: 'paid',
      timestamp: new Date().toISOString(),
    };

    setPayments((prev) => [record, ...prev]);
    setBookings((prev) =>
      prev.map((booking) =>
        booking.bookingCode === paymentBooking.bookingCode
          ? {
              ...booking,
              status: 'paid',
              latestEvent: 'Cap nhat tu thanh toan',
              reason: 'Da quet QR thanh cong',
            }
          : booking
      )
    );
    setLastSuccessPayment(record);
    setDetailBookingCode(paymentBooking.bookingCode);
    setPaymentQrConfirmed(true);

    // Persist lên backend
    createPaymentRecord(paymentBooking.bookingCode, paymentAmount, paymentMethod).catch(() => {});
  }

  function submitRefund() {
    if (!actionBooking) {
      Alert.alert('Thong bao', 'Vui long tai booking truoc khi gui yeu cau.');
      return;
    }

    const reasonText = requestNote.trim() || requestReason || 'Khach yeu cau hoan ve';
    setBookings((prev) =>
      prev.map((booking) =>
        booking.bookingCode === actionBooking.bookingCode
          ? {
              ...booking,
              status: 'refunded',
              latestEvent: 'Thanh toan tien hoan cho nguoi dung',
              reason: reasonText,
            }
          : booking
      )
    );

    // Persist lên backend
    createRefundApi(actionBooking.bookingCode, reasonText).catch(() => {});

    setIsRefundExchangePayment(true);
    setActiveBookingCode(actionBooking.bookingCode);
    setPaymentQrConfirmed(false);
    setPaymentQrScanned(false);
    setPaymentSessionToken('');
    setPaymentSessionUrl('');
    setAcceptPaymentTerms(false);
    setExchangeDateFilter('');
    setExchangeOldFlightIdOverride('');
    setRefundPayoutMethod('');
    setLatestRefundExchangeReceipt(null);
    setLastRefundNotice('');
    setActiveScreen('payment');
  }

  function submitExchange() {
    if (!actionBooking) {
      Alert.alert('Thong bao', 'Vui long tai booking truoc khi gui yeu cau.');
      return;
    }

    if (!targetExchangeFlight) {
      Alert.alert('Thong bao', 'Vui long chon chuyen bay moi.');
      return;
    }

    const reasonText = requestNote.trim() || requestReason || 'Khach yeu cau doi ve';
    const pendingExchangeEvent = exchangeNeedPay < 0
      ? 'Nguoi dung thanh toan khi doi ve'
      : 'Thanh toan tien doi ve cho nguoi dung';
    setBookings((prev) =>
      prev.map((booking) =>
        booking.bookingCode === actionBooking.bookingCode
          ? {
              ...booking,
              status: 'exchanged',
              latestEvent: pendingExchangeEvent,
              reason: reasonText,
            }
          : booking
      )
    );

    // Persist lên backend
    createExchangeApi(
      actionBooking.bookingCode,
      actionBooking.flightId,
      targetExchangeFlight.flightId,
      reasonText,
    ).catch(() => {});

    setIsRefundExchangePayment(true);
    setActiveBookingCode(actionBooking.bookingCode);
    setPaymentQrConfirmed(false);
    setPaymentQrScanned(false);
    setPaymentSessionToken('');
    setPaymentSessionUrl('');
    setAcceptPaymentTerms(false);
    setExchangeDateFilter('');
    setExchangeOldFlightIdOverride('');
    setRefundPayoutMethod('');
    setLatestRefundExchangeReceipt(null);
    setLastRefundNotice('');
    setActiveScreen('payment');
  }

  function renderSearchStub() {
    return (
      <View style={styles.contentPanel}>
        <Text style={styles.sectionTitle}>Tim kiem chuyen bay</Text>
        <Text style={styles.description}>Muc nay giu nguyen de dieu huong toi cac man nghiep vu chinh.</Text>
      </View>
    );
  }

  function renderOrderStub() {
    return (
      <View style={styles.contentPanel}>
        <Text style={styles.sectionTitle}>Dat ve va giu cho</Text>
        <Text style={styles.description}>Ban co the tiep tuc mo rong man dat ve tai day neu can.</Text>
      </View>
    );
  }

  function renderPaymentSection() {
    const paymentFlight = paymentBooking ? flightById[paymentBooking.flightId] : undefined;
    const searchedBookingRow = paymentBooking
      ? {
          bookingCode: paymentBooking.bookingCode,
          email: paymentBooking.passenger,
          route: paymentFlight ? `${paymentFlight.from} -> ${paymentFlight.to}` : paymentBooking.flightId,
          departure: paymentFlight ? toDateLabel(paymentFlight.departureTime) : '--',
          status: getBookingStatusText(paymentBooking).toUpperCase(),
        }
      : null;

      const showPaymentIntro = !paymentBooking || paymentStep === 'terms';

    if (viewingRefundExchangeBookingCode) {
      const viewingBooking = bookings.find((b) => b.bookingCode === viewingRefundExchangeBookingCode);
      const viewingFlight = viewingBooking ? flightById[viewingBooking.flightId] : undefined;
      const refundRecord = refunds.find((r) => r.bookingCode === viewingRefundExchangeBookingCode);
      const exchangeRecord = exchanges.find((e) => e.bookingCode === viewingRefundExchangeBookingCode);
      const isRefund = !!refundRecord;

      if (!viewingBooking || !viewingFlight) {
        return (
          <View style={styles.contentPanel}>
            <Text style={styles.sectionTitle}>Không tìm thấy thông tin</Text>
            <Pressable style={styles.secondaryBtn} onPress={() => {
              setViewingRefundExchangeBookingCode('');
              navigate('status');
            }}>
              <Text style={styles.secondaryBtnText}>Quay lại</Text>
            </Pressable>
          </View>
        );
      }

      const refundOriginalFare = viewingFlight.price;
      const refundAirportTax = 210000;
      const refundServiceFee = 300000;
      const refundRealAmount = Math.max(0, refundOriginalFare - refundAirportTax - refundServiceFee);

      const exchangeOriginalFlight = exchangeRecord ? flightById[exchangeRecord.oldFlightId] : undefined;
      const exchangeNewFlight = exchangeRecord ? flightById[exchangeRecord.newFlightId] : viewingFlight;
      const exchangeOriginalFare = exchangeOriginalFlight?.price ?? viewingFlight.price;
      const exchangeNewFare = exchangeNewFlight?.price ?? viewingFlight.price;
      const exchangeChangeFee = 200000;
      const exchangeNeedPay = exchangeOriginalFare - exchangeNewFare - exchangeChangeFee;

      return (
        <View style={styles.contentPanel}>
          <View style={styles.paymentHeroCard}>
            <Text style={styles.paymentPageTitle}>{isRefund ? 'Chi Tiết Hoàn Vé' : 'Chi Tiết Đổi Vé'}</Text>
            <View style={[styles.paymentLookupRow, isMobile && styles.paymentLookupRowMobile]}>
              <View style={styles.paymentLookupField}>
                <Text style={styles.fieldLabel}>Mã Đặt Chỗ (PNR)</Text>
                <TextInput
                  value={viewingBooking.bookingCode}
                  editable={false}
                  style={[styles.searchInput, styles.disabledInput]}
                  placeholderTextColor="#8b98ab"
                />
              </View>
              <View style={styles.paymentLookupField}>
                <Text style={styles.fieldLabel}>Họ Tên / Email</Text>
                <TextInput
                  value={viewingBooking.passenger}
                  editable={false}
                  style={[styles.searchInput, styles.disabledInput]}
                  placeholderTextColor="#8b98ab"
                />
              </View>
            </View>
          </View>

          <View style={[styles.paymentSummaryGrid, isMobile && styles.paymentSummaryGridMobile]}>
            <View style={[styles.paymentSummaryCard, styles.paymentSummaryCardMoney]}>
              <Text style={styles.paymentSummaryTitle}>
                {isRefund ? 'Thông Tin Hoàn Vé' : 'Thông Tin Đổi Vé'}
              </Text>
              <View style={styles.calcTable}>
                {isRefund ? (
                  <>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Giá vé gốc</Text>
                      <Text style={styles.calcValue}>{formatMoney(refundOriginalFare)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Thuế sân bay</Text>
                      <Text style={styles.calcValue}>- {formatMoney(refundAirportTax)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Phí xử lý hoàn vé</Text>
                      <Text style={styles.calcValue}>- {formatMoney(refundServiceFee)}</Text>
                    </View>
                    <View style={[styles.calcRow, styles.calcRowStrong]}>
                      <Text style={styles.calcStrongLabel}>Số tiền hoàn lại thực tế</Text>
                      <Text style={styles.calcStrongValue}>{formatMoney(refundRealAmount)}</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Giá vé gốc (cũ)</Text>
                      <Text style={styles.calcValue}>{formatMoney(exchangeOriginalFare)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Giá vé mới</Text>
                      <Text style={styles.calcValue}>{formatMoney(exchangeNewFare)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Phí đổi vé</Text>
                      <Text style={styles.calcValue}>- {formatMoney(exchangeChangeFee)}</Text>
                    </View>
                    <View style={[styles.calcRow, styles.calcRowStrong]}>
                      <Text style={styles.calcStrongLabel}>
                        {exchangeNeedPay < 0 ? 'Số tiền cần thanh toán thêm' : 'Số tiền hoàn lại'}
                      </Text>
                      <Text style={styles.calcStrongValue}>
                        {exchangeNeedPay < 0 ? '+' : ''}{formatMoney(Math.abs(exchangeNeedPay))}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            </View>

            <View style={[styles.paymentSummaryCard, styles.paymentSummaryCardMethod]}>
              <View style={styles.qrFrame}>
                <View style={styles.qrSuccessState}>
                  <View style={styles.qrSuccessIconWrap}>
                    <Text style={styles.qrSuccessIcon}>✓</Text>
                  </View>
                  <Text style={styles.qrSuccessTitle}>Giao dịch thành công</Text>
                  <Text style={styles.qrSuccessSubtitle}>
                    {isRefund ? 'Yêu cầu hoàn vé đã được xác nhận.' : 'Yêu cầu đổi vé đã được xác nhận.'}
                  </Text>
                </View>
              </View>

              <View style={[styles.actionBarBetween, isMobile && styles.actionBarBetweenMobile]}>
                <Pressable style={styles.secondaryBtn} onPress={() => {
                  setViewingRefundExchangeBookingCode('');
                  navigate('status');
                }}>
                  <Text style={styles.secondaryBtnText}>Quay Lại</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      );
    }

    if (isRefundExchangePayment && actionBooking && actionFlight) {
      const isRefund = requestType === 'refund';
      const refundOriginalFare = actionFlight.price;
      const refundAirportTax = 210000;
      const refundServiceFee = 300000;
      const refundRealAmount = Math.max(0, refundOriginalFare - refundAirportTax - refundServiceFee);

      const exchangeOriginalFlight = exchangeOldFlightIdOverride ? flightById[exchangeOldFlightIdOverride] : actionFlight;
      const exchangeOriginalFare = exchangeOriginalFlight?.price ?? refundOriginalFare;
      const exchangeNewFare = targetExchangeFlight?.price ?? actionFlight.price;
      const exchangeChangeFee = 200000;
      const exchangeNeedPay = exchangeOriginalFare - exchangeNewFare - exchangeChangeFee;
      const currentSettlementAmount = isRefund ? refundRealAmount : Math.abs(exchangeNeedPay);
      const refundExchangeQrLink = (paymentSessionUrl && (/^https?:\/\//i.test(paymentSessionUrl) ? paymentSessionUrl : `${paymentGatewayBaseUrl}/confirm?payload=${encodeURIComponent(paymentSessionUrl)}&booking=${encodeURIComponent(actionBooking?.bookingCode||'')}&amount=${encodeURIComponent(currentSettlementAmount||'')}`)) || buildPaymentQrLink({
        type: isRefund ? 'refund' : 'exchange',
        bookingCode: actionBooking.bookingCode,
        passenger: actionBooking.passenger,
        amount: currentSettlementAmount,
      });

      return (
        <View style={styles.contentPanel}>
          <View style={styles.paymentHeroCard}>
            <Text style={styles.paymentPageTitle}>{isRefund ? 'Hoàn Vé' : 'Đổi Vé'}</Text>
            <View style={[styles.paymentLookupRow, isMobile && styles.paymentLookupRowMobile]}>
              <View style={styles.paymentLookupField}>
                <Text style={styles.fieldLabel}>Mã Đặt Chỗ (PNR)</Text>
                <TextInput
                  value={actionBooking.bookingCode}
                  editable={false}
                  style={[styles.searchInput, styles.disabledInput]}
                  placeholderTextColor="#8b98ab"
                />
              </View>
              <View style={styles.paymentLookupField}>
                <Text style={styles.fieldLabel}>Họ Tên / Email</Text>
                <TextInput
                  value={actionBooking.passenger}
                  editable={false}
                  style={[styles.searchInput, styles.disabledInput]}
                  placeholderTextColor="#8b98ab"
                />
              </View>
            </View>
          </View>

          <View style={[styles.paymentSummaryGrid, isMobile && styles.paymentSummaryGridMobile]}>
            <View style={[styles.paymentSummaryCard, styles.paymentSummaryCardMoney]}>
              <Text style={styles.stepTitle}>01. Xac nhan so tien hoan/doi</Text>
              <Text style={styles.paymentSummaryTitle}>
                {isRefund ? 'Chi Tiết Hoàn Vé' : 'Chi Tiết Đổi Vé'}
              </Text>
              <Text style={styles.paymentHint}>
                Hien thi tong so tien can doi soat de khach hang xac nhan truoc khi quet QR.
              </Text>
              <View style={styles.calcTable}>
                {isRefund ? (
                  <>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Giá vé gốc</Text>
                      <Text style={styles.calcValue}>{formatMoney(refundOriginalFare)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Thuế sân bay</Text>
                      <Text style={styles.calcValue}>- {formatMoney(refundAirportTax)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Phí xử lý hoàn vé</Text>
                      <Text style={styles.calcValue}>- {formatMoney(refundServiceFee)}</Text>
                    </View>
                    <View style={[styles.calcRow, styles.calcRowStrong]}>
                      <Text style={styles.calcStrongLabel}>Số tiền hoàn lại thực tế</Text>
                      <Text style={styles.calcStrongValue}>{formatMoney(refundRealAmount)}</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Giá vé gốc (cũ)</Text>
                      <Text style={styles.calcValue}>{formatMoney(exchangeOriginalFare)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Giá vé mới</Text>
                      <Text style={styles.calcValue}>{formatMoney(exchangeNewFare)}</Text>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcLabel}>Phí đổi vé</Text>
                      <Text style={styles.calcValue}>- {formatMoney(exchangeChangeFee)}</Text>
                    </View>
                    <View style={[styles.calcRow, styles.calcRowStrong]}>
                      <Text style={styles.calcStrongLabel}>
                        {exchangeNeedPay < 0 ? 'So tien can thanh toan them' : 'So tien hoan lai'}
                      </Text>
                      <Text style={styles.calcStrongValue}>{exchangeNeedPay < 0 ? '+' : ''}{formatMoney(Math.abs(exchangeNeedPay))}</Text>
                    </View>
                  </>
                )}
              </View>
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>Thong bao Email/SMS se duoc gui ngay sau khi giao dich thanh cong.</Text>
              </View>
            </View>

            <View style={[styles.paymentSummaryCard, styles.paymentSummaryCardMethod]}>
              <Text style={styles.stepTitle}>02. Chon phuong thuc thanh toan</Text>
              <View style={styles.methodOptionWrap}>
                {(['bank', 'ewallet', 'card'] as RefundPayoutMethod[]).map((method) => {
                  const active = refundPayoutMethod === method;

                  return (
                    <Pressable
                      key={method}
                      style={[styles.methodOptionBtn, active && styles.methodOptionBtnActive]}
                      onPress={() => setRefundPayoutMethod(method)}>
                      <Text style={[styles.methodOptionText, active && styles.methodOptionTextActive]}>{payoutMethodLabel[method]}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.stepTitle}>03. Phuong thuc thanh toan</Text>
              <Text style={styles.paymentHint}>Quet QR de xac nhan nhanh va an toan.</Text>

              <View style={styles.qrFrame}>
                {paymentQrConfirmed ? (
                  <View style={styles.qrSuccessState}>
                    <View style={styles.qrSuccessIconWrap}>
                      <Text style={styles.qrSuccessIcon}>✓</Text>
                    </View>
                    <Text style={styles.qrSuccessTitle}>{isRefund ? 'Giao dich hoan tien thanh cong' : 'Giao dich thanh cong'}</Text>
                    <Text style={styles.qrSuccessSubtitle}>
                      {isRefund ? 'Yêu cầu hoàn vé đã được xác nhận.' : 'Yêu cầu đổi vé đã được xác nhận.'}
                    </Text>
                    <Text style={styles.qrSuccessSubtitle}>
                      {isRefund
                        ? 'Nguoi dung se nhan thong bao qua email de xem chi tiet phieu hoan.'
                        : 'Nguoi dung se nhan thong bao qua email de xem chi tiet giao dich.'}
                    </Text>
                  </View>
                ) : isCreatingPaymentSession ? (
                  <View style={styles.qrSuccessState}>
                    <View style={styles.qrSuccessIconWrap}>
                      <Text style={styles.qrSuccessIcon}>...</Text>
                    </View>
                    <Text style={styles.qrSuccessTitle}>Dang tao ma QR</Text>
                    <Text style={styles.qrSuccessSubtitle}>Vui long cho trong giay lat.</Text>
                  </View>
                ) : !paymentSessionUrl ? (
                  <View style={styles.qrSuccessState}>
                    <View style={styles.qrSuccessIconWrap}>
                      <Text style={styles.qrSuccessIcon}>?</Text>
                    </View>
                    <Text style={styles.qrSuccessTitle}>Chua co ma QR</Text>
                    <Text style={styles.qrSuccessSubtitle}>Chon phuong thuc roi bam Tao QR de tiep tuc.</Text>
                    <Pressable
                      style={[styles.primaryBtn, styles.primaryBtnFullWidth, !refundPayoutMethod && styles.primaryBtnDisabled]}
                      onPress={async () => {
                        if (!refundPayoutMethod) {
                          Alert.alert('Thong bao', 'Vui long chon phuong thuc thanh toan truoc khi tao QR.');
                          return;
                        }

                        await createPaymentSessionForRefundExchange(currentSettlementAmount);
                      }}>
                      <Text style={styles.primaryBtnText}>Tao QR de hoan tien cho nguoi dung</Text>
                    </Pressable>
                  </View>
                ) : !paymentQrScanned ? (
                  <>
                    <View style={styles.qrBoard}>
                      <QRCode
                        value={refundExchangeQrLink}
                        size={150}
                        color="#16365f"
                        backgroundColor="#ffffff"
                      />
                    </View>
                    <Text style={styles.qrCaption}>Quet ma bang dien thoai va bam Dong y o trang xac nhan.</Text>
                    <Text style={styles.linkText}>{refundExchangeQrLink}</Text>
                  </>
                ) : (
                  <View style={styles.qrSuccessState}>
                    <View style={styles.qrSuccessIconWrap}>
                      <Text style={styles.qrSuccessIcon}>✓</Text>
                    </View>
                    <Text style={styles.qrSuccessTitle}>Da xac nhan tren dien thoai</Text>
                    <Text style={styles.qrSuccessSubtitle}>Bam Xem them de hoan tat xu ly {isRefund ? 'hoan ve' : 'doi ve'}.</Text>
                  </View>
                )}
              </View>

              {paymentSessionUrl && !paymentQrConfirmed && (
                <View style={styles.qrOnlyBadge}>
                  <Text style={styles.qrOnlyBadgeText}>QR CODE</Text>
                </View>
              )}

              {paymentQrScanned && !paymentQrConfirmed && paymentSessionUrl && (
                <View style={[styles.actionBarBetween, isMobile && styles.actionBarBetweenMobile]}>
                  <Pressable
                    style={[
                      styles.primaryBtn,
                      !refundPayoutMethod && styles.primaryBtnDisabled,
                      isMobile && styles.primaryBtnFullWidth,
                    ]}
                    onPress={confirmPayment}>
                    <Text style={styles.primaryBtnText}>Xem them</Text>
                  </Pressable>
                </View>
              )}

              {paymentQrConfirmed && latestRefundExchangeReceipt && (
                <View style={styles.postSuccessWrap}>
                  <Text style={styles.stepTitle}>04. Cap nhat trang thai giao dich</Text>
                  <Text style={styles.infoText}>Ma QR da an va trang thai da cap nhat thanh cong trong he thong.</Text>
                  <Text style={styles.stepTitle}>05. Thong bao va luu chung tu</Text>
                  <Text style={styles.infoText}>{lastRefundNotice || 'Da gui thong bao cho khach hang.'}</Text>
                  <Text style={styles.infoText}>Da luu log giao dich: {refundExchangeLogs[0]?.transactionId ?? '--'}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      );
    }

    return (
      <View style={styles.contentPanel}>
        <View style={styles.paymentHeroCard}>
          <Text style={styles.paymentPageTitle}>Thanh Toán Đơn Đặt Chỗ</Text>
          <View style={[styles.paymentLookupRow, isMobile && styles.paymentLookupRowMobile]}>
            <View style={styles.paymentLookupField}>
              <Text style={styles.fieldLabel}>Mã Đặt Chỗ (PNR)</Text>
              <TextInput
                value={paymentLookupCode}
                onChangeText={handlePaymentLookupChange}
                onSubmitEditing={loadPaymentBooking}
                style={styles.searchInput}
                placeholder="VD: WNB5L1"
                placeholderTextColor="#8b98ab"
                autoCapitalize="characters"
              />
            </View>
            <View style={styles.paymentLookupField}>
              <Text style={styles.fieldLabel}>Họ Tên / Email</Text>
              <TextInput
                value={paymentBooking?.passenger ?? ''}
                editable={false}
                style={[styles.searchInput, styles.disabledInput]}
                placeholder="Tự động tải thông tin"
                placeholderTextColor="#8b98ab"
              />
            </View>
            <Pressable style={[styles.primaryBtn, isMobile && styles.primaryBtnFullWidth]} onPress={loadPaymentBooking}>
              <Text style={styles.primaryBtnText}>Tìm Đặt Chỗ</Text>
            </Pressable>
          </View>
        </View>

        {searchedBookingRow && (
          <View style={styles.tableHeaderCard}>
            <View style={styles.calcTable}>
              <View style={styles.calcRow}>
                <Text style={styles.calcLabel}>PNR</Text>
                <Text style={styles.calcValue}>{searchedBookingRow.bookingCode}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={styles.calcLabel}>Email</Text>
                <Text style={styles.calcValue}>{searchedBookingRow.email}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={styles.calcLabel}>Hành Trình</Text>
                <Text style={styles.calcValue}>{searchedBookingRow.route}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={styles.calcLabel}>Ngày Bay</Text>
                <Text style={styles.calcValue}>{searchedBookingRow.departure}</Text>
              </View>
              <View style={[styles.calcRow, styles.calcRowStrong]}>
                <Text style={styles.calcStrongLabel}>Trạng Thái</Text>
                <Text style={styles.calcStrongValue}>{searchedBookingRow.status}</Text>
              </View>
            </View>
          </View>
        )}

        {showPaymentIntro ? (
          <View style={styles.paymentSummaryGrid}>
            <View style={styles.paymentSummaryCard}>
              <Text style={styles.paymentSummaryTitle}>Điều Khoản Thanh Toán</Text>
              <Text style={styles.paymentHint}>Tích đồng ý điều khoản rồi bấm tiếp tục để mở màn quét QR.</Text>

              <Pressable style={styles.termsRow} onPress={() => setAcceptPaymentTerms((value) => !value)}>
                <View style={[styles.checkboxBox, acceptPaymentTerms && styles.checkboxBoxActive]}>
                  {acceptPaymentTerms ? <Text style={styles.checkboxMark}>✓</Text> : null}
                </View>
                <Text style={styles.termsText}>Đồng Ý Điều Khoản</Text>
              </Pressable>

              <View style={[styles.actionBarBetween, isMobile && styles.actionBarBetweenMobile]}>
                <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
                  <Text style={styles.secondaryBtnText}>Hủy</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.primaryBtn,
                    !acceptPaymentTerms && styles.primaryBtnDisabled,
                    isMobile && styles.primaryBtnFullWidth,
                  ]}
                  onPress={async () => {
                    if (!acceptPaymentTerms) {
                      Alert.alert('Thong bao', 'Vui long dong y dieu khoan truoc khi tiep tuc.');
                      return;
                    }

                    await createPaymentSessionForTicket();
                  }}>
                  <Text style={styles.primaryBtnText}>Tiếp Tục Tới QR</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        {!showPaymentIntro && (
        <View style={[styles.paymentSummaryGrid, isMobile && styles.paymentSummaryGridMobile]}>
          <View style={[styles.paymentSummaryCard, styles.paymentSummaryCardMoney]}>
            <Text style={styles.paymentSummaryTitle}>Thông Tin Tiền</Text>
            <Text style={styles.paymentHint}>Kiểm tra tổng tiền trước khi quét mã QR.</Text>
            <View style={styles.calcTable}>
              <View style={styles.calcRow}>
                <Text style={styles.calcLabel}>Giá vé</Text>
                <Text style={styles.calcValue}>{formatMoney(paymentFlight?.price ?? 0)}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={styles.calcLabel}>Thuế + phí sân bay</Text>
                <Text style={styles.calcValue}>{formatMoney(paymentFlight ? 210000 : 0)}</Text>
              </View>
              <View style={[styles.calcRow, styles.calcRowStrong]}>
                <Text style={styles.calcStrongLabel}>Tổng tiền cần trả</Text>
                <Text style={styles.calcStrongValue}>{formatMoney(paymentAmount)}</Text>
              </View>
            </View>
          </View>

          <View style={[styles.paymentSummaryCard, styles.paymentSummaryCardMethod]}>
            <Text style={styles.paymentSummaryTitle}>Phương Thức Thanh Toán</Text>
            <Text style={styles.paymentHint}>Phương thức khả dụng: VNPAY - QR</Text>

            <View style={styles.qrFrame}>
              {paymentBooking && (paymentQrConfirmed || paymentBooking.status === 'paid') ? (
                <View style={styles.qrSuccessState}>
                  <View style={styles.qrSuccessIconWrap}>
                    <Text style={styles.qrSuccessIcon}>✓</Text>
                  </View>
                  <Text style={styles.qrSuccessTitle}>Giao dịch thành công</Text>
                  <Text style={styles.qrSuccessSubtitle}>QR đã được xác nhận và hóa thành dấu tích.</Text>
                </View>
              ) : isCreatingPaymentSession ? (
                <View style={styles.qrSuccessState}>
                  <View style={styles.qrSuccessIconWrap}>
                    <Text style={styles.qrSuccessIcon}>...</Text>
                  </View>
                  <Text style={styles.qrSuccessTitle}>Đang tạo mã QR</Text>
                  <Text style={styles.qrSuccessSubtitle}>Vui lòng chờ trong giây lát.</Text>
                </View>
              ) : !paymentSessionUrl ? (
                <View style={styles.qrSuccessState}>
                  <View style={styles.qrSuccessIconWrap}>
                    <Text style={styles.qrSuccessIcon}>?</Text>
                  </View>
                  <Text style={styles.qrSuccessTitle}>Chưa có QR</Text>
                  <Text style={styles.qrSuccessSubtitle}>Quay lại Điều Khoản rồi bấm Tiếp Tục để tạo QR mới.</Text>
                </View>
              ) : !paymentBooking ? (
                <View style={styles.qrSuccessState}>
                  <View style={styles.qrSuccessIconWrap}>
                    <Text style={styles.qrSuccessIcon}>?</Text>
                  </View>
                  <Text style={styles.qrSuccessTitle}>Chưa có mã đặt chỗ</Text>
                  <Text style={styles.qrSuccessSubtitle}>Nhập PNR rồi bấm Tìm Đặt Chỗ để tạo QR thanh toán.</Text>
                </View>
              ) : (
                <>
                  <View style={styles.qrBoard}>
                    <QRCode
                      value={paymentQrValue}
                      size={150}
                      color="#16365f"
                      backgroundColor="#ffffff"
                    />
                  </View>
                  <Text style={styles.qrCaption}>Quét mã bằng điện thoại, mở Safari và bấm Đồng ý để hoàn tất.</Text>
                </>
              )}
            </View>

            <View style={styles.qrOnlyBadge}>
              <Text style={styles.qrOnlyBadgeText}>QR CODE</Text>
            </View>

            <View style={[styles.actionBarBetween, styles.paymentMethodActions, isMobile && styles.actionBarBetweenMobile]}>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  setPaymentStep('terms');
                  setPaymentSessionToken('');
                  setPaymentSessionUrl('');
                  setPaymentQrConfirmed(false);
                }}>
                <Text style={styles.secondaryBtnText}>Quay Lại Điều Khoản</Text>
              </Pressable>
            </View>
          </View>
        </View>
        )}

      </View>
    );
  }

  function renderPaymentSuccessSection() {
    const payment = lastSuccessPayment ?? (paymentBooking ? paymentMap[paymentBooking.bookingCode] : undefined);
    const booking = payment ? bookings.find((item) => item.bookingCode === payment.bookingCode) : paymentBooking;

    return (
      <View style={[styles.contentPanel, styles.successPanel]}>
        <View style={styles.successIconWrap}>
          <Text style={styles.successIcon}>✓</Text>
        </View>
        <Text style={styles.successTitle}>Giao dich thanh cong</Text>
        <Text style={styles.successSubTitle}>He thong da nhan callback thanh toan thanh cong tu VNPAY.</Text>

        <View style={styles.calcTable}>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>PNR</Text>
            <Text style={styles.calcValue}>{booking?.bookingCode ?? '--'}</Text>
          </View>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Email</Text>
            <Text style={styles.calcValue}>{booking?.passenger ?? '--'}</Text>
          </View>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Tong Tien</Text>
            <Text style={styles.calcValue}>{formatMoney(payment?.amount ?? paymentAmount)}</Text>
          </View>
          <View style={[styles.calcRow, styles.calcRowStrong]}>
            <Text style={styles.calcStrongLabel}>Thoi Gian Xac Nhan</Text>
            <Text style={styles.calcStrongValue}>{payment ? toDateLabel(payment.timestamp) : '--'}</Text>
          </View>
        </View>

        <View style={styles.actionBar}>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => {
              if (booking?.bookingCode) {
                navigate('refundExchange');
              } else {
                navigate('status');
              }
            }}>
            <Text style={styles.primaryBtnText}>Tiep tuc hoan doi</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
            <Text style={styles.secondaryBtnText}>Xem trang thai ve</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  function renderTicketDetailSection() {
    if (!detailBooking || !detailFlight) {
      return (
        <View style={styles.contentPanel}>
          <Text style={styles.sectionTitle}>Không tìm thấy thông tin vé</Text>
          <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
            <Text style={styles.secondaryBtnText}>Quay lại danh sách</Text>
          </Pressable>
        </View>
      );
    }

    const effectiveStatus = getEffectiveStatus(detailBooking);
    const statusInfo = statusColor[effectiveStatus] ?? statusColor.reserved;
    const amount = paymentMap[detailBooking.bookingCode]?.amount ?? detailFlight.price;

    return (
      <View style={styles.contentPanel}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <Text style={styles.sectionTitle}>Chi tiết vé</Text>
          <View style={{ backgroundColor: statusInfo.bg, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Text style={{ color: statusInfo.fg, fontWeight: '700', fontSize: 13 }}>{statusText[effectiveStatus]}</Text>
          </View>
        </View>

        {/* Flight info card */}
        <View style={[styles.calcTable, { marginBottom: 14 }]}>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Mã đặt chỗ</Text>
            <Text style={[styles.calcValue, { fontWeight: '700' }]}>{detailBooking.bookingCode}</Text>
          </View>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Hành khách</Text>
            <Text style={styles.calcValue}>{detailBooking.passenger}</Text>
          </View>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Hành trình</Text>
            <Text style={styles.calcValue}>{detailFlight.from} → {detailFlight.to}</Text>
          </View>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Ngày bay</Text>
            <Text style={styles.calcValue}>{toDateLabel(detailFlight.departureTime)}</Text>
          </View>
          <View style={[styles.calcRow, styles.calcRowStrong]}>
            <Text style={styles.calcStrongLabel}>Tổng tiền</Text>
            <Text style={styles.calcStrongValue}>{formatMoney(amount)}</Text>
          </View>
        </View>

        {/* Action buttons by status */}
        {effectiveStatus === 'reserved' && (
          <View style={{ gap: 10 }}>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                setPaymentLookupCode(detailBooking.bookingCode);
                setActiveBookingCode(detailBooking.bookingCode);
                setViewingRefundExchangeBookingCode('');
                navigate('payment');
              }}>
              <Text style={styles.primaryBtnText}>Thanh toán ngay</Text>
            </Pressable>
            <Pressable
              style={[styles.secondaryBtn, { borderColor: '#ef4444' }]}
              onPress={() => cancelBooking(detailBooking.bookingCode)}>
              <Text style={[styles.secondaryBtnText, { color: '#ef4444' }]}>Hủy đặt chỗ</Text>
            </Pressable>
            <Pressable style={[styles.secondaryBtn, { opacity: 0.7 }]} onPress={() => navigate('status')}>
              <Text style={styles.secondaryBtnText}>Quay lại</Text>
            </Pressable>
          </View>
        )}

        {effectiveStatus === 'paid' && (
          <View style={{ gap: 10 }}>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                setActionBookingCode(detailBooking.bookingCode);
                setRequestType('refund');
                setRequestReason('');
                setRequestNote('');
                setSelectedPassenger(true);
                setExchangeFlightId('');
                setViewingRefundExchangeBookingCode('');
                setActiveScreen('refundExchange');
              }}>
              <Text style={styles.primaryBtnText}>Hoàn / Đổi vé</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
              <Text style={styles.secondaryBtnText}>Quay lại</Text>
            </Pressable>
          </View>
        )}

        {effectiveStatus === 'exchanged' && (
          <View style={{ gap: 10 }}>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                const exchangeRecord = exchanges.find((item) => item.bookingCode === detailBooking.bookingCode);
                setActionBookingCode(detailBooking.bookingCode);
                setActiveBookingCode(detailBooking.bookingCode);
                setPaymentLookupCode(detailBooking.bookingCode);
                setRequestType('exchange');
                setRequestReason(detailBooking.reason || 'Lý do khác');
                setRequestNote('');
                setViewingRefundExchangeBookingCode('');
                setPaymentQrConfirmed(false);
                setPaymentQrScanned(false);
                setPaymentSessionToken('');
                setPaymentSessionUrl('');
                setAcceptPaymentTerms(false);
                setIsRefundExchangePayment(true);
                if (exchangeRecord) setExchangeOldFlightIdOverride(exchangeRecord.oldFlightId);
                setActiveScreen('refundExchange');
              }}>
              <Text style={styles.primaryBtnText}>Hoàn / Đổi vé</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
              <Text style={styles.secondaryBtnText}>Quay lại</Text>
            </Pressable>
          </View>
        )}

        {(effectiveStatus === 'refunded' || effectiveStatus === 'cancelled') && (
          <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
            <Text style={styles.secondaryBtnText}>Quay lại</Text>
          </Pressable>
        )}
      </View>
    );
  }

  function renderStatusSection() {
    return (
      <View style={styles.contentPanel}>
        <Text style={styles.heroTitle}>Danh sach ve theo doi trang thai</Text>

        <View style={styles.searchRow}>
          <TextInput
            value={searchBookingCode}
            onChangeText={setSearchBookingCode}
            style={styles.searchInput}
            placeholder="VD: VN8823X"
            placeholderTextColor="#8b98ab"
          />
          <Pressable style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Tim ve</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {([
            { value: 'all', label: 'Tat ca ve' },
            { value: 'reserved', label: statusText.reserved },
            { value: 'paid', label: statusText.paid },
            { value: 'pendingRefund', label: 'Cho hoan ve' },
            { value: 'pendingExchange', label: 'Cho doi ve' },
            { value: 'refunded', label: 'Da hoan ve' },
            { value: 'exchanged', label: 'Da doi ve' },
          ] as { value: StatusFilterValue; label: string }[]).map((option) => {
            const value = option.value;
            const active = statusFilter === value;
            return (
              <Pressable
                key={value}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setStatusFilter(value)}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.tableWrap}>
          <View style={[styles.tableRowBase, styles.tableHead]}>
            <Text style={[styles.tableHeadText, styles.colCode]}>Ma dat cho / Hanh khach</Text>
            <Text style={[styles.tableHeadText, styles.colStatus]}>Trang thai ve</Text>
            <Text style={[styles.tableHeadText, styles.colEvent]}>Su kien gan nhat</Text>
            <Text style={[styles.tableHeadText, styles.colReason]}>Nguyen nhan thay doi</Text>
            <Text style={[styles.tableHeadText, styles.colAction]}> </Text>
          </View>

          {visibleBookings.map((booking) => {
            const flight = flightById[booking.flightId];
            return (
              <View key={booking.bookingCode} style={[styles.tableRowBase, styles.tableBodyRow]}>
                <View style={styles.colCode}>
                  <Text style={styles.codeText}>{booking.bookingCode}</Text>
                  <Text style={styles.subText}>
                    {booking.passenger} - {flight ? `${flight.from} -> ${flight.to}` : booking.flightId}
                  </Text>
                </View>

                <View style={styles.colStatus}>
                  <Text
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: statusColor[booking.status].bg,
                        color: statusColor[booking.status].fg,
                      },
                    ]}>
                    {getBookingStatusText(booking)}
                  </Text>
                </View>

                <Text style={[styles.tableCellText, styles.colEvent]}>{getBookingLatestEventText(booking)}</Text>
                <Text style={[styles.tableCellText, styles.colReason]}>{booking.reason}</Text>

                <View style={styles.colAction}>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => {
                      openTicketDetail(booking.bookingCode, 'status');
                    }}>
                    <Text style={styles.secondaryBtnText}>Xem chi tiet</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  }

  function renderRefundExchangeSection() {
    const isLoaded = true;
    const requestReasonLabel = requestReason || 'Chon ly do hoan/doi ve (bat buoc)';

    return (
      <View style={styles.contentPanel}>
        <View style={styles.searchCard}>
          <Text style={styles.fieldLabel}>Ma Dat Cho (PNR)</Text>
          <View style={styles.searchRow}>
            <TextInput
              value={requestBookingCodeInput}
              onChangeText={setRequestBookingCodeInput}
              style={styles.searchInput}
              placeholder="VD: WNB5L1"
              placeholderTextColor="#8b98ab"
              autoCapitalize="characters"
            />
            <Pressable style={styles.primaryBtn} onPress={loadRequestBooking}>
              <Text style={styles.primaryBtnText}>Tai thong tin ve</Text>
            </Pressable>
          </View>
          <Text style={styles.helperText}>
            {isLoaded ? 'Ve da thanh toan, ban co the gui yeu cau hoan hoac doi ve.' : 'Nhap ma dat cho va nhan Tai thong tin ve de bat dau hoan/doi ve.'}
          </Text>
        </View>

        {!isLoaded && (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Nhap ma dat cho va nhan Tai thong tin ve de bat dau hoan/doi ve.</Text>
          </View>
        )}

        {isLoaded && (
          <>
        <View style={styles.ticketCard}>
          <Text style={styles.ticketCode}>{actionBooking?.bookingCode ?? '...'}</Text>
          <Text style={styles.ticketStatus}>Trang thai: {actionBooking ? getBookingStatusText(actionBooking) : 'N/A'}</Text>
          <View style={styles.separator} />
          <View style={styles.ticketInfoRow}>
            <View style={styles.ticketInfoBlock}>
              <Text style={styles.ticketInfoLabel}>Chuyen bay di</Text>
              <Text style={styles.ticketInfoValue}>{actionFlight ? `${actionFlight.from} -> ${actionFlight.to}` : '...'}</Text>
            </View>
            <View style={styles.ticketInfoBlock}>
              <Text style={styles.ticketInfoLabel}>Email</Text>
              <Text style={styles.ticketInfoValue}>{actionBooking?.passenger ?? '...'}</Text>
            </View>
            <View style={styles.ticketInfoBlock}>
              <Text style={styles.ticketInfoLabel}>Ngay bay</Text>
              <Text style={styles.ticketInfoValue}>{actionFlight ? toDateLabel(actionFlight.departureTime) : '...'}</Text>
            </View>
          </View>
        </View>

        <View style={styles.tabRow}>
          <Pressable
            style={[styles.smallTab, requestType === 'refund' && styles.smallTabActive]}
            onPress={() => setRequestType('refund')}>
            <Text style={[styles.smallTabText, requestType === 'refund' && styles.smallTabTextActive]}>Hoan ve</Text>
          </Pressable>
          <Pressable
            style={[styles.smallTab, requestType === 'exchange' && styles.smallTabActive]}
            onPress={() => setRequestType('exchange')}>
            <Text style={[styles.smallTabText, requestType === 'exchange' && styles.smallTabTextActive]}>Doi ve</Text>
          </Pressable>
        </View>

        <View style={[styles.refundGrid, isMobile && styles.refundGridMobile]}>
          <View style={styles.gridCol}>
            <Text style={styles.sectionLabel}>1. Chọn hành khách cần xử lý</Text>
            <Text style={styles.fieldLabel}>Nhóm hành khách theo mã đặt chỗ</Text>
            <View style={styles.selectFake}>
              <Text style={styles.selectText}>{actionBooking?.bookingCode ? `${actionBooking.bookingCode} - 1 hành khách` : '...'}</Text>
            </View>

            <Pressable style={styles.passengerCard} onPress={() => setSelectedPassenger((value) => !value)}>
              <Text style={styles.passengerTitle}>{selectedPassenger ? '[x]' : '[ ]'} a - Người lớn</Text>
              <Text style={styles.passengerText}>Giá vé: {actionBooking ? formatMoney(refundOriginalFare) : '0 đ'}</Text>
              <Text style={styles.passengerText}>Email: {actionBooking?.passenger ?? '...'}</Text>
              <Text style={styles.passengerText}>PNR: {actionBooking?.bookingCode ?? '...'}</Text>
              <Text style={styles.passengerText}>Ngày bay: {actionFlight ? toDateLabel(actionFlight.departureTime) : '...'}</Text>
              <Text style={styles.passengerText}>Hành trình: {actionFlight ? `${actionFlight.from} -> ${actionFlight.to}` : '...'}</Text>
            </Pressable>

            {requestType === 'exchange' && (
              <>
                <Text style={styles.sectionLabel}>3. Chọn chuyến bay mới để đổi</Text>
                <Text style={styles.fieldLabel}>Lịch ngày bay tương lai</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {exchangeDateOptions.map((dateKey) => {
                    const active = exchangeDateFilter === dateKey;
                    return (
                      <Pressable
                        key={dateKey}
                        style={[styles.selectChip, active && styles.selectChipActive]}
                        onPress={() => setExchangeDateFilter(dateKey)}>
                        <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                          {new Date(dateKey).toLocaleDateString('vi-VN', {
                            weekday: 'short',
                            day: '2-digit',
                            month: '2-digit',
                          })}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text style={styles.fieldLabel}>Danh sách chuyến bay tương lai</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {filteredExchangeCandidates.map((flight) => {
                    const active = targetExchangeFlight?.flightId === flight.flightId;
                    return (
                      <Pressable
                        key={flight.flightId}
                        style={[styles.selectChip, active && styles.selectChipActive]}
                        onPress={() => setExchangeFlightId(flight.flightId)}>
                        <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                          {`${flight.flightId} - ${flight.from} -> ${flight.to} - ${toDateLabel(flight.departureTime)} - ${formatMoney(flight.price)}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                {filteredExchangeCandidates.length === 0 && (
                  <Text style={styles.helperText}>Khong co chuyen bay phu hop trong ngay da chon.</Text>
                )}
              </>
            )}
          </View>

          <View style={styles.gridCol}>
            <Text style={styles.sectionLabel}>2. Lý do hoàn/đổi vé</Text>
            <Pressable style={styles.dropdownToggle} onPress={() => setIsReasonDropdownOpen((prev) => !prev)}>
              <Text style={[styles.selectText, !requestReason && styles.placeholderText]}>{requestReasonLabel}</Text>
              <Text style={styles.dropdownArrow}>{isReasonDropdownOpen ? '▲' : '▼'}</Text>
            </Pressable>
            {isReasonDropdownOpen && (
              <View style={styles.dropdownList}>
                {reasonOptions.map((reason) => {
                  const active = reason === requestReason;
                  return (
                    <Pressable
                      key={reason}
                      style={[styles.dropdownItem, active && styles.dropdownItemActive]}
                      onPress={() => {
                        setRequestReason(reason);
                        setIsReasonDropdownOpen(false);
                      }}>
                      <Text style={[styles.dropdownItemText, active && styles.dropdownItemTextActive]}>{reason}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Text style={styles.fieldLabel}>Thay đổi lý do nếu cần</Text>
            <TextInput
              value={requestNote}
              onChangeText={setRequestNote}
              style={[styles.searchInput, styles.noteInput]}
              placeholder="Ghi chú thêm chi tiết (không bắt buộc)"
              placeholderTextColor="#8b98ab"
              multiline
            />
          </View>
        </View>

        <View style={styles.summaryPanel}>
          {requestType === 'refund' ? (
            <>
              <Text style={styles.sectionLabel}>3. Chi tiết hoàn tiền dự kiến</Text>
              <View style={styles.calcTable}>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Giá vé cũ</Text>
                  <Text style={styles.calcValue}>{formatMoney(refundOriginalFare)}</Text>
                </View>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Thuế + phí sân bay</Text>
                  <Text style={styles.calcValue}>- {formatMoney(refundAirportTax)}</Text>
                </View>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Phí xử lý hoàn vé</Text>
                  <Text style={styles.calcValue}>- {formatMoney(refundServiceFee)}</Text>
                </View>
                <View style={[styles.calcRow, styles.calcRowStrong]}>
                  <Text style={styles.calcStrongLabel}>Số tiền hoàn lại thực tế</Text>
                  <Text style={styles.calcStrongValue}>{formatMoney(refundRealAmount)}</Text>
                </View>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.sectionLabel}>4. Chi tiết đổi vé dự kiến</Text>
              <View style={styles.calcTable}>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Giá vé cũ</Text>
                  <Text style={styles.calcValue}>{formatMoney(exchangeOriginalFare)}</Text>
                </View>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Giá vé mới</Text>
                  <Text style={styles.calcValue}>{formatMoney(exchangeNewFare)}</Text>
                </View>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Phí đổi vé</Text>
                  <Text style={styles.calcValue}>- {formatMoney(exchangeChangeFee)}</Text>
                </View>
                <View style={[styles.calcRow, styles.calcRowStrong]}>
                  <Text style={styles.calcStrongLabel}>{exchangeNeedPay < 0 ? 'Số tiền cần thanh toán thêm' : 'Số tiền hoàn lại'}</Text>
                  <Text style={styles.calcStrongValue}>{exchangeNeedPay < 0 ? '+' : ''}{formatMoney(Math.abs(exchangeNeedPay))}</Text>
                </View>
              </View>
            </>
          )}
        </View>

        <View style={styles.actionBarBetween}>
          <Pressable style={styles.secondaryBtn} onPress={() => navigate('status')}>
            <Text style={styles.secondaryBtnText}>Quay lại</Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => {
              if (!actionBooking) {
                Alert.alert('Thong bao', 'Vui long tai booking truoc khi xem chi tiet.');
                return;
              }

              openTicketDetail(actionBooking.bookingCode, 'refundExchange');
            }}>
            <Text style={styles.secondaryBtnText}>Xem chi tiet ve</Text>
          </Pressable>

          <Pressable style={styles.primaryBtn} onPress={requestType === 'refund' ? submitRefund : submitExchange}>
            <Text style={styles.primaryBtnText}>
              {requestType === 'refund' ? 'Gửi yêu cầu hoàn vé' : 'Gửi yêu cầu đổi vé'}
            </Text>
          </Pressable>
        </View>
          </>
        )}
      </View>
    );
  }

  function renderContactSection() {
    return (
      <View style={styles.contentPanel}>
        <Text style={styles.sectionTitle}>Lien he</Text>
        <Text style={styles.description}>Hotline: 1900 1100</Text>
        <Text style={styles.description}>Email: support@skyblue.vn</Text>
        <Text style={styles.description}>Dia chi: 1 Nguyen Hue, Quan 1, TP.HCM</Text>
      </View>
    );
  }

  function renderCurrentSection() {
    switch (activeScreen) {
      case 'home':
        return renderSearchStub();
      case 'order':
        return renderOrderStub();
      case 'payment':
        return renderPaymentSection();
      case 'paymentSuccess':
        return renderPaymentSuccessSection();
      case 'status':
        return renderStatusSection();
      case 'ticketDetail':
        return renderTicketDetailSection();
      case 'refundExchange':
        return renderRefundExchangeSection();
      default:
        return renderContactSection();
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView style={styles.page} contentContainerStyle={styles.pageContent}>
        {!hideNavigation && (
        <View style={styles.headerWrap}>
          <View style={styles.topStrip}>
            <Text style={styles.stripText}>Khuyen mai  Ho tro  Dat cho cua toi</Text>
          </View>

          <View style={styles.headerMain}>
            <View>
              <Text style={[styles.brand, isMobile && styles.brandMobile]}>Skyblue</Text>
              <Text style={[styles.brandSub, isMobile && styles.brandSubMobile]}>Dat ve may bay nhanh chong va tien loi</Text>
            </View>

            <View style={styles.headerRight}>
              {isMobile ? (
                <Pressable style={styles.menuToggle} onPress={() => setIsMenuOpen((value) => !value)}>
                  <Text style={styles.menuToggleText}>{isMenuOpen ? 'x' : '☰'}</Text>
                </Pressable>
              ) : (
                <>
                  <Pressable style={styles.localeSwitch}>
                    <Text style={styles.localeText}>VNI | ENG</Text>
                  </Pressable>
                  <Pressable style={styles.logoutBtn}>
                    <Text style={styles.logoutText}>Dang xuat</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>

          {!isMobile && (
            <View style={styles.navRow}>
              {menuItems.map((item) => {
                const active = item.key === activeScreen;
                return (
                  <Pressable
                    key={item.key}
                    style={[styles.navItem, active && styles.navItemActive]}
                    onPress={() => navigate(item.key)}>
                    <Text style={styles.navText}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {isMobile && isMenuOpen && (
            <View style={styles.mobileMenu}>
              {menuItems.map((item) => {
                const active = item.key === activeScreen;
                return (
                  <Pressable
                    key={item.key}
                    style={[styles.mobileMenuItem, active && styles.mobileMenuItemActive]}
                    onPress={() => navigate(item.key)}>
                    <Text style={[styles.mobileMenuText, active && styles.mobileMenuTextActive]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
        )}

        <View style={styles.body}>{renderCurrentSection()}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#d7dde6',
  },
  pageContent: {
    paddingBottom: 24,
  },
  headerWrap: {
    backgroundColor: '#1f5598',
  },
  topStrip: {
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#2d67af',
  },
  stripText: {
    color: '#d8e8ff',
    fontSize: 14,
    fontWeight: '600',
  },
  headerMain: {
    minHeight: 82,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {
    color: '#f0f6ff',
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '800',
  },
  brandMobile: {
    fontSize: 24,
    lineHeight: 26,
  },
  brandSub: {
    color: '#d6e6ff',
    fontSize: 18,
    marginTop: 2,
  },
  brandSubMobile: {
    fontSize: 13,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  localeSwitch: {
    borderWidth: 1,
    borderColor: '#87addf',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  localeText: {
    color: '#f0f7ff',
    fontWeight: '700',
  },
  logoutBtn: {
    borderRadius: 999,
    backgroundColor: '#edf4ff',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  logoutText: {
    color: '#1e5598',
    fontWeight: '700',
  },
  menuToggle: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#edf4ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuToggleText: {
    color: '#1f5598',
    fontSize: 22,
    fontWeight: '700',
  },
  navRow: {
    borderTopWidth: 1,
    borderTopColor: '#326eb6',
    minHeight: 66,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 30,
    paddingHorizontal: 20,
  },
  navItem: {
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    paddingBottom: 8,
  },
  navItemActive: {
    borderBottomColor: '#ebf4ff',
  },
  navText: {
    color: '#ebf4ff',
    fontSize: 20,
    fontWeight: '700',
  },
  mobileMenu: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
  },
  mobileMenuItem: {
    borderWidth: 1,
    borderColor: '#3c76bc',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  mobileMenuItemActive: {
    borderColor: '#e9f2ff',
    backgroundColor: '#2d67ad',
  },
  mobileMenuText: {
    color: '#e2efff',
    fontSize: 16,
    fontWeight: '600',
  },
  mobileMenuTextActive: {
    color: '#ffffff',
  },
  body: {
    width: '100%',
    maxWidth: 1140,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  contentPanel: {
    borderWidth: 1,
    borderColor: '#bfcadc',
    borderRadius: 10,
    backgroundColor: '#eef2f8',
    padding: 10,
    gap: 10,
  },
  heroTitle: {
    fontSize: 56,
    lineHeight: 58,
    color: '#1b3558',
    fontWeight: '900',
  },
  sectionTitle: {
    fontSize: 26,
    color: '#1d3f69',
    fontWeight: '800',
  },
  description: {
    color: '#365478',
    fontSize: 15,
    lineHeight: 22,
  },
  searchCard: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 10,
    backgroundColor: '#f7f9fd',
    padding: 10,
    gap: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  searchInput: {
    flex: 1,
    minWidth: 220,
    borderWidth: 1,
    borderColor: '#c5d1e2',
    borderRadius: 8,
    backgroundColor: '#ffffff',
    color: '#1a3558',
    fontSize: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  helperText: {
    color: '#34527b',
    fontSize: 14,
  },
  fieldLabel: {
    color: '#27496f',
    fontSize: 14,
    fontWeight: '700',
  },
  ticketCard: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 10,
    backgroundColor: '#f7f9fd',
    padding: 10,
    gap: 6,
  },
  ticketCode: {
    color: '#1e4577',
    fontSize: 26,
    fontWeight: '800',
  },
  ticketStatus: {
    color: '#4e6484',
    fontSize: 15,
  },
  separator: {
    borderTopWidth: 1,
    borderTopColor: '#ccd7e7',
    marginVertical: 2,
  },
  ticketInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
  },
  ticketInfoBlock: {
    minWidth: 160,
    gap: 3,
  },
  ticketInfoLabel: {
    color: '#3c5a80',
    fontSize: 13,
  },
  ticketInfoValue: {
    color: '#21466f',
    fontSize: 15,
    fontWeight: '700',
  },
  paymentHeroCard: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 10,
    backgroundColor: '#f7f9fd',
    padding: 12,
    gap: 10,
  },
  paymentPageTitle: {
    color: '#1d4676',
    fontSize: 28,
    fontWeight: '800',
  },
  paymentLookupRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-end',
    flexWrap: 'wrap',
  },
  paymentLookupRowMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  paymentLookupField: {
    flex: 1,
    minWidth: 220,
    gap: 6,
  },
  primaryBtnFullWidth: {
    width: '100%',
    alignItems: 'center',
  },
  disabledInput: {
    backgroundColor: '#f1f4f8',
  },
  paymentSummaryGrid: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
    flexWrap: 'wrap',
    alignItems: 'stretch',
  },
  paymentSummaryGridMobile: {
    flexDirection: 'column',
  },
  paymentSummaryCard: {
    flex: 1,
    minWidth: 300,
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 14,
    backgroundColor: '#ffffff',
    padding: 14,
    gap: 10,
    shadowColor: '#0f2d52',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  paymentSummaryCardMoney: {
    justifyContent: 'space-between',
  },
  paymentSummaryCardMethod: {
    justifyContent: 'space-between',
  },
  paymentMethodActions: {
    justifyContent: 'flex-end',
  },
  paymentSummaryTitle: {
    color: '#1f4778',
    fontSize: 19,
    fontWeight: '800',
  },
  paymentHint: {
    color: '#58708d',
    fontSize: 13,
    marginTop: -1,
    lineHeight: 18,
  },
  qrOnlyBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: '#eaf3ff',
    borderWidth: 1,
    borderColor: '#b7cbe3',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  qrOnlyBadgeText: {
    color: '#24528b',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  qrFrame: {
    borderWidth: 1,
    borderColor: '#c3d0e3',
    borderRadius: 12,
    backgroundColor: '#ffffff',
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 250,
  },
  qrBoard: {
    width: 180,
    height: 180,
    padding: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d4deec',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCaption: {
    color: '#274b74',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  qrSuccessState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 180,
  },
  qrSuccessIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: '#1f9b53',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrSuccessIcon: {
    color: '#1f9b53',
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 34,
  },
  qrSuccessTitle: {
    color: '#1f7b49',
    fontSize: 18,
    fontWeight: '800',
  },
  qrSuccessSubtitle: {
    color: '#58708d',
    fontSize: 13,
    textAlign: 'center',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  checkboxBox: {
    width: 16,
    height: 16,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: '#8aa3c2',
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxActive: {
    backgroundColor: '#2a67af',
    borderColor: '#2a67af',
  },
  checkboxMark: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 11,
  },
  termsText: {
    color: '#274b74',
    fontSize: 13,
    fontWeight: '700',
  },
  stepTitle: {
    color: '#1f4778',
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  methodOptionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 2,
  },
  methodOptionBtn: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 10,
    backgroundColor: '#f7f9fd',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  methodOptionBtnActive: {
    borderColor: '#2461a9',
    backgroundColor: '#e8f1ff',
  },
  methodOptionText: {
    color: '#2d5178',
    fontSize: 13,
    fontWeight: '700',
  },
  methodOptionTextActive: {
    color: '#1e4c81',
  },
  infoBox: {
    borderWidth: 1,
    borderColor: '#d4deec',
    borderRadius: 10,
    backgroundColor: '#f6f9fd',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoText: {
    color: '#365577',
    fontSize: 13,
  },
  linkText: {
    color: '#2c5b92',
    fontSize: 11,
    textAlign: 'center',
  },
  postSuccessWrap: {
    borderTopWidth: 1,
    borderTopColor: '#d4deec',
    marginTop: 6,
    paddingTop: 8,
    gap: 6,
  },
  primaryBtnDisabled: {
    opacity: 0.5,
  },
  tableHeaderCard: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 10,
    backgroundColor: '#f7f9fd',
    padding: 10,
    gap: 8,
    marginTop: 8,
  },
  formCard: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 10,
    backgroundColor: '#f7f9fd',
    padding: 10,
    gap: 10,
  },
  formTitle: {
    color: '#1f4778',
    fontSize: 18,
    fontWeight: '800',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#b9c6d9',
    borderRadius: 999,
    backgroundColor: '#edf2f8',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: {
    borderColor: '#2461a9',
    backgroundColor: '#2461a9',
  },
  chipText: {
    color: '#315173',
    fontSize: 13,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#ffffff',
  },
  primaryBtn: {
    backgroundColor: '#2a67af',
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: '#b8c7dc',
    borderRadius: 9,
    backgroundColor: '#edf3fc',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  secondaryBtnText: {
    color: '#2c5b92',
    fontSize: 14,
    fontWeight: '700',
  },
  actionBar: {
    alignItems: 'flex-end',
  },
  actionBarBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  actionBarBetweenMobile: {
    alignItems: 'stretch',
  },
  tableWrap: {
    borderWidth: 1,
    borderColor: '#c3cedf',
    borderRadius: 8,
    overflow: 'hidden',
  },
  tableRowBase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 10,
    flexWrap: 'wrap',
  },
  tableHead: {
    backgroundColor: '#e3eaf4',
    borderBottomWidth: 1,
    borderBottomColor: '#c3cedf',
  },
  tableHeadText: {
    color: '#21466f',
    fontSize: 14,
    fontWeight: '800',
  },
  tableBodyRow: {
    backgroundColor: '#f8fafd',
    borderBottomWidth: 1,
    borderBottomColor: '#d7dfea',
  },
  colCode: {
    flex: 2,
    minWidth: 220,
  },
  colStatus: {
    flex: 1,
    minWidth: 120,
  },
  colEvent: {
    flex: 1.5,
    minWidth: 170,
  },
  colReason: {
    flex: 1.5,
    minWidth: 170,
  },
  colAction: {
    flex: 0.8,
    minWidth: 120,
    alignItems: 'flex-start',
  },
  codeText: {
    color: '#1b3f68',
    fontSize: 22,
    fontWeight: '800',
  },
  subText: {
    color: '#4f6788',
    fontSize: 13,
    marginTop: 3,
  },
  tableCellText: {
    color: '#2b486e',
    fontSize: 13,
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: '800',
    alignSelf: 'flex-start',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallTab: {
    borderWidth: 1,
    borderColor: '#b7c7db',
    borderRadius: 8,
    backgroundColor: '#edf2f8',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  smallTabActive: {
    backgroundColor: '#2a67af',
    borderColor: '#2a67af',
  },
  smallTabText: {
    color: '#2f5379',
    fontWeight: '700',
  },
  smallTabTextActive: {
    color: '#ffffff',
  },
  formGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  formGridMobile: {
    flexDirection: 'column',
  },
  refundGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  refundGridMobile: {
    flexDirection: 'column',
  },
  gridCol: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#c3cede',
    borderRadius: 9,
    backgroundColor: '#f5f8fd',
    padding: 8,
    gap: 8,
  },
  sectionLabel: {
    color: '#1e4576',
    fontSize: 18,
    fontWeight: '800',
  },
  selectFake: {
    borderWidth: 1,
    borderColor: '#c4d0e1',
    borderRadius: 8,
    backgroundColor: '#ffffff',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  dropdownToggle: {
    borderWidth: 1,
    borderColor: '#c4d0e1',
    borderRadius: 8,
    backgroundColor: '#ffffff',
    paddingHorizontal: 10,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dropdownArrow: {
    color: '#315173',
    fontSize: 12,
    fontWeight: '800',
  },
  dropdownList: {
    borderWidth: 1,
    borderColor: '#c4d0e1',
    borderRadius: 8,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  dropdownItem: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#e4ebf5',
  },
  dropdownItemActive: {
    backgroundColor: '#edf3fc',
  },
  dropdownItemText: {
    color: '#2d5178',
    fontSize: 14,
  },
  dropdownItemTextActive: {
    color: '#1e4c81',
    fontWeight: '700',
  },
  placeholderText: {
    color: '#8b98ab',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  summaryPanel: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#c3cede',
    borderRadius: 9,
    backgroundColor: '#f5f8fd',
    padding: 8,
    gap: 8,
  },
  successPanel: {
    backgroundColor: '#e7f4e9',
  },
  successIconWrap: {
    alignSelf: 'center',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: '#1f9b53',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  successIcon: {
    color: '#1f9b53',
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 28,
  },
  successTitle: {
    color: '#16365f',
    textAlign: 'center',
    fontSize: 42,
    fontWeight: '900',
  },
  successSubTitle: {
    color: '#4f6788',
    textAlign: 'center',
    fontSize: 14,
    marginBottom: 8,
  },
  selectText: {
    color: '#2c4f75',
    fontSize: 14,
    fontWeight: '600',
  },
  passengerCard: {
    borderWidth: 1,
    borderColor: '#c4d0e1',
    borderRadius: 8,
    backgroundColor: '#f1f5fb',
    padding: 10,
    gap: 5,
  },
  passengerTitle: {
    color: '#1d436f',
    fontSize: 16,
    fontWeight: '800',
  },
  passengerText: {
    color: '#3f5c81',
    fontSize: 14,
  },
  selectChip: {
    borderWidth: 1,
    borderColor: '#c2cedf',
    borderRadius: 8,
    backgroundColor: '#ffffff',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  selectChipActive: {
    borderColor: '#2563ac',
    backgroundColor: '#ecf3fd',
  },
  selectChipText: {
    color: '#2d5178',
    fontSize: 13,
  },
  selectChipTextActive: {
    color: '#1e4c81',
    fontWeight: '700',
  },
  calcTable: {
    borderWidth: 1,
    borderColor: '#c4cede',
    borderRadius: 8,
    overflow: 'hidden',
  },
  calcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#f6f9fd',
    borderBottomWidth: 1,
    borderBottomColor: '#d7dfeb',
  },
  calcRowStrong: {
    backgroundColor: '#e7effb',
  },
  calcLabel: {
    color: '#365577',
    fontSize: 14,
  },
  calcValue: {
    color: '#244a75',
    fontSize: 14,
    fontWeight: '700',
  },
  calcStrongLabel: {
    color: '#1f4a80',
    fontSize: 14,
    fontWeight: '800',
  },
  calcStrongValue: {
    color: '#1f4a80',
    fontSize: 14,
    fontWeight: '800',
  },
  noteInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
});

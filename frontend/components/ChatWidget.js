import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Modal,
  StyleSheet,
  Platform,
  Animated,
  KeyboardAvoidingView,
} from 'react-native';
// ---------------------------------------------------------------------------
// Menu chính — hiển thị khi mở chat hoặc khi bấm "Quay lại menu"
// ---------------------------------------------------------------------------
const MAIN_MENU = ['Đặt vé máy bay', 'Thông tin hành lý', 'Hoàn / Đổi vé', 'Thanh toán', 'Check-in', 'Tra cứu chuyến bay', 'Khuyến mãi & Ưu đãi', 'Liên hệ hỗ trợ'];

// ---------------------------------------------------------------------------
// Mẫu trả lời theo chủ đề
// ---------------------------------------------------------------------------
const TOPIC_RULES = [
  {
    keywords: ['đặt vé', 'dat ve', 'mua vé', 'mua ve', 'book', 'booking', 'đặt chỗ', 'dat cho'],
    response:
      'Để đặt vé máy bay tại MayBay, Quý khách thực hiện theo các bước:\n\n1️⃣ Chọn hành trình (điểm đi, điểm đến, ngày bay)\n2️⃣ Chọn chuyến bay phù hợp\n3️⃣ Nhập thông tin hành khách\n4️⃣ Chọn hạng ghế & chỗ ngồi\n5️⃣ Thanh toán — vé được xác nhận ngay\n\nLưu ý: Quý khách cần đặt vé trước giờ bay ít nhất 1 tiếng.',
    suggestions: ['Thanh toán', 'Thông tin hành lý', 'Quay lại menu chính'],
  },
  {
    keywords: ['hành lý', 'hanh ly', 'hành lí', 'baggage', 'luggage', 'túi xách', 'vali', 'ký gửi', 'xách tay'],
    response:
      'Quy định hành lý của MayBay:\n\n🎒 Hành lý xách tay:\n• Tối đa 7kg, kích thước 56×36×23cm\n• Mỗi hành khách được mang 1 kiện\n\n🧳 Hành lý ký gửi:\n• Gói Phổ thông: 20kg\n• Gói Linh hoạt: 30kg\n• Phí hành lý thêm: 200.000đ/kg\n\n🚫 Vật phẩm bị cấm: chất lỏng > 100ml (trong xách tay), vật sắc nhọn, pin lithium rời > 160Wh.',
    suggestions: ['Đặt vé máy bay', 'Check-in', 'Quay lại menu chính'],
  },
  {
    keywords: ['hoàn vé', 'hoan ve', 'đổi vé', 'doi ve', 'refund', 'huỷ vé', 'hủy vé', 'cancel', 'hủy chuyến', 'hoàn tiền', 'hoan tien'],
    response:
      'Chính sách Hoàn / Đổi vé của MayBay:\n\n↩️ Hoàn vé:\n• Hủy trước 24h: hoàn 80% giá vé\n• Hủy trong vòng 2–24h: hoàn 50% giá vé\n• Hủy dưới 2h hoặc sau khởi hành: không hoàn tiền\n• Thời gian xử lý: 7–14 ngày làm việc\n\n🔄 Đổi vé:\n• Đổi lịch bay miễn phí nếu trước 24h\n• Phí đổi vé trong vòng 2–24h: 150.000đ/vé\n\nĐể thực hiện, Quý khách vào mục "Trạng thái vé" → chọn vé → bấm "Hoàn / Đổi vé".',
    suggestions: ['Tra cứu chuyến bay', 'Liên hệ hỗ trợ', 'Quay lại menu chính'],
  },
  {
    keywords: ['thanh toán', 'thanh toan', 'payment', 'trả tiền', 'momo', 'vnpay', 'zalopay', 'thẻ', 'ngân hàng', 'ngan hang', 'chuyển khoản'],
    response:
      'MayBay hỗ trợ các phương thức thanh toán:\n\n💳 Thẻ ngân hàng: Visa, Mastercard, JCB, ATM nội địa\n📱 Ví điện tử: MoMo, ZaloPay, VNPay\n🏦 Chuyển khoản ngân hàng\n💰 Trả góp 0% lãi suất (một số ngân hàng liên kết)\n\nMã QR thanh toán có hiệu lực 10 phút kể từ khi tạo. Giao dịch được mã hoá SSL 256-bit.\n\nNếu gặp sự cố thanh toán, vui lòng liên hệ hotline để được hỗ trợ ngay.',
    suggestions: ['Đặt vé máy bay', 'Liên hệ hỗ trợ', 'Quay lại menu chính'],
  },
  {
    keywords: ['check in', 'checkin', 'check-in', 'lên máy bay', 'boarding', 'thủ tục', 'thu tuc', 'cổng bay', 'cong bay'],
    response:
      'Thông tin Check-in:\n\n🌐 Online check-in:\n• Mở từ 24h đến 1h trước giờ khởi hành\n• Thực hiện trên ứng dụng hoặc website MayBay\n• Có thể chọn chỗ ngồi khi check-in online\n\n🏢 Check-in tại sân bay:\n• Quầy mở cửa: 2h trước giờ bay\n• Quầy đóng cửa: 45 phút trước giờ bay\n• Cần mang CCCD/Hộ chiếu + mã đặt vé\n\n⭐ Ưu tiên: Hạng Thương gia và hội viên Vàng/Bạch Kim được check-in riêng.',
    suggestions: ['Thông tin hành lý', 'Đặt vé máy bay', 'Quay lại menu chính'],
  },
  {
    keywords: ['tra cứu', 'tra cuu', 'tìm kiếm', 'tim kiem', 'chuyến bay', 'chuyen bay', 'lịch bay', 'lich bay', 'search', 'tìm vé', 'tim ve'],
    response:
      'Tra cứu chuyến bay tại MayBay:\n\n🔍 Có thể tra cứu theo:\n• Mã đặt chỗ (PNR) — ví dụ: MB123456\n• Số hiệu chuyến bay — ví dụ: VN123\n• Họ tên hành khách + ngày bay\n\n📋 Xem trạng thái vé:\nVào mục "Trạng thái vé" trong ứng dụng để xem toàn bộ vé đã đặt, thanh toán và lịch bay của Quý khách.',
    suggestions: ['Đặt vé máy bay', 'Hoàn / Đổi vé', 'Quay lại menu chính'],
  },
  {
    keywords: ['khuyến mãi', 'khuyen mai', 'ưu đãi', 'uu dai', 'giảm giá', 'giam gia', 'sale', 'promo', 'coupon', 'voucher', 'mã giảm'],
    response:
      'Các chương trình ưu đãi của MayBay:\n\n🎉 Ưu đãi hiện có:\n• Giảm 15% cho chuyến bay nội địa đặt trước 30 ngày\n• Miễn phí 1 hành lý ký gửi cho hội viên MayBay+\n• Combo khứ hồi tiết kiệm đến 20%\n\n📧 Đăng ký nhận thông báo ưu đãi:\nGửi email tới promotions@maybay.vn hoặc bật thông báo trong ứng dụng để không bỏ lỡ.\n\nChương trình có thể thay đổi theo thời gian. Liên hệ hotline để biết thêm chi tiết.',
    suggestions: ['Đặt vé máy bay', 'Liên hệ hỗ trợ', 'Quay lại menu chính'],
  },
  {
    keywords: ['liên hệ', 'lien he', 'hotline', 'điện thoại', 'dien thoai', 'email', 'tổng đài', 'tong dai', 'nhân viên', 'nhan vien', 'hỗ trợ', 'ho tro', 'tư vấn', 'tu van'],
    response:
      'Thông tin liên hệ MayBay:\n\n📞 Hotline: 1900 1234\n• Thứ 2 – Chủ nhật: 8:00 – 22:00\n• Hỗ trợ đặt vé, hoàn/đổi vé, khiếu nại\n\n📧 Email: support@maybay.vn\n• Phản hồi trong vòng 24 giờ làm việc\n\n🏢 Văn phòng giao dịch:\n• 123 Nguyễn Huệ, Quận 1, TP.HCM\n• Thứ 2 – Thứ 7: 8:00 – 17:30',
    suggestions: ['Đặt vé máy bay', 'Hoàn / Đổi vé', 'Quay lại menu chính'],
  },
  {
    keywords: ['xin chào', 'hello', 'hi', 'chào', 'hey', 'chao'],
    response: 'Xin chào Quý khách! Tôi là trợ lý của MayBay. Quý khách cần hỗ trợ về vấn đề gì?',
    suggestions: MAIN_MENU,
  },
];

const FALLBACK_RESPONSE = {
  response:
    'Xin lỗi, câu hỏi này nằm ngoài phạm vi hỗ trợ tự động của tôi.\n\nĐể được tư vấn trực tiếp, Quý khách vui lòng liên hệ:\n\n📞 Hotline: 1900 1234\n(Thứ 2 – CN, 8:00 – 22:00)\n\n📧 Email: support@maybay.vn',
  suggestions: ['Quay lại menu chính', 'Liên hệ hỗ trợ'],
};

function getBotReply(text) {
  if (!text || text.trim() === '' || text === 'Quay lại menu chính') {
    return { response: 'Quý khách cần hỗ trợ về vấn đề gì? Vui lòng chọn một trong các chủ đề bên dưới:', suggestions: MAIN_MENU };
  }
  const lower = text.toLowerCase().normalize('NFC');
  for (const rule of TOPIC_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return { response: rule.response, suggestions: rule.suggestions };
    }
  }
  return FALLBACK_RESPONSE;
}

// ---------------------------------------------------------------------------
// Typing indicator — three dots that blink via opacity animation
// ---------------------------------------------------------------------------
function TypingIndicator() {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const makePulse = (anim, delay) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, { toValue: 1, duration: 350, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0.3, duration: 350, useNativeDriver: true }),
          Animated.delay(650 - delay),
        ]),
      );

    const a1 = makePulse(dot1, 0);
    const a2 = makePulse(dot2, 200);
    const a3 = makePulse(dot3, 400);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.typingRow}>
      <View style={styles.botAvatarSmall}>
        <Text style={styles.botAvatarText}>✈</Text>
      </View>
      <View style={styles.typingBubble}>
        <Text style={styles.typingLabel}>Đang soạn tin...</Text>
        <View style={styles.dotsRow}>
          {[dot1, dot2, dot3].map((d, i) => (
            <Animated.View key={i} style={[styles.dot, { opacity: d }]} />
          ))}
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Format timestamp → HH:mm
// ---------------------------------------------------------------------------
function formatTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

// ---------------------------------------------------------------------------
// Single message bubble
// ---------------------------------------------------------------------------
function MessageBubble({ message, onSuggestionPress }) {
  const isUser = message.role === 'user';
  return (
    <View style={[styles.messageRow, isUser ? styles.messageRowRight : styles.messageRowLeft]}>
      {!isUser && (
        <View style={styles.botAvatar}>
          <Text style={styles.botAvatarText}>✈</Text>
        </View>
      )}
      <View style={styles.bubbleColumn}>
        <View style={[styles.bubble, isUser ? styles.userBubble : styles.botBubble]}>
          <Text style={[styles.bubbleText, isUser ? styles.userBubbleText : styles.botBubbleText]}>
            {message.text}
          </Text>
        </View>
        <Text style={[styles.timestamp, isUser ? styles.timestampRight : styles.timestampLeft]}>
          {formatTime(message.createdAt)}
        </Text>
        {!isUser && message.suggestions && message.suggestions.length > 0 && (
          <View style={styles.suggestionsRow}>
            {message.suggestions.map((s, idx) => (
              <Pressable
                key={idx}
                style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                onPress={() => onSuggestionPress(s)}
              >
                <Text style={styles.chipText}>{s}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
      {isUser && <View style={styles.avatarPlaceholder} />}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main ChatWidget component
// ---------------------------------------------------------------------------
export default function ChatWidget({ visible, onClose }) {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const scrollRef = useRef(null);
  const replyTimerRef = useRef(null);

  // ---- helpers ----
  const addMessage = (msg) => {
    setMessages((prev) => [...prev, { id: Date.now() + Math.random(), createdAt: new Date(), ...msg }]);
  };

  const scrollToBottom = () => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  // ---- send message ----
  const sendMessage = (text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setInputText('');
    addMessage({ role: 'user', text: trimmed });

    setIsTyping(true);
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    replyTimerRef.current = setTimeout(() => {
      setIsTyping(false);
      const { response, suggestions } = getBotReply(trimmed);
      addMessage({ role: 'bot', text: response, suggestions });
    }, 700 + Math.random() * 400);
  };

  const handleSuggestion = (text) => sendMessage(text);

  // ---- lifecycle: open / close ----
  useEffect(() => {
    if (!visible) return;

    setMessages([]);
    setInputText('');
    setIsTyping(false);

    const welcomeTimer = setTimeout(() => {
      addMessage({
        role: 'bot',
        text: 'Xin chào Quý khách! Tôi là trợ lý của MayBay. Vui lòng chọn chủ đề bạn cần hỗ trợ:',
        suggestions: MAIN_MENU,
      });
    }, 400);

    return () => {
      clearTimeout(welcomeTimer);
      if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // ---- auto-scroll ----
  useEffect(() => {
    if (messages.length > 0) scrollToBottom();
  }, [messages, isTyping]);

  // ---- handle close ----
  const handleClose = () => {
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    setMessages([]);
    setIsTyping(false);
    onClose?.();
  };

  // ---- render ----
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={handleClose}
      transparent={false}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {/* ---- Header ---- */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.headerAvatarCircle}>
              <Text style={styles.headerAvatarText}>✈</Text>
            </View>
            <View style={styles.headerInfo}>
              <Text style={styles.headerTitle}>Hỗ trợ trực tuyến</Text>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, { backgroundColor: '#22c55e' }]} />
                <Text style={styles.statusText}>Trực tuyến 24/7</Text>
              </View>
            </View>
          </View>
          <Pressable
            onPress={handleClose}
            style={({ pressed }) => [styles.closeButton, pressed && styles.closeButtonPressed]}
            hitSlop={12}
          >
            <Text style={styles.closeButtonText}>✕</Text>
          </Pressable>
        </View>

        {/* ---- Messages ---- */}
        <ScrollView
          ref={scrollRef}
          style={styles.messagesArea}
          contentContainerStyle={styles.messagesContent}
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} onSuggestionPress={handleSuggestion} />
          ))}
          {isTyping && <TypingIndicator />}
        </ScrollView>

        {/* ---- Input bar ---- */}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Nhập tin nhắn..."
            placeholderTextColor="#9ca3af"
            multiline
            maxLength={500}
            returnKeyType="send"
            blurOnSubmit={false}
            onSubmitEditing={() => sendMessage(inputText)}
          />
          <Pressable
            style={({ pressed }) => [
              styles.sendButton,
              !inputText.trim() && styles.sendButtonDisabled,
              pressed && inputText.trim() && styles.sendButtonPressed,
            ]}
            onPress={() => sendMessage(inputText)}
            disabled={!inputText.trim()}
          >
            <Text style={styles.sendButtonText}>➤</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// StyleSheet
// ---------------------------------------------------------------------------
const DARK_BLUE = '#0f3460';
const BRAND_BLUE = '#1d4ed8';
const BOT_BUBBLE_BG = '#ffffff';
const USER_BUBBLE_BG = '#1d4ed8';
const SCREEN_BG = '#f3f4f6';

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },

  // ---- Header ----
  header: {
    backgroundColor: DARK_BLUE,
    paddingTop: Platform.OS === 'ios' ? 56 : 40,
    paddingBottom: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 6,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerAvatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1e4f8f',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  headerAvatarText: {
    fontSize: 20,
    color: '#ffffff',
  },
  headerInfo: {
    flex: 1,
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 5,
  },
  statusText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '500',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonPressed: {
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  closeButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 18,
  },

  // ---- Messages area ----
  messagesArea: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  messagesContent: {
    paddingVertical: 16,
    paddingHorizontal: 12,
  },

  // ---- Message rows ----
  messageRow: {
    flexDirection: 'row',
    marginBottom: 14,
    alignItems: 'flex-end',
  },
  messageRowLeft: {
    justifyContent: 'flex-start',
  },
  messageRowRight: {
    justifyContent: 'flex-end',
  },
  bubbleColumn: {
    maxWidth: '75%',
  },
  avatarPlaceholder: {
    width: 32,
    marginLeft: 6,
  },

  // ---- Bot avatar ----
  botAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: DARK_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
    marginBottom: 18,
    flexShrink: 0,
  },
  botAvatarText: {
    fontSize: 15,
    color: '#ffffff',
  },
  botAvatarSmall: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: DARK_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
    flexShrink: 0,
  },

  // ---- Bubbles ----
  bubble: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  botBubble: {
    backgroundColor: BOT_BUBBLE_BG,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderBottomLeftRadius: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  userBubble: {
    backgroundColor: USER_BUBBLE_BG,
    borderBottomRightRadius: 4,
    shadowColor: BRAND_BLUE,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
  },
  botBubbleText: {
    color: '#374151',
  },
  userBubbleText: {
    color: '#ffffff',
  },

  // ---- Timestamps ----
  timestamp: {
    fontSize: 11,
    color: '#9ca3af',
    marginTop: 4,
  },
  timestampLeft: {
    textAlign: 'left',
    marginLeft: 4,
  },
  timestampRight: {
    textAlign: 'right',
    marginRight: 4,
  },

  // ---- Suggestion chips ----
  suggestionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
    gap: 6,
  },
  chip: {
    borderWidth: 1.5,
    borderColor: BRAND_BLUE,
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 12,
    backgroundColor: '#ffffff',
    marginBottom: 2,
  },
  chipPressed: {
    backgroundColor: '#eff6ff',
  },
  chipText: {
    color: BRAND_BLUE,
    fontSize: 13,
    fontWeight: '500',
  },

  // ---- Typing indicator ----
  typingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 14,
  },
  typingBubble: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    paddingVertical: 10,
    paddingHorizontal: 14,
    maxWidth: 160,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  typingLabel: {
    color: '#6b7280',
    fontSize: 12,
    marginBottom: 5,
    fontStyle: 'italic',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_BLUE,
    marginRight: 5,
  },

  // ---- Input bar ----
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingHorizontal: 12,
    paddingVertical: 10,
    paddingBottom: Platform.OS === 'ios' ? 28 : 10,
  },
  textInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#d1d5db',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    fontSize: 15,
    color: '#111827',
    backgroundColor: '#f9fafb',
    maxHeight: 100,
    marginRight: 10,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: BRAND_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: BRAND_BLUE,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  sendButtonDisabled: {
    backgroundColor: '#93c5fd',
    shadowOpacity: 0,
    elevation: 0,
  },
  sendButtonPressed: {
    backgroundColor: '#1e40af',
  },
  sendButtonText: {
    color: '#ffffff',
    fontSize: 18,
    marginLeft: 2,
  },
});

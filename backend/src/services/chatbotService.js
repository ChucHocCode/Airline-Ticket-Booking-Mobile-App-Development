/**
 * chatbotService.js
 * Vietnamese airline chatbot response generator for MayBay.
 */

'use strict';

/**
 * Match user input against a list of keyword patterns (case-insensitive).
 * @param {string} text
 * @param {string[]} keywords
 * @returns {boolean}
 */
function matches(text, keywords) {
  const lower = text.toLowerCase();
  return keywords.some((kw) => lower.includes(kw.toLowerCase()));
}

/**
 * Generate a bot response based on the user's message.
 * @param {string} text - Raw user input
 * @returns {{ text: string, suggestions: string[], isAgent: boolean }}
 */
function generateBotResponse(text) {
  if (!text || typeof text !== 'string') {
    return buildDefault();
  }

  // 1. Greeting
  if (matches(text, ['xin chào', 'hello', 'hi', 'chào', 'hey'])) {
    return {
      text:
        '✈️ **Xin chào! Chào mừng bạn đến với MayBay!** 🎉\n\n' +
        'Tôi là trợ lý ảo của MayBay, sẵn sàng hỗ trợ bạn 24/7.\n\n' +
        '🛫 **Tôi có thể giúp bạn:**\n' +
        '• Tìm kiếm và đặt vé máy bay\n' +
        '• Tra cứu mã đặt vé / lịch sử đặt chỗ\n' +
        '• Thông tin chính sách hành lý\n' +
        '• Hoàn vé, đổi vé, hủy chuyến\n' +
        '• Thủ tục check-in & boarding\n' +
        '• Chính sách thanh toán\n' +
        '• Kết nối nhân viên hỗ trợ trực tiếp\n\n' +
        '💬 Bạn muốn bắt đầu với điều gì?',
      suggestions: ['Tìm chuyến bay', 'Tra cứu đặt vé', 'Chính sách hành lý', 'Hoàn/Đổi vé'],
      isAgent: false,
    };
  }

  // 11. Connect agent (must come before contact to avoid keyword overlap)
  if (matches(text, ['kết nối nhân viên', 'gặp nhân viên', 'người thật', 'human agent'])) {
    return {
      text:
        '👨‍💼 **Đang kết nối bạn với nhân viên hỗ trợ...**\n\n' +
        '⏳ Vui lòng chờ trong giây lát, hệ thống đang tìm nhân viên sẵn sàng phục vụ bạn.\n\n' +
        '📋 Trong thời gian chờ, bạn có thể:\n' +
        '• Tiếp tục chờ để được kết nối trực tiếp\n' +
        '• Gọi **Hotline 1800-1234** để được hỗ trợ ngay\n' +
        '• Quay lại chat với bot để tìm thông tin nhanh\n\n' +
        '⏰ **Thời gian chờ dự kiến:** 2-5 phút',
      suggestions: ['Tiếp tục chờ', 'Gọi hotline', 'Quay lại chatbot'],
      isAgent: true,
    };
  }

  // 2. Flight search (exclude booking-lookup and delay keywords to avoid overlap)
  if (
    matches(text, ['tìm vé', 'tìm chuyến', 'đặt vé', 'bay từ', 'chuyến bay', 'vé máy bay']) &&
    !matches(text, ['tra cứu', 'mã đặt vé', 'kiểm tra vé', 'lịch sử đặt vé', 'pnr', 'booking']) &&
    !matches(text, ['delay', 'trễ', 'hủy chuyến', 'chuyến bị hủy', 'flight delay', 'bị delay', 'bị trễ'])
  ) {
    return {
      text:
        '🔍 **Tìm kiếm chuyến bay trên MayBay**\n\n' +
        '📱 **Cách tìm vé nhanh nhất:**\n' +
        '1️⃣ Chọn điểm đi và điểm đến\n' +
        '2️⃣ Chọn ngày bay (và ngày về nếu khứ hồi)\n' +
        '3️⃣ Nhập số hành khách (người lớn / trẻ em / em bé)\n' +
        '4️⃣ Nhấn **"Tìm chuyến bay"** để xem kết quả\n\n' +
        '🗺️ **Các tuyến bay hiện có:**\n' +
        '• ✈️ **SGN ↔ HAN** (Hồ Chí Minh – Hà Nội) — nhiều chuyến/ngày\n' +
        '• ✈️ **SGN ↔ DAD** (Hồ Chí Minh – Đà Nẵng) — nhiều chuyến/ngày\n' +
        '• ✈️ **HAN ↔ DAD** (Hà Nội – Đà Nẵng) — nhiều chuyến/ngày\n\n' +
        '💡 **Mẹo:** Đặt vé trước 21 ngày để nhận ưu đãi tốt nhất!',
      suggestions: ['SGN → HAN', 'SGN → DAD', 'HAN → DAD', 'Xem tất cả tuyến'],
      isAgent: false,
    };
  }

  // 3. Booking lookup
  if (matches(text, ['tra cứu', 'mã đặt vé', 'kiểm tra vé', 'booking', 'lịch sử đặt vé', 'pnr'])) {
    return {
      text:
        '📋 **Tra cứu thông tin đặt vé**\n\n' +
        '🔎 **Cách tra cứu nhanh nhất:**\n' +
        '1️⃣ Mở ứng dụng MayBay trên điện thoại\n' +
        '2️⃣ Vào mục **"Đặt vé của tôi"** hoặc **"Tra cứu"**\n' +
        '3️⃣ Nhập **số điện thoại** đã dùng khi đặt vé\n' +
        '4️⃣ Hoặc nhập **mã PNR** (ví dụ: ABC123) + họ tên\n\n' +
        '📧 **Cách khác:** Kiểm tra email xác nhận đặt vé đã được gửi đến hộp thư của bạn.\n\n' +
        '⚠️ **Lưu ý:** Mã PNR gồm 6 ký tự (chữ và số), phân biệt hoa/thường.',
      suggestions: ['Tra cứu ngay', 'Tôi quên mã PNR', 'Đổi/Hoàn vé'],
      isAgent: false,
    };
  }

  // 4. Baggage
  if (matches(text, ['hành lý', 'baggage', 'luggage', 'ký gửi', 'xách tay'])) {
    return {
      text:
        '🧳 **Chính sách hành lý MayBay**\n\n' +
        '🎒 **Hành lý xách tay (miễn phí):**\n' +
        '• Hạng **Economy**: tối đa **7 kg**\n' +
        '• Hạng **Business**: tối đa **14 kg**\n' +
        '• Kích thước: không quá 56 x 36 x 23 cm\n\n' +
        '📦 **Hành lý ký gửi (phí mua thêm):**\n' +
        '• 15 kg → **150.000 đ**\n' +
        '• 20 kg → **200.000 đ**\n' +
        '• 25 kg → **250.000 đ**\n\n' +
        '💡 **Mua hành lý trước** khi ra sân bay sẽ rẻ hơn mua tại quầy!\n\n' +
        '🚫 **Vật phẩm cấm mang lên máy bay:** Chất lỏng > 100ml, vật sắc nhọn, pin lithium rời...',
      suggestions: ['Thêm hành lý', 'Quy định kích thước', 'Hàng hóa đặc biệt'],
      isAgent: false,
    };
  }

  // 5. Check-in
  if (matches(text, ['check in', 'checkin', 'check-in', 'làm thủ tục', 'boarding'])) {
    return {
      text:
        '🛂 **Thủ tục check-in & boarding**\n\n' +
        '💻 **Online Check-in:**\n' +
        '• Mở cổng: **24 giờ** trước giờ bay\n' +
        '• Đóng cổng: **1 giờ** trước giờ bay\n' +
        '• Thực hiện tại: website hoặc ứng dụng MayBay\n\n' +
        '🏢 **Check-in tại sân bay (nội địa):**\n' +
        '• Đến sân bay trước **1,5 – 2 giờ**\n' +
        '• Quầy check-in đóng cửa **45 phút** trước giờ bay\n' +
        '• Cổng lên máy bay đóng **15 phút** trước giờ khởi hành\n\n' +
        '📄 **Giấy tờ cần mang theo:**\n' +
        '• CMND / CCCD hoặc Hộ chiếu còn hiệu lực\n' +
        '• Mã đặt vé (PNR) hoặc vé điện tử\n' +
        '• Trẻ em dưới 14 tuổi: giấy khai sinh (nếu đi một mình)',
      suggestions: ['Online check-in', 'Giấy tờ cần', 'Chọn ghế'],
      isAgent: false,
    };
  }

  // 6. Refund / exchange
  if (matches(text, ['hoàn vé', 'hủy vé', 'refund', 'đổi vé', 'cancel', 'đổi chuyến'])) {
    return {
      text:
        '🔄 **Chính sách hoàn vé & đổi vé MayBay**\n\n' +
        '💰 **Hoàn vé (hủy chuyến):**\n' +
        '• Hủy trước **72 giờ** → hoàn **80%** giá vé\n' +
        '• Hủy trước **24 giờ** → hoàn **50%** giá vé\n' +
        '• Hủy trong vòng **24 giờ** → **0%** (không hoàn tiền)\n\n' +
        '🔃 **Đổi chuyến bay:**\n' +
        '• Phí đổi vé: **150.000 – 300.000 đ** tùy loại vé\n' +
        '• Nếu giá vé mới cao hơn → bù thêm phần chênh lệch\n' +
        '• Đổi tối đa **2 lần** cho cùng một vé\n\n' +
        '⚠️ **Lưu ý:** Một số loại vé khuyến mãi **không áp dụng** hoàn/đổi.\n' +
        'Vui lòng kiểm tra điều kiện vé trước khi đặt!',
      suggestions: ['Hoàn vé', 'Đổi vé', 'Xem điều kiện vé'],
      isAgent: false,
    };
  }

  // 13. Visa / passport (checked before payment to avoid 'visa' card keyword clash)
  if (matches(text, ['hộ chiếu', 'passport', 'xuất nhập cảnh', 'entry', 'visa']) &&
      !matches(text, ['thanh toán', 'thẻ visa', 'thẻ tín dụng', 'mastercard', 'momo', 'zalopay', 'vnpay', 'atm'])) {
    return {
      text:
        '🛂 **Thông tin visa & xuất nhập cảnh**\n\n' +
        '⚠️ **Lưu ý quan trọng:** MayBay **không cấp visa** và không chịu trách nhiệm\n' +
        'về các vấn đề xuất nhập cảnh.\n\n' +
        '📋 **Nguồn thông tin chính thức:**\n' +
        '• Cục Quản lý Xuất nhập cảnh VN: **xuatnhapcanh.gov.vn**\n' +
        '• Cổng thông tin e-Visa: **evisa.xuatnhapcanh.gov.vn**\n' +
        '• Đại sứ quán nước đến: kiểm tra yêu cầu visa cụ thể\n\n' +
        '🇻🇳 **Bay nội địa (trong Việt Nam):**\n' +
        '• Công dân VN: CMND / CCCD hoặc Hộ chiếu\n' +
        '• Người nước ngoài: Hộ chiếu còn hiệu lực\n\n' +
        '✈️ **Bay quốc tế:**\n' +
        '• Hộ chiếu còn hiệu lực **ít nhất 6 tháng** từ ngày nhập cảnh\n' +
        '• Visa hoặc miễn thị thực theo quy định từng nước',
      suggestions: ['Yêu cầu visa', 'Đặt vé quốc tế'],
      isAgent: false,
    };
  }

  // 7. Payment
  if (
    matches(text, [
      'thanh toán',
      'payment',
      'thẻ',
      'mastercard',
      'momo',
      'zalopay',
      'vnpay',
      'atm',
    ])
  ) {
    return {
      text:
        '💳 **Phương thức thanh toán MayBay**\n\n' +
        '✅ **Thẻ quốc tế:**\n' +
        '• Visa, Mastercard, JCB\n\n' +
        '✅ **Thẻ nội địa:**\n' +
        '• ATM nội địa (Napas)\n' +
        '• VNPay\n\n' +
        '✅ **Ví điện tử:**\n' +
        '• MoMo\n' +
        '• ZaloPay\n\n' +
        '🔒 **Bảo mật:**\n' +
        '• Mã hóa **SSL 256-bit** – chuẩn ngân hàng quốc tế\n' +
        '• Không lưu trữ thông tin thẻ\n\n' +
        '⏱️ **Lưu ý:** Bạn có **15 phút** để hoàn tất thanh toán sau khi chọn vé.\n' +
        'Sau 15 phút, ghế sẽ được giải phóng và bạn cần đặt lại.',
      suggestions: ['Thanh toán thất bại', 'Hoàn tiền', 'Xuất hóa đơn'],
      isAgent: false,
    };
  }

  // 8. Seat selection
  if (matches(text, ['chọn ghế', 'ghế', 'seat', 'thương gia', 'business', 'upgrade'])) {
    return {
      text:
        '💺 **Chọn ghế & nâng hạng**\n\n' +
        '🟢 **Hạng Economy:**\n' +
        '• Ghế tiêu chuẩn: **miễn phí** (random khi check-in)\n' +
        '• Ghế thoáng chân (exit row): thêm **+100.000 đ**\n' +
        '• Ghế đầu khoang (extra legroom): thêm **+150.000 đ**\n\n' +
        '⭐ **Nâng hạng Business Class:**\n' +
        '• Ghế rộng rãi, ngả được 180°\n' +
        '• Bữa ăn cao cấp & ưu tiên lên máy bay\n' +
        '• Phí nâng hạng: từ **500.000 đ** (tùy chuyến)\n\n' +
        '♿ **Hành khách đặc biệt:**\n' +
        '• Người cao tuổi, người khuyết tật, phụ nữ mang thai: liên hệ hotline để sắp xếp ghế phù hợp\n\n' +
        '💡 Chọn ghế sớm để có nhiều lựa chọn hơn!',
      suggestions: ['Chọn ghế', 'Nâng hạng', 'Ghế cho người cao'],
      isAgent: false,
    };
  }

  // 9. Flight delay / cancellation
  if (matches(text, ['delay', 'trễ', 'hủy chuyến', 'chuyến bị hủy', 'flight delay'])) {
    return {
      text:
        '⏰ **Chính sách chậm chuyến & hủy chuyến**\n\n' +
        '🕐 **Chuyến bay bị trễ:**\n' +
        '• Trễ **< 2 giờ**: không có bồi thường\n' +
        '• Trễ **2 – 4 giờ**: voucher ăn uống tại sân bay\n' +
        '• Trễ **> 4 giờ**: bồi thường theo quy định hàng không\n\n' +
        '❌ **Chuyến bay bị hủy:**\n' +
        '• Đặt lại chuyến bay khác **miễn phí**\n' +
        '• Hoặc hoàn **100% giá vé** trong 7 ngày làm việc\n' +
        '• MayBay sẽ thông báo qua SMS và email ngay khi có thay đổi\n\n' +
        '📱 **Theo dõi chuyến bay real-time** tại mục "Tra cứu chuyến bay" trong ứng dụng.',
      suggestions: ['Kiểm tra chuyến bay', 'Yêu cầu bồi thường', 'Gọi hotline'],
      isAgent: false,
    };
  }

  // 10. Contact / support
  if (matches(text, ['nhân viên', 'hỗ trợ', 'liên hệ', 'hotline', 'điện thoại', 'tư vấn'])) {
    return {
      text:
        '📞 **Liên hệ & hỗ trợ MayBay**\n\n' +
        '☎️ **Hotline:** **1800-1234** (miễn phí)\n' +
        '📧 **Email:** support@maybay.vn\n' +
        '⏰ **Giờ làm việc:** 7:00 – 22:00 (tất cả các ngày)\n\n' +
        '💬 **Chat trực tuyến:**\n' +
        '• Chatbot tự động: 24/7\n' +
        '• Nhân viên trực: 7:00 – 22:00\n\n' +
        '🏢 **Phòng vé:**\n' +
        '• Hà Nội: 123 Phố Huế, Hai Bà Trưng\n' +
        '• TP.HCM: 456 Nguyễn Thị Minh Khai, Q.3\n' +
        '• Đà Nẵng: 789 Lê Duẩn, Hải Châu\n\n' +
        '📱 **Mạng xã hội:** Facebook | Zalo OA: @MayBay',
      suggestions: ['Kết nối nhân viên', 'Gửi email', 'Xem trang liên hệ'],
      isAgent: false,
    };
  }

  // 12. Price inquiry
  if (matches(text, ['giá vé', 'giá tiền', 'bao nhiêu tiền', 'price', 'cost', 'mức giá'])) {
    return {
      text:
        '💰 **Giá vé máy bay MayBay**\n\n' +
        '✈️ **Tham khảo giá vé một chiều (Economy):**\n' +
        '• **SGN ↔ HAN**: từ **799.000 đ** – 2.500.000 đ\n' +
        '• **SGN ↔ DAD**: từ **499.000 đ** – 1.800.000 đ\n' +
        '• **HAN ↔ DAD**: từ **499.000 đ** – 1.500.000 đ\n\n' +
        '⭐ **Nâng hạng Business:** cộng thêm từ **1.200.000 đ**\n\n' +
        '📊 **Lưu ý quan trọng:**\n' +
        '• Giá vé **thay đổi liên tục** theo cung cầu thị trường\n' +
        '• Giá hiển thị **đã bao gồm** thuế & phí\n' +
        '• Đặt càng sớm, giá càng rẻ!\n\n' +
        '🔥 **Săn vé rẻ:** Theo dõi mục "Khuyến mãi" trên app để không bỏ lỡ deal hot!',
      suggestions: ['So sánh giá', 'Đặt vé ngay', 'Tìm vé rẻ'],
      isAgent: false,
    };
  }

  // 14. Thanks / farewell
  if (matches(text, ['cảm ơn', 'thanks', 'thank you', 'tuyệt', 'ổn rồi', 'hiểu rồi'])) {
    return {
      text:
        '✈️ **Cảm ơn bạn đã sử dụng dịch vụ MayBay!** 🙏\n\n' +
        'Rất vui được hỗ trợ bạn. Chúc bạn có những chuyến bay thật vui vẻ và an toàn! 🌟\n\n' +
        '🛫 **Hẹn gặp lại bạn trên chuyến bay tiếp theo!**\n\n' +
        '_Nếu cần thêm hỗ trợ, đừng ngần ngại nhắn tin cho chúng tôi bất cứ lúc nào nhé!_ 😊',
      suggestions: ['Tìm chuyến bay mới', 'Trang chủ', 'Liên hệ hỗ trợ'],
      isAgent: false,
    };
  }

  // DEFAULT fallback
  return buildDefault();
}

/**
 * Build the default fallback response.
 * @returns {{ text: string, suggestions: string[], isAgent: boolean }}
 */
function buildDefault() {
  return {
    text:
      '🤔 **Xin lỗi, tôi chưa hiểu câu hỏi của bạn.**\n\n' +
      'Bạn có thể thử hỏi lại theo cách khác, hoặc chọn một trong các chủ đề phổ biến dưới đây:',
    suggestions: ['Đặt vé', 'Hành lý', 'Hoàn vé', 'Liên hệ nhân viên'],
    isAgent: false,
  };
}

module.exports = { generateBotResponse };

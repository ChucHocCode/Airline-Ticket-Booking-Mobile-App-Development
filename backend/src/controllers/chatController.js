/**
 * chatController.js
 * Express controller for chat-related HTTP endpoints.
 */

'use strict';

const SYSTEM_PROMPT = `Bạn là trợ lý ảo chuyên nghiệp của hãng hàng không MayBay. Nhiệm vụ của bạn là hỗ trợ khách hàng về: đặt vé máy bay, tra cứu chuyến bay, thông tin hành lý, hoàn/đổi vé, thanh toán, check-in và các dịch vụ liên quan.

Nguyên tắc:
- Luôn trả lời bằng tiếng Việt
- Lịch sự, chuyên nghiệp, thân thiện như nhân viên hàng không thực thụ
- Xưng "chúng tôi"/"MayBay" với khách, gọi khách là "Quý khách"
- Trả lời ngắn gọn, đúng trọng tâm, không dài dòng

Thông tin MayBay:
- Hotline: 1900 1234 (8:00–22:00 hàng ngày)
- Email: support@maybay.vn
- Hành lý xách tay: tối đa 7kg, kích thước 56×36×23cm
- Hành lý ký gửi: Phổ thông 20kg, Linh hoạt 30kg; phí hành lý thêm 200.000đ/kg
- Hoàn vé: hủy trước 24h hoàn 80%, trước 2h hoàn 50%, sau khởi hành không hoàn; thời gian xử lý 7–14 ngày
- Thanh toán: Visa/Mastercard/JCB, MoMo, ZaloPay, VNPay, chuyển khoản ngân hàng
- Check-in online: mở từ 24h đến 1h trước khởi hành; tại sân bay đóng cửa 45 phút trước giờ bay

QUAN TRỌNG: Luôn trả về đúng định dạng JSON sau, không thêm bất kỳ text hay markdown nào khác ngoài JSON:
{"reply":"<câu trả lời cho khách>","suggestions":["<gợi ý ngắn 1>","<gợi ý ngắn 2>","<gợi ý ngắn 3>"]}`;

/**
 * GET /api/chat/history
 * Returns an empty array — chat history is session-based (no persistent DB).
 *
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 */
async function getHistory(req, res) {
  // For demo purposes, chat is stateless; history lives only in the client.
  res.status(200).json({
    success: true,
    data: [],
    message: 'Lịch sử chat được lưu phía client (session-based).',
  });
}

/**
 * POST /api/chat/contact-email
 * Accepts a contact form submission. Validates required fields and logs the
 * message to the console (no real SMTP is required for demo).
 *
 * Expected body: { name, email, subject, message }
 *
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 */
async function sendContactEmail(req, res) {
  const { name, email, subject, message } = req.body || {};

  // ------------------------------------------------------------------ //
  // Validation – all four fields are required
  // ------------------------------------------------------------------ //
  const missing = [];
  if (!name    || String(name).trim()    === '') missing.push('name');
  if (!email   || String(email).trim()   === '') missing.push('email');
  if (!subject || String(subject).trim() === '') missing.push('subject');
  if (!message || String(message).trim() === '') missing.push('message');

  if (missing.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Vui lòng điền đầy đủ thông tin. Trường còn thiếu: ${missing.join(', ')}.`,
      missingFields: missing,
    });
  }

  // Basic email format check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(String(email).trim())) {
    return res.status(400).json({
      success: false,
      message: 'Địa chỉ email không hợp lệ.',
      missingFields: ['email'],
    });
  }

  // ------------------------------------------------------------------ //
  // Log the contact request (replace with real SMTP/email service later)
  // ------------------------------------------------------------------ //
  console.log('========================================');
  console.log('[ContactEmail] New contact form submission');
  console.log(`  Name   : ${String(name).trim()}`);
  console.log(`  Email  : ${String(email).trim()}`);
  console.log(`  Subject: ${String(subject).trim()}`);
  console.log(`  Message: ${String(message).trim()}`);
  console.log(`  Time   : ${new Date().toISOString()}`);
  console.log('========================================');

  return res.status(200).json({
    success: true,
    message:
      'Tin nhắn của bạn đã được ghi nhận. Đội ngũ hỗ trợ MayBay sẽ phản hồi trong vòng 24 giờ làm việc.',
  });
}

/**
 * POST /api/chat/ai
 * Calls Anthropic Claude API and returns an AI reply with optional suggestions.
 * Body: { message: string, messages: [{role: 'user'|'bot', text: string}] }
 */
async function sendAIMessage(req, res) {
  const { message, messages = [] } = req.body || {};

  if (!message || String(message).trim() === '') {
    return res.status(400).json({ success: false, message: 'Tin nhắn không được để trống.' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ success: false, message: 'AI service không khả dụng.' });
  }

  // Build properly-alternated message history for Anthropic API
  const history = [];
  let lastRole = null;
  for (const m of messages.slice(-12)) {
    const role = m.role === 'bot' ? 'assistant' : 'user';
    if (role !== lastRole) {
      history.push({ role, content: String(m.text || '') });
      lastRole = role;
    }
  }
  // Ensure starts with user
  while (history.length > 0 && history[0].role !== 'user') history.shift();
  // Append current message
  history.push({ role: 'user', content: String(message).trim() });

  let apiRes;
  try {
    apiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 512,
        system: SYSTEM_PROMPT,
        messages: history,
      }),
    });
  } catch (err) {
    console.error('[AI] Network error calling Anthropic:', err.message);
    return res.status(502).json({ success: false, message: 'Không thể kết nối AI service.' });
  }

  if (!apiRes.ok) {
    const errText = await apiRes.text().catch(() => '');
    console.error('[AI] Anthropic API error', apiRes.status, errText);
    return res.status(502).json({ success: false, message: 'Lỗi từ AI service.' });
  }

  const data = await apiRes.json();
  const rawContent = data.content?.[0]?.text || '';

  let reply = rawContent;
  let suggestions = [];
  try {
    // Strip possible markdown code fences
    const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    reply = parsed.reply || rawContent;
    suggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 3) : [];
  } catch {
    // Model didn't return JSON — use raw text as reply
  }

  return res.status(200).json({ success: true, reply, suggestions });
}

module.exports = { getHistory, sendContactEmail, sendAIMessage };

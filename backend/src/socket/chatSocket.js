/**
 * chatSocket.js
 * Socket.io event handler for the MayBay real-time chatbot.
 */

'use strict';

const { generateBotResponse } = require('../services/chatbotService');

/**
 * Register all Socket.io event handlers on the given server instance.
 * @param {import('socket.io').Server} io
 */
function setupChatSocket(io) {
  io.on('connection', (socket) => {
    console.log(`[Chat] Client connected: ${socket.id}`);

    // ------------------------------------------------------------------ //
    // Welcome message on connection
    // ------------------------------------------------------------------ //
    const welcome = {
      text:
        '✈️ **Xin chào! Chào mừng bạn đến với MayBay!** 🎉\n\n' +
        'Tôi là trợ lý ảo, sẵn sàng hỗ trợ bạn 24/7.\n' +
        'Hãy cho tôi biết bạn cần hỗ trợ gì nhé!',
      suggestions: ['Tìm chuyến bay', 'Tra cứu đặt vé', 'Chính sách hành lý', 'Hoàn/Đổi vé'],
      isAgent: false,
      timestamp: new Date().toISOString(),
    };

    socket.emit('bot_message', welcome);

    // ------------------------------------------------------------------ //
    // Handle incoming user messages
    // ------------------------------------------------------------------ //
    socket.on('user_message', (data) => {
      const userText =
        typeof data === 'string' ? data : (data && data.text) ? data.text : '';

      console.log(`[Chat] Message from ${socket.id}: "${userText}"`);

      // Signal that the bot is composing a response
      socket.emit('bot_typing', { typing: true });

      setTimeout(() => {
        try {
          const response = generateBotResponse(userText);

          // Stop typing indicator
          socket.emit('bot_typing', { typing: false });

          // Send the bot's reply
          socket.emit('bot_message', {
            text: response.text,
            suggestions: response.suggestions,
            isAgent: response.isAgent,
            timestamp: new Date().toISOString(),
          });
        } catch (err) {
          console.error(`[Chat] Error generating response for ${socket.id}:`, err);

          socket.emit('bot_typing', { typing: false });
          socket.emit('bot_message', {
            text: '⚠️ Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau hoặc liên hệ hotline **1800-1234**.',
            suggestions: ['Thử lại', 'Gọi hotline'],
            isAgent: false,
            timestamp: new Date().toISOString(),
          });
        }
      }, 600);
    });

    // ------------------------------------------------------------------ //
    // Handle agent connection requests
    // ------------------------------------------------------------------ //
    socket.on('request_agent', (data) => {
      console.log(`[Chat] Agent requested by ${socket.id}`, data || '');

      socket.emit('agent_connecting', {
        status: 'connecting',
        message:
          '👨‍💼 Hệ thống đang tìm nhân viên hỗ trợ cho bạn...\n' +
          'Vui lòng chờ trong giây lát.',
        estimatedWait: '2-5 phút',
        timestamp: new Date().toISOString(),
      });
    });

    // ------------------------------------------------------------------ //
    // Handle disconnection
    // ------------------------------------------------------------------ //
    socket.on('disconnect', (reason) => {
      console.log(`[Chat] Client disconnected: ${socket.id} (reason: ${reason})`);
    });
  });
}

module.exports = setupChatSocket;

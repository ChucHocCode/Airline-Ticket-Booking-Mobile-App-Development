/**
 * chatRoutes.js
 * Express router for chat-related HTTP endpoints.
 * Mounted at /api/chat in routes/index.js
 */

'use strict';

const { Router } = require('express');
const { getHistory, sendContactEmail, sendAIMessage } = require('../controllers/chatController');

const router = Router();

/**
 * GET /api/chat/history
 * Returns the (session-based) chat history — always empty from the server.
 */
router.get('/history', getHistory);

/**
 * POST /api/chat/contact-email
 * Accepts a contact form submission.
 * Body: { name, email, subject, message }
 */
router.post('/contact-email', sendContactEmail);

/**
 * POST /api/chat/ai
 * Sends a message to Claude AI and returns a reply.
 * Body: { message: string, messages: [{role, text}] }
 */
router.post('/ai', sendAIMessage);

module.exports = router;

const express = require('express');
const { compareFaces } = require('../services/faceCompareService');

const router = express.Router();

// POST /api/face/verify
// Body: { stored: "<base64>", captured: "<base64>" }
// Response: { match: bool, score: float }
router.post('/verify', async (req, res) => {
  try {
    const { stored, captured } = req.body;
    if (!stored || !captured) {
      return res.status(400).json({ error: 'Thiếu ảnh stored hoặc captured', match: false });
    }
    const result = await compareFaces(stored, captured);
    res.json(result);
  } catch (err) {
    console.error('[face/verify]', err.message);
    res.status(500).json({ error: 'Lỗi so sánh khuôn mặt', match: false, score: 0 });
  }
});

module.exports = router;

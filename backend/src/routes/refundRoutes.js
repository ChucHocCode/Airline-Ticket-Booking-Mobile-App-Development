const express = require('express');
const router = express.Router();
const refundController = require('../controllers/refundController');

router.get('/', refundController.getAllRefunds);

module.exports = router;

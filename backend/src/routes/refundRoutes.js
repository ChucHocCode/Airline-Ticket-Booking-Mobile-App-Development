const express = require('express');
const router = express.Router();
const refundController = require('../controllers/refundController');

router.get('/',  refundController.getAllRefunds);
router.post('/', refundController.createRefund);

module.exports = router;

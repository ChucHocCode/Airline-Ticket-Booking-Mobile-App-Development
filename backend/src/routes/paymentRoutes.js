const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');

router.get('/',        paymentController.getAllPayments);
router.post('/record', paymentController.createPaymentRecord);
router.post('/create', paymentController.createPayment);

module.exports = router;

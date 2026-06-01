const express = require('express');
const flightRoutes = require('./flightRoutes');
const bookingRoutes = require('./bookingRoutes');

const paymentRoutes = require('./paymentRoutes');
const refundRoutes = require('./refundRoutes');
const exchangeRoutes = require('./exchangeRoutes');
const chatRoutes = require('./chatRoutes');
const faceRoutes = require('./faceRoutes');

const router = express.Router();

router.use('/flights', flightRoutes);
router.use('/bookings', bookingRoutes);
router.use('/payments', paymentRoutes);
router.use('/refunds', refundRoutes);
router.use('/exchanges', exchangeRoutes);
router.use('/chat', chatRoutes);
router.use('/face', faceRoutes);

module.exports = router;

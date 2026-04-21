const express = require('express');
const flightRoutes = require('./flightRoutes');
const bookingRoutes = require('./bookingRoutes');

const paymentRoutes = require('./paymentRoutes');
const refundRoutes = require('./refundRoutes');
const exchangeRoutes = require('./exchangeRoutes');

const router = express.Router();

router.use('/flights', flightRoutes);
router.use('/bookings', bookingRoutes);
router.use('/payments', paymentRoutes);
router.use('/refunds', refundRoutes);
router.use('/exchanges', exchangeRoutes);

module.exports = router;

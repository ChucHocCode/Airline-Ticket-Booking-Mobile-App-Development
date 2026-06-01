const express = require('express');
const {
  listBookings,
  createBooking,
  updateBookingStatus,
  cancelBooking,
  lookupBookingsByPhone,
} = require('../controllers/bookingController');

const router = express.Router();

router.get('/',                    listBookings);
router.post('/',                   createBooking);
router.patch('/:code/status',      updateBookingStatus);
router.patch('/:code/cancel',      cancelBooking);
router.get('/lookup/:phone',       lookupBookingsByPhone);

module.exports = router;

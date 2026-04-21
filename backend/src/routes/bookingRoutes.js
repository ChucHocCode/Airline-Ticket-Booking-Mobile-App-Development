const express = require("express");

const {
  createBooking,
  lookupBookingsByPhone,
} = require("../controllers/bookingController");

const router = express.Router();

router.post("/", createBooking);
router.get("/lookup/:phone", lookupBookingsByPhone);

module.exports = router;

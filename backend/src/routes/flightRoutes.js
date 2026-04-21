const express = require("express");

const { listFlights } = require("../controllers/flightController");

const router = express.Router();

router.get("/", listFlights);

module.exports = router;

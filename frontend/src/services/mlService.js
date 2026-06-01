/**
 * mlService.js
 * Client-side ML features for the flight booking app.
 *
 * Feature 5 – Smart Flight Suggestions (content-based filtering)
 * Feature 6 – Price Prediction (rule-based + statistical simulation)
 *
 * No Python / external model server required.
 */

// ─────────────────────────────────────────────
// FEATURE 5 – SMART FLIGHT SUGGESTIONS
// ─────────────────────────────────────────────

/**
 * Analyse a user's booking history to extract preferences.
 *
 * @param {Array<{fromCode: string, toCode: string, airline: string, price: number, date: string, classType: string}>} bookingHistory
 * @returns {{ favoriteRoute: string, favoriteAirline: string, avgPrice: number, preferredClass: string, totalBookings: number }}
 */
export function analyzeUserPreferences(bookingHistory) {
  const total = bookingHistory.length;

  if (total === 0) {
    return {
      favoriteRoute: '',
      favoriteAirline: '',
      avgPrice: 0,
      preferredClass: 'economy',
      totalBookings: 0,
    };
  }

  // ── Frequency maps ────────────────────────────────────────────────────────
  const routeCount = {};
  const airlineCount = {};
  const classCount = {};
  let priceSum = 0;

  bookingHistory.forEach((b) => {
    const route = `${b.fromCode}-${b.toCode}`;
    routeCount[route] = (routeCount[route] || 0) + 1;
    airlineCount[b.airline] = (airlineCount[b.airline] || 0) + 1;
    const cls = (b.classType || 'economy').toLowerCase();
    classCount[cls] = (classCount[cls] || 0) + 1;
    priceSum += b.price || 0;
  });

  const favoriteRoute = Object.keys(routeCount).reduce((a, b) =>
    routeCount[a] >= routeCount[b] ? a : b,
  );
  const favoriteAirline = Object.keys(airlineCount).reduce((a, b) =>
    airlineCount[a] >= airlineCount[b] ? a : b,
  );
  const preferredClass = Object.keys(classCount).reduce((a, b) =>
    classCount[a] >= classCount[b] ? a : b,
  );
  const avgPrice = priceSum / total;

  return {
    favoriteRoute,
    favoriteAirline,
    avgPrice,
    preferredClass,
    totalBookings: total,
  };
}

/**
 * Score and rank flights based on the user's booking history.
 *
 * Scoring (content-based filtering):
 *   +40  route matches most-frequent user route
 *   +30  airline matches most-used airline
 *   +20  classType matches preferred class
 *   +10  price is within avgPrice ± 20 %
 *   bonus recency weight applied to route / airline / class detection
 *
 * @param {Array<{fromCode: string, toCode: string, airline: string, price: number, date: string, classType: string}>} bookingHistory
 * @param {Array<object>} allFlights  – full flight objects from the data layer
 * @param {{ from: string, to: string, date: string }} currentSearch
 * @returns {Array<object>}  top-5 flights sorted by score descending (score attached as _mlScore)
 */
export function getSmartSuggestions(bookingHistory, allFlights, currentSearch) {
  if (!allFlights || allFlights.length === 0) return [];

  const prefs = analyzeUserPreferences(bookingHistory);

  // ── Recency-weighted preference extraction ────────────────────────────────
  // Sort history newest-first (fallback: original order has index weight)
  const sorted = [...bookingHistory].sort((a, b) => {
    const da = a.date ? new Date(a.date).getTime() : 0;
    const db = b.date ? new Date(b.date).getTime() : 0;
    return db - da;
  });

  // Build weighted tallies: item at index i gets weight 1/(i+1)
  const wRoute = {};
  const wAirline = {};
  const wClass = {};

  sorted.forEach((b, i) => {
    const w = 1 / (i + 1);
    const route = `${b.fromCode}-${b.toCode}`;
    wRoute[route] = (wRoute[route] || 0) + w;
    wAirline[b.airline] = (wAirline[b.airline] || 0) + w;
    const cls = (b.classType || 'economy').toLowerCase();
    wClass[cls] = (wClass[cls] || 0) + w;
  });

  const topRoute = Object.keys(wRoute).length
    ? Object.keys(wRoute).reduce((a, b) => (wRoute[a] >= wRoute[b] ? a : b))
    : prefs.favoriteRoute;

  const topAirline = Object.keys(wAirline).length
    ? Object.keys(wAirline).reduce((a, b) => (wAirline[a] >= wAirline[b] ? a : b))
    : prefs.favoriteAirline;

  const topClass = Object.keys(wClass).length
    ? Object.keys(wClass).reduce((a, b) => (wClass[a] >= wClass[b] ? a : b))
    : prefs.preferredClass;

  const avgPrice = prefs.avgPrice;
  const priceLow = avgPrice * 0.8;
  const priceHigh = avgPrice * 1.2;

  // ── Score every flight ────────────────────────────────────────────────────
  const scored = allFlights.map((flight) => {
    let score = 0;

    // Normalise codes: accept fromCode / from / fromCity for flexibility
    const fCode = (flight.fromCode || flight.from || '').toUpperCase();
    const tCode = (flight.toCode || flight.to || '').toUpperCase();
    const flightRoute = `${fCode}-${tCode}`;

    if (topRoute && flightRoute === topRoute.toUpperCase()) score += 40;

    const flightAirline = (flight.airline || '').toLowerCase();
    if (topAirline && flightAirline === topAirline.toLowerCase()) score += 30;

    const flightClass = (flight.classType || 'economy').toLowerCase();
    if (topClass && flightClass === topClass) score += 20;

    const flightPrice = flight.price || 0;
    if (avgPrice > 0 && flightPrice >= priceLow && flightPrice <= priceHigh) score += 10;

    return { ...flight, _mlScore: score };
  });

  // Sort descending by score, take top 5
  return scored
    .sort((a, b) => b._mlScore - a._mlScore)
    .slice(0, 5);
}

// ─────────────────────────────────────────────
// FEATURE 6 – PRICE PREDICTION
// ─────────────────────────────────────────────

// ── Base prices by route (VND) ────────────────────────────────────────────
const BASE_PRICES = {
  'SGN-HAN': 1200000,
  'HAN-SGN': 1200000,
  'SGN-DAD': 900000,
  'DAD-SGN': 900000,
  'HAN-DAD': 800000,
  'DAD-HAN': 800000,
};
const DEFAULT_BASE_PRICE = 1000000;

// ── Days-before-departure modifier ───────────────────────────────────────
function getDaysModifier(days) {
  if (days > 60) return 0.75;
  if (days > 30) return 0.85;
  if (days > 14) return 1.0;
  if (days > 7)  return 1.15;
  if (days > 3)  return 1.35;
  return 1.55;
}

// ── Day-of-week modifier (0 = Sunday) ────────────────────────────────────
function getDayOfWeekModifier(date) {
  const dow = date.getDay(); // 0 Sun … 6 Sat
  if (dow === 1 || dow === 2) return 0.92; // Mon / Tue
  if (dow === 3 || dow === 4) return 0.95; // Wed / Thu
  if (dow === 5) return 1.1;               // Fri
  return 1.18;                             // Sat / Sun
}

// ── Season modifier (1-indexed month) ────────────────────────────────────
function getSeasonModifier(month) {
  if (month === 1 || month === 2) return 1.4;  // Jan / Feb (Tet)
  if (month === 4 || month === 5) return 1.1;  // Apr / May
  if (month >= 6 && month <= 8)  return 1.2;  // Jun–Aug (summer)
  if (month === 9 || month === 10) return 0.95; // Sep / Oct
  return 1.05;                                  // Nov / Dec
}

// ── Class modifier ───────────────────────────────────────────────────────
function getClassModifier(classType) {
  return (classType || '').toLowerCase() === 'business' ? 2.8 : 1.0;
}

/**
 * Calculate the predicted price for a single date given all relevant params.
 */
function calcPriceForDate(basePrice, targetDate, daysBeforeTarget, classType) {
  const daysM = getDaysModifier(daysBeforeTarget);
  const dowM  = getDayOfWeekModifier(targetDate);
  const seaM  = getSeasonModifier(targetDate.getMonth() + 1); // getMonth() is 0-indexed
  const clsM  = getClassModifier(classType);

  return Math.round(basePrice * daysM * dowM * seaM * clsM);
}

/**
 * Predict prices for the next 30 days and generate a trend / recommendation.
 *
 * @param {{
 *   fromCode: string,
 *   toCode: string,
 *   airline: string,
 *   departureDate: string,   // ISO date of the flight
 *   daysBeforeDeparture: number,
 *   classType: string,       // 'economy' | 'business'
 *   currentPrice: number
 * }} params
 *
 * @returns {{
 *   predictedPrices: Array<{ date: string, price: number }>,
 *   trend: 'rising' | 'falling' | 'stable',
 *   recommendation: string,
 *   confidence: number,
 *   bestTimeToBuy: string
 * }}
 */
export function predictPrice(params) {
  const {
    fromCode = '',
    toCode = '',
    classType = 'economy',
    currentPrice,
    daysBeforeDeparture,
  } = params;

  // ── Determine base price ──────────────────────────────────────────────
  const routeKey = `${fromCode.toUpperCase()}-${toCode.toUpperCase()}`;
  const rawBase = currentPrice > 0
    ? currentPrice
    : (BASE_PRICES[routeKey] || DEFAULT_BASE_PRICE);

  // Strip modifiers already baked into currentPrice so we can re-apply cleanly.
  // We derive a "pure" base by reversing the current-day modifiers.
  const today = new Date();
  const currentDaysM = getDaysModifier(daysBeforeDeparture || 30);
  const currentDowM  = getDayOfWeekModifier(today);
  const currentSeaM  = getSeasonModifier(today.getMonth() + 1);
  const currentClsM  = getClassModifier(classType);
  const combinedCurrentModifier = currentDaysM * currentDowM * currentSeaM * currentClsM;

  // Normalised base price that we will use for all 30-day projections.
  const basePrice = rawBase / (combinedCurrentModifier || 1);

  // ── Generate 30-day price forecast ───────────────────────────────────
  const predictedPrices = [];

  for (let i = 0; i < 30; i++) {
    const forecastDate = new Date(today);
    forecastDate.setDate(today.getDate() + i);

    // How many days before departure is this forecast date?
    const daysLeft = Math.max(0, (daysBeforeDeparture || 30) - i);

    const price = calcPriceForDate(basePrice, forecastDate, daysLeft, classType);

    predictedPrices.push({
      date: forecastDate.toISOString().split('T')[0],
      price,
    });
  }

  // ── Trend detection ───────────────────────────────────────────────────
  const currentPriceRef = predictedPrices[0].price;
  const next7Avg =
    predictedPrices.slice(1, 8).reduce((sum, p) => sum + p.price, 0) / 7;

  let trend;
  let recommendation;

  if (next7Avg > currentPriceRef * 1.05) {
    trend = 'rising';
    recommendation = 'Nên đặt vé ngay hôm nay!';
  } else if (next7Avg < currentPriceRef * 0.95) {
    trend = 'falling';
    // Find the approximate day of lowest price in next 7 days
    let minIn7 = predictedPrices[1];
    predictedPrices.slice(1, 8).forEach((p) => {
      if (p.price < minIn7.price) minIn7 = p;
    });
    const todayMs = today.getTime();
    const minMs   = new Date(minIn7.date).getTime();
    const diffDays = Math.round((minMs - todayMs) / (1000 * 60 * 60 * 24));
    recommendation = `Chờ thêm ${diffDays} ngày để mua được giá tốt hơn`;
  } else {
    trend = 'stable';
    recommendation = 'Giá ổn định, có thể đặt bất kỳ lúc nào';
  }

  // ── Best time to buy (minimum price in 30-day window) ─────────────────
  let bestEntry = predictedPrices[0];
  predictedPrices.forEach((p) => {
    if (p.price < bestEntry.price) bestEntry = p;
  });
  const bestDate = new Date(bestEntry.date);
  const bestTimeToBuy = bestDate.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  // ── Simulated model confidence ────────────────────────────────────────
  const confidence = parseFloat(
    (0.78 + (Math.random() * 0.1 - 0.05)).toFixed(2),
  );

  return {
    predictedPrices,
    trend,
    recommendation,
    confidence,
    bestTimeToBuy,
    bestPrice: bestEntry.price,
    bestDate: bestEntry.date,
  };
}

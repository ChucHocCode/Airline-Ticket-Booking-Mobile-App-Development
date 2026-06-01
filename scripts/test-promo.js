// Simple test harness for promo discount logic
const promoCatalog = [
  { code: 'GIAM80K', discountValue: 80000, minSpend: 500000 },
  { code: 'GIAM150K', discountValue: 150000, minSpend: 1200000 },
  { code: 'GIAM250K', discountValue: 250000, minSpend: 2000000 },
];

function computeDiscount({ bookingTotalPrice, appliedPromoCode, collectedPromoCodes }) {
  const promo = promoCatalog.find((item) => item.code === appliedPromoCode);
  const promoApplied = !!promo && Array.isArray(collectedPromoCodes) && collectedPromoCodes.includes(promo.code);
  const promoDiscountAmount = promoApplied && bookingTotalPrice >= promo.minSpend ? promo.discountValue : 0;
  return { promoApplied, promoDiscountAmount, discounted: Math.max(0, bookingTotalPrice - promoDiscountAmount) };
}

const scenarios = [
  { bookingTotalPrice: 650000, appliedPromoCode: 'GIAM80K', collectedPromoCodes: ['GIAM80K'] },
  { bookingTotalPrice: 1100000, appliedPromoCode: 'GIAM150K', collectedPromoCodes: ['GIAM150K'] },
  { bookingTotalPrice: 1600000, appliedPromoCode: 'GIAM150K', collectedPromoCodes: ['GIAM150K'] },
  { bookingTotalPrice: 2200000, appliedPromoCode: 'GIAM250K', collectedPromoCodes: ['GIAM250K'] },
  { bookingTotalPrice: 1800000, appliedPromoCode: 'GIAM250K', collectedPromoCodes: ['GIAM250K'] },
  { bookingTotalPrice: 650000, appliedPromoCode: 'UNKNOWN', collectedPromoCodes: [] },
];

for (const s of scenarios) {
  const out = computeDiscount(s);
  console.log('Scenario:', s);
  console.log('Result:', out);
  console.log('---');
}

process.exit(0);

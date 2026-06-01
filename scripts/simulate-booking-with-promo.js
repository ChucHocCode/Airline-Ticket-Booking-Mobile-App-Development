const BASE = process.env.BASE_URL || 'http://localhost:3001';

async function run() {
  try {
    console.log('Fetching flights...');
    const flightsRes = await fetch(`${BASE}/api/flights`);
    console.log('Flights response status:', flightsRes.status);
    const flightsTxt = await flightsRes.text().catch(() => null);
    let flights = null;
    try { flights = JSON.parse(flightsTxt); } catch (e) { flights = flightsTxt; }
    if (!flightsRes.ok) {
      console.error('Flights fetch failed body:', flights);
      throw new Error('Failed to fetch flights');
    }
    flights = flights?.data ?? flights;
    if (!Array.isArray(flights) || flights.length === 0) {
      console.error('No flights available to create booking.');
      process.exit(1);
    }

    const flight = flights[0];
    const promoCode = 'GIAM150K';
    const bookingTotal = Number(flight.price || 500000) + 196400; // simulate fees
    const discounted = bookingTotal - 150000;

    const payload = {
      flightId: flight.id,
      customerName: 'Test User',
      phone: '0123456789',
      email: 'test@example.com',
      passengers: 1,
      travelClass: 'Economy',
      note: 'Simulated booking with promo',
      totalPrice: discounted,
      promoCode,
    };

    console.log('Creating booking with payload:', payload);
    const createRes = await fetch(`${BASE}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const created = await createRes.json().catch(() => null);
    console.log('Create response status:', createRes.status, created);

    console.log('Listing bookings...');
    const listRes = await fetch(`${BASE}/api/bookings`);
    const list = await listRes.json().catch(() => null);
    console.log('Bookings count:', Array.isArray(list) ? list.length : 'unknown');
    if (Array.isArray(list)) console.log('Latest booking:', list[0]);

  } catch (err) {
    console.error('Error during simulation:', err);
    process.exit(1);
  }
}

run();

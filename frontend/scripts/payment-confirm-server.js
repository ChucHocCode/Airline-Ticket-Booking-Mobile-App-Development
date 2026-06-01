const http = require('http');
const { randomUUID } = require('crypto');
const os = require('os');

const PORT = Number(process.env.PAYMENT_CONFIRM_PORT || 8787);
const sessions = new Map();

function getLanIPv4() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const entries = interfaces[name] || [];
    for (const net of entries) {
      if (net && net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

function resolvePublicHost(req) {
  const override = (process.env.PAYMENT_CONFIRM_PUBLIC_HOST || '').trim();
  if (override) {
    return override.includes(':') ? override : `${override}:${PORT}`;
  }

  const rawHost = String(req.headers.host || `127.0.0.1:${PORT}`);
  const hostnameOnly = rawHost.split(':')[0].toLowerCase();
  if (hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1') {
    const lanIp = getLanIPv4();
    if (lanIp) {
      return `${lanIp}:${PORT}`;
    }
  }

  return rawHost;
}

function sendJson(res, code, payload) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

function renderConfirmPage(session) {
  const amount = new Intl.NumberFormat('vi-VN').format(Math.round(session.amount || 0));
  const title = session.type === 'refund' ? 'Xac nhan hoan ve' : session.type === 'exchange' ? 'Xac nhan doi ve' : 'Xac nhan thanh toan';
  const isRefund = session.type === 'refund';

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: linear-gradient(180deg,#f8fbff,#eef2f8); min-height: 100vh; display:flex; align-items:center; justify-content:center; }
    .card { width:min(92vw,460px); background:#fff; border-radius:22px; box-shadow:0 10px 32px rgba(20,48,90,.15); padding:28px; }
    .h { margin:0 0 8px; font-size:46px; color:#133a67; font-weight:800; text-align:center; }
    .sub { margin:0 0 20px; color:#5a6b82; font-size:20px; line-height:1.4; text-align:center; }
    .row { display:flex; justify-content:space-between; border-bottom:1px solid #ebeff6; padding:10px 0; font-size:17px; color:#27425f; }
    .field { margin-top: 14px; }
    .label { display:block; margin-bottom:6px; color:#27425f; font-size:15px; font-weight:700; }
    .input { width:100%; box-sizing:border-box; border:1px solid #cfd8e6; border-radius:10px; padding:12px; font-size:16px; }
    .warn { margin-top:10px; color:#c62828; font-size:14px; font-weight:700; }
    .warnHidden { display:none; }
    .btn { margin-top:22px; width:100%; border:none; border-radius:16px; background:#14a44d; color:#fff; font-size:34px; font-weight:700; padding:16px; cursor:pointer; }
    .btn[disabled] { opacity: .55; cursor:not-allowed; }
    .hint { margin-top:16px; color:#6b7d94; text-align:center; font-size:16px; }
  </style>
</head>
<body>
  <div class="card">
    <h1 class="h">${title}</h1>
    <p class="sub">Xac nhan tren dien thoai de hoan tat giao dich.</p>
    <div class="row"><span>PNR</span><strong>${session.pnr}</strong></div>
    <div class="row"><span>Email</span><strong>${session.passenger || 'N/A'}</strong></div>
    <div class="row"><span>Tong tien</span><strong>${amount} d</strong></div>
    ${isRefund ? `
      <div class="field">
        <label class="label" for="recipientName">Ten nguoi nhan tien</label>
        <input class="input" id="recipientName" type="text" placeholder="Nhap ten nguoi nhan" />
      </div>
      <div class="field">
        <label class="label" for="recipientAccount">So tai khoan nguoi nhan</label>
        <input class="input" id="recipientAccount" type="text" placeholder="Nhap so tai khoan" />
      </div>
      <p class="warn" id="warnMsg">Chua nhap du ten nguoi nhan va so tai khoan.</p>
    ` : ''}
    <form method="POST" action="/api/session/${session.token}/confirm" id="confirmForm">
      <button class="btn" id="confirmBtn" type="submit">Dong y</button>
    </form>
    <p class="hint" id="hint">${isRefund ? 'Nhap thong tin tai khoan de mo nut Dong y.' : 'Bam Dong y de gui xac nhan ve may tinh.'}</p>
  </div>

  <script>
    const btn = document.getElementById('confirmBtn');
    const hint = document.getElementById('hint');
    const isRefund = ${isRefund ? 'true' : 'false'};
    const recipientNameInput = document.getElementById('recipientName');
    const recipientAccountInput = document.getElementById('recipientAccount');
    const warnMsg = document.getElementById('warnMsg');
    const confirmForm = document.getElementById('confirmForm');

    const updateRefundButtonState = () => {
      if (!isRefund) {
        return;
      }

      const recipientName = (recipientNameInput?.value || '').trim();
      const recipientAccount = (recipientAccountInput?.value || '').trim();
      const isReady = !!recipientName && !!recipientAccount;

      btn.disabled = !isReady;

      if (isReady) {
        warnMsg?.classList.add('warnHidden');
        hint.textContent = 'Bam Dong y de xac nhan tai khoan va gui ket qua ve may tinh.';
      } else {
        warnMsg?.classList.remove('warnHidden');
        hint.textContent = 'Nhap day du ten nguoi nhan va so tai khoan de mo nut Dong y.';
      }
    };

    if (isRefund) {
      recipientNameInput?.addEventListener('input', updateRefundButtonState);
      recipientAccountInput?.addEventListener('input', updateRefundButtonState);
      updateRefundButtonState();
    } else {
      btn.disabled = false;
    }

    if (confirmForm) {
      confirmForm.addEventListener('submit', (event) => {
        if (isRefund) {
          const recipientName = (recipientNameInput?.value || '').trim();
          const recipientAccount = (recipientAccountInput?.value || '').trim();
          if (!recipientName || !recipientAccount) {
            event.preventDefault();
            hint.textContent = 'Vui long nhap day du ten nguoi nhan va so tai khoan.';
          }
        }
      });
    }
  </script>
</body>
</html>`;
}

function renderSuccessPage(session) {
  const amount = new Intl.NumberFormat('vi-VN').format(Math.round(session.amount || 0));
  const title = session.type === 'refund' ? 'Hoan tien thanh cong' : 'Giao dich thanh cong';
  const message = session.type === 'refund'
    ? 'Giao dich hoan tien da duoc xac nhan va cap nhat len he thong.'
    : 'Giao dich da duoc xac nhan va cap nhat len he thong.';

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: linear-gradient(180deg,#f8fbff,#eef2f8); min-height: 100vh; display:flex; align-items:center; justify-content:center; }
    .card { width:min(92vw,460px); background:#fff; border-radius:22px; box-shadow:0 10px 32px rgba(20,48,90,.15); padding:28px; text-align:center; }
    .h { margin:0 0 8px; font-size:42px; color:#133a67; font-weight:800; text-align:center; }
    .sub { margin:0 0 20px; color:#5a6b82; font-size:18px; line-height:1.4; text-align:center; }
    .row { display:flex; justify-content:space-between; border-bottom:1px solid #ebeff6; padding:10px 0; font-size:17px; color:#27425f; }
    .ok { width:86px;height:86px;border-radius:43px;background:#16a34a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:46px;font-weight:800;margin:0 auto 18px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="ok">✓</div>
    <h1 class="h">${title}</h1>
    <p class="sub">${message}</p>
    <div class="row"><span>PNR</span><strong>${session.pnr || 'N/A'}</strong></div>
    <div class="row"><span>Tong tien</span><strong>${amount} d</strong></div>
    <p class="sub" style="margin-top:18px;margin-bottom:0;">Ban co the quay lai ung dung de xem trang thai da cap nhat.</p>
  </div>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { ok: true, port: PORT });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/session') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        if (!data.pnr) {
          sendJson(res, 400, { ok: false, message: 'Missing PNR' });
          return;
        }

        const token = randomUUID();
        const session = {
          token,
          type: data.type || 'ticket',
          pnr: data.pnr,
          passenger: data.passenger || '',
          phone: data.phone || '',
          amount: Number(data.amount || 0),
          confirmed: false,
          createdAt: Date.now(),
          confirmedAt: null,
        };

        sessions.set(token, session);

        const host = resolvePublicHost(req);
        sendJson(res, 200, {
          ok: true,
          token,
          confirmUrl: `http://${host}/confirm?token=${encodeURIComponent(token)}`,
        });
      } catch (_e) {
        sendJson(res, 400, { ok: false, message: 'Invalid JSON' });
      }
    });
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/session/')) {
    const token = decodeURIComponent(url.pathname.split('/')[3] || '');
    const session = sessions.get(token);
    if (!session) {
      sendJson(res, 404, { ok: false, message: 'Session not found' });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      token,
      pnr: session.pnr || '',
      passenger: session.passenger || '',
      phone: session.phone || '',
      amount: session.amount || 0,
      confirmed: session.confirmed,
      confirmedAt: session.confirmedAt,
    });
    return;
  }

  if (req.method === 'POST' && /^\/api\/session\/[^/]+\/confirm$/.test(url.pathname)) {
    const token = decodeURIComponent(url.pathname.split('/')[3] || '');
    const session = sessions.get(token);
    if (!session) {
      sendJson(res, 404, { ok: false, message: 'Session not found' });
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      let payload = {};
      if (body) {
        try {
          payload = JSON.parse(body);
        } catch (_e) {
          try {
            const params = new URLSearchParams(body);
            payload = Object.fromEntries(params.entries());
          } catch (__e) {
            payload = {};
          }
        }
      }

      // allow POST body to include pnr when session was created without pnr
      if (payload.pnr && !session.pnr) {
        session.pnr = String(payload.pnr || '').trim();
      }

      if (session.type === 'refund') {
        const recipientName = String(payload.recipientName || '').trim();
        const recipientAccount = String(payload.recipientAccount || '').trim();
        if (!recipientName || !recipientAccount) {
          sendJson(res, 400, { ok: false, message: 'Missing recipient account information' });
          return;
        }
        session.recipientName = recipientName;
        session.recipientAccount = recipientAccount;
      }

      session.confirmed = true;
      session.confirmedAt = Date.now();
      sessions.set(token, session);

      // Notify backend to record payment and update booking status if possible
      (async () => {
        try {
          const backendBase = (process.env.PAYMENT_CONFIRM_BACKEND || '').trim() || 'http://127.0.0.1:3000';
          console.log('[payment-confirm-server] confirming token', token, 'pnr=', session.pnr, 'phone=', session.phone);

          // If we don't have a PNR, try to lookup by phone if available
          if (!session.pnr && session.phone) {
            try {
              const lookup = await fetch(`${backendBase}/api/bookings/lookup/${encodeURIComponent(session.phone)}`);
              if (lookup.ok) {
                const payload = await lookup.json();
                const found = Array.isArray(payload?.data) && payload.data.length ? payload.data[0] : null;
                if (found && found.bookingCode) {
                  session.pnr = found.bookingCode;
                  sessions.set(token, session);
                  console.log('[payment-confirm-server] found booking by phone', session.pnr);
                }
              }
            } catch (e) {
              console.log('[payment-confirm-server] lookup by phone failed', e && e.message);
            }
          }

          if (session.pnr) {
            try {
              const r1 = await fetch(`${backendBase}/api/payments/record`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bookingCode: session.pnr, amount: session.amount || 0, method: 'QR' }),
              });
              console.log('[payment-confirm-server] record payment status', r1.status);
            } catch (e) {
              console.log('[payment-confirm-server] record payment error', e && e.message);
            }

            try {
              const r2 = await fetch(`${backendBase}/api/bookings/${encodeURIComponent(session.pnr)}/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'paid' }),
              });
              console.log('[payment-confirm-server] update booking status', r2.status);
            } catch (e) {
              console.log('[payment-confirm-server] update booking error', e && e.message);
            }
            } else {
              console.log('[payment-confirm-server] no pnr for token, skipping backend calls');
            }
        } catch (e) {
          console.log('[payment-confirm-server] backend notification error', e && e.message);
        }
      })();

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderSuccessPage(session));
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/confirm') {
    const token = url.searchParams.get('token') || '';

    // Support legacy-style links that include raw payload/booking/amount
    const payload = url.searchParams.get('payload') || '';
    if (!token && payload) {
      // Create a transient session and redirect to token-based confirm URL
      const newToken = randomUUID();
      const session = {
        token: newToken,
        type: url.searchParams.get('type') || 'ticket',
        pnr: url.searchParams.get('booking') || '',
        passenger: url.searchParams.get('passenger') || '',
        amount: Number(url.searchParams.get('amount') || 0),
        confirmed: false,
        createdAt: Date.now(),
        confirmedAt: null,
      };
      sessions.set(newToken, session);
      const host = resolvePublicHost(req);
      res.writeHead(302, { Location: `http://${host}/confirm?token=${encodeURIComponent(newToken)}` });
      res.end();
      return;
    }

    const session = sessions.get(token);

    if (!session) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Khong tim thay phien thanh toan</h1>');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderConfirmPage(session));
    return;
  }

  sendJson(res, 404, { ok: false, message: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[payment-confirm-server] running on http://0.0.0.0:${PORT}`);
});
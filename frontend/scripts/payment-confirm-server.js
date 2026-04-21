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
    <button class="btn" id="confirmBtn">Dong y</button>
    <p class="hint" id="hint">${isRefund ? 'Nhap thong tin tai khoan de mo nut Dong y.' : 'Bam Dong y de gui xac nhan ve may tinh.'}</p>
  </div>

  <script>
    const token = new URLSearchParams(location.search).get('token');
    const btn = document.getElementById('confirmBtn');
    const hint = document.getElementById('hint');
    const isRefund = ${isRefund ? 'true' : 'false'};
    const recipientNameInput = document.getElementById('recipientName');
    const recipientAccountInput = document.getElementById('recipientAccount');
    const warnMsg = document.getElementById('warnMsg');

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

    btn.addEventListener('click', async () => {
      let payload = undefined;
      if (isRefund) {
        const recipientName = (recipientNameInput?.value || '').trim();
        const recipientAccount = (recipientAccountInput?.value || '').trim();
        if (!recipientName || !recipientAccount) {
          hint.textContent = 'Vui long nhap day du ten nguoi nhan va so tai khoan.';
          return;
        }
        payload = JSON.stringify({ recipientName, recipientAccount });
      }

      btn.disabled = true;
      try {
        const res = await fetch('/api/session/' + encodeURIComponent(token) + '/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
        if (!res.ok) throw new Error('confirm-failed');
        btn.textContent = isRefund ? 'Da xac nhan tai khoan' : 'Da xac nhan';
        hint.textContent = 'May tinh se tu dong cap nhat ket qua thanh cong.';
      } catch (_e) {
        btn.disabled = false;
        hint.textContent = 'Khong gui duoc xac nhan. Vui long thu lai.';
      }
    });
  </script>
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
          sendJson(res, 400, { ok: false, message: 'Invalid JSON' });
          return;
        }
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

      sendJson(res, 200, { ok: true, token, confirmed: true });
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/confirm') {
    const token = url.searchParams.get('token') || '';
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
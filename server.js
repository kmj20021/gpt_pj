const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const clients = new Map();
const users = new Map();

function sendSse(clientRes, payload) {
  clientRes.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function broadcast(payload) {
  for (const res of clients.values()) {
    sendSse(res, payload);
  }
}

function getUsersCount() {
  return users.size;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function handleStatic(req, res) {
  const requestPath = req.url === '/' ? '/index.html' : req.url;
  const safePath = path.normalize(requestPath).replace(/^\.\.(\/|\\|$)/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/events') {
    const clientId = randomUUID();
    clients.set(clientId, res);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });

    sendSse(res, {
      type: 'system',
      clientId,
      text: '닉네임을 입력하고 입장하세요.'
    });

    req.on('close', () => {
      clients.delete(clientId);
      const user = users.get(clientId);
      if (user) {
        users.delete(clientId);
        broadcast({
          type: 'system',
          text: `${user}님이 퇴장했습니다. (현재 ${getUsersCount()}명)`
        });
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/join') {
    try {
      const { clientId, nickname } = await parseBody(req);
      const cleanNickname = String(nickname || '').trim().slice(0, 20);
      if (!clientId || !clients.has(clientId) || !cleanNickname) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, message: '잘못된 입장 정보입니다.' }));
        return;
      }

      users.set(clientId, cleanNickname);
      broadcast({ type: 'system', text: `${cleanNickname}님이 입장했습니다. (현재 ${getUsersCount()}명)` });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '요청 형식 오류' }));
    }
    return;
  }

  if (req.method === 'POST' && req.url === '/chat') {
    try {
      const { clientId, text } = await parseBody(req);
      const nickname = users.get(clientId);
      const cleanText = String(text || '').trim().slice(0, 500);
      if (!nickname || !cleanText) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, message: '메시지 전송 실패' }));
        return;
      }

      broadcast({ type: 'chat', nickname, text: cleanText, sentAt: new Date().toISOString() });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '요청 형식 오류' }));
    }
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  if (req.method === 'GET') {
    handleStatic(req, res);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method Not Allowed');
});

server.listen(PORT, () => {
  console.log(`Chat server running on http://localhost:${PORT}`);
});

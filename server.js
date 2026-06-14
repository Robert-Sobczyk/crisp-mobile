const express = require('express');
const { WebSocketServer } = require('ws');
const { Client } = require('ssh2');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Config file: stores Ollama PC IP
const CONFIG_FILE = path.join(os.homedir(), '.crisp-mobile.json');
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}
function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

app.get('/api/config', (req, res) => res.json(loadConfig()));
app.post('/api/config', (req, res) => {
  saveConfig(req.body);
  res.json({ ok: true });
});

// AI chat — proxies to Ollama on PC (or localhost if configured)
app.post('/api/ai/chat', async (req, res) => {
  const { model, system, messages } = req.body;
  const cfg = loadConfig();
  const ollamaHost = cfg.ollamaHost || 'localhost';
  const ollamaPort = cfg.ollamaPort || 11434;
  const fullMessages = system ? [{ role: 'system', content: system }, ...messages] : messages;
  try {
    const response = await fetch(`http://${ollamaHost}:${ollamaPort}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model || 'mistral', messages: fullMessages, stream: true })
    });
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const line of decoder.decode(value).split('\n').filter(Boolean)) {
        try {
          const data = JSON.parse(line);
          if (data.message?.content) res.write(`data: ${JSON.stringify({ content: data.message.content })}\n\n`);
          if (data.done) res.write('data: [DONE]\n\n');
        } catch {}
      }
    }
    res.end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/ai/models', async (req, res) => {
  const cfg = loadConfig();
  const ollamaHost = cfg.ollamaHost || 'localhost';
  const ollamaPort = cfg.ollamaPort || 11434;
  try {
    const response = await fetch(`http://${ollamaHost}:${ollamaPort}/api/tags`);
    const data = await response.json();
    res.json(data.models || []);
  } catch {
    res.json([]);
  }
});

// SSH over WebSocket — connects to localhost (the Pi itself)
wss.on('connection', (ws) => {
  let sshClient = null;
  let stream = null;

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);

      if (msg.type === 'connect') {
        sshClient = new Client();
        const cfg = loadConfig();
        const config = {
          host: 'localhost',
          port: 22,
          username: msg.username || 'pi',
        };
        // Use stored key path or default
        const keyPath = cfg.keyPath || `${os.homedir()}/.ssh/id_ed25519`;
        try { config.privateKey = fs.readFileSync(keyPath, 'utf8'); } catch {}
        if (!config.privateKey) config.password = msg.password;

        sshClient.on('ready', () => {
          ws.send(JSON.stringify({ type: 'status', status: 'connected' }));
          sshClient.shell({ term: 'xterm-256color', cols: msg.cols || 80, rows: msg.rows || 30 }, (err, s) => {
            if (err) { ws.send(JSON.stringify({ type: 'error', message: err.message })); return; }
            stream = s;
            stream.on('data', d => ws.send(JSON.stringify({ type: 'data', data: d.toString('base64') })));
            stream.stderr.on('data', d => ws.send(JSON.stringify({ type: 'data', data: d.toString('base64') })));
            stream.on('close', () => { ws.send(JSON.stringify({ type: 'status', status: 'disconnected' })); sshClient.end(); });
          });
        });
        sshClient.on('error', err => ws.send(JSON.stringify({ type: 'error', message: err.message })));
        sshClient.connect(config);
      }
      if (msg.type === 'data' && stream) stream.write(Buffer.from(msg.data, 'base64'));
      if (msg.type === 'resize' && stream) stream.setWindow(msg.rows, msg.cols, 0, 0);
      if (msg.type === 'disconnect') { if (stream) stream.close(); if (sshClient) sshClient.end(); }
    } catch {}
  });
  ws.on('close', () => { if (stream) stream.close(); if (sshClient) sshClient.end(); });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`CRISP Mobile running at http://localhost:${PORT}`);
  console.log(`On your iPhone: http://<pi-ip>:${PORT}`);
});

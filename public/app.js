'use strict';

// ── Theme ────────────────────────────────────────────────────────────────────
const savedTheme = localStorage.getItem('theme') || 'dark';
document.documentElement.setAttribute('data-theme', savedTheme);

// ── i18n ─────────────────────────────────────────────────────────────────────
const STRINGS = {
  en: {
    offline: 'Offline', connected: 'Connected',
    notConnected: 'Not connected',
    connectBtn: 'Connect to Pi', disconnectBtn: 'Disconnect',
    saveConfig: 'Save settings', configSaved: 'Saved!',
    welcomeAI: "Hey! I'm your Prompt Engineer. Paste any prompt and I'll improve it — or describe what you want to build.",
    aiSystem: 'You are an expert prompt engineer and coding assistant. Help the user write, refine, and improve prompts or code. Be concise and practical.',
    thinking: ['Thinking…', 'Reasoning…', 'Processing…', 'Analyzing…'],
  },
  de: {
    offline: 'Offline', connected: 'Verbunden',
    notConnected: 'Nicht verbunden',
    connectBtn: 'Pi verbinden', disconnectBtn: 'Trennen',
    saveConfig: 'Einstellungen speichern', configSaved: 'Gespeichert!',
    welcomeAI: 'Hey! Ich bin dein Prompt Engineer. Füge einen Prompt ein und ich verbessere ihn — oder beschreibe was du bauen möchtest.',
    aiSystem: 'Du bist ein Experte für Prompt Engineering und Coding. Hilf dem Nutzer Prompts oder Code zu schreiben, verfeinern und verbessern. Sei präzise und praktisch.',
    thinking: ['Denke nach…', 'Analysiere…', 'Verarbeite…', 'Überlege…'],
  },
};
let lang = localStorage.getItem('lang') || 'en';
const t = k => STRINGS[lang][k] ?? k;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const connBadge   = document.getElementById('connBadge');
const connLabel   = document.getElementById('connLabel');
const termTitle   = document.getElementById('termTitle');
const splashEl    = document.getElementById('splash');
const xtermEl     = document.getElementById('xterm');
const connectBtn  = document.getElementById('connectBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const sshUser     = document.getElementById('sshUser');
const sshPassword = document.getElementById('sshPassword');
const ollamaHost  = document.getElementById('ollamaHost');
const ollamaPort  = document.getElementById('ollamaPort');
const saveConfigBtn = document.getElementById('saveConfigBtn');
const settingsBtn   = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const closeSettings = document.getElementById('closeSettings');
const aiMessages  = document.getElementById('aiMessages');
const aiInput     = document.getElementById('aiInput');
const aiSend      = document.getElementById('aiSend');
const modelSelect = document.getElementById('modelSelect');
const thinkingStatus = document.getElementById('thinkingStatus');
const aiRobotWrap = document.getElementById('aiRobotWrap');
const clearChatBtn = document.getElementById('clearChatBtn');
const clearBtn    = document.getElementById('clearBtn');
const splashConnectBtn = document.getElementById('splashConnectBtn');
const qbar        = document.getElementById('qbar');

// ── Tab navigation ────────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.panel).classList.add('active');
    if (btn.dataset.panel === 'panelTerminal' && term) setTimeout(() => fitAddon.fit(), 50);
  });
});
// Activate terminal tab on load
document.getElementById('tabTerminal').classList.add('active');

function switchTab(panelId) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelector(`.tab[data-panel="${panelId}"]`).classList.add('active');
  document.getElementById(panelId).classList.add('active');
  if (panelId === 'panelTerminal' && term) setTimeout(() => fitAddon.fit(), 50);
}
splashConnectBtn.addEventListener('click', () => switchTab('panelConnect'));

// ── xterm.js terminal ─────────────────────────────────────────────────────────
let term = null;
let fitAddon = null;

function initTerm() {
  if (term) return;
  term = new Terminal({
    theme: {
      background: '#111116', foreground: '#e8e8f0',
      cursor: '#F97316', selectionBackground: 'rgba(249,115,22,0.3)',
      black: '#111116', brightBlack: '#444450',
    },
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 13,
    lineHeight: 1.3,
    cursorStyle: 'bar',
    cursorBlink: true,
    convertEol: true,
  });
  fitAddon = new FitAddon.FitAddon();
  term.loadAddon(fitAddon);
  term.open(xtermEl);
  fitAddon.fit();
  window.addEventListener('resize', () => fitAddon.fit());
}

// ── WebSocket SSH ─────────────────────────────────────────────────────────────
let ws = null;
let connected = false;

function setConnected(yes) {
  connected = yes;
  connBadge.className = 'conn-badge' + (yes ? ' connected' : '');
  connLabel.textContent = yes ? t('connected') : t('offline');
  termTitle.textContent = yes ? `${sshUser.value}@localhost` : t('notConnected');
  connectBtn.classList.toggle('hidden', yes);
  disconnectBtn.classList.toggle('hidden', !yes);
  if (yes) {
    splashEl.style.display = 'none';
    switchTab('panelTerminal');
  } else {
    splashEl.style.display = '';
  }
}

function connect() {
  if (ws) { ws.close(); ws = null; }
  initTerm();
  term.clear();

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);
  ws.onopen = () => {
    ws.send(JSON.stringify({
      type: 'connect',
      username: sshUser.value || 'pi',
      password: sshPassword.value || undefined,
      cols: term.cols, rows: term.rows,
    }));
  };
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.type === 'status') {
      if (msg.status === 'connected') setConnected(true);
      if (msg.status === 'disconnected') { setConnected(false); }
    }
    if (msg.type === 'data') term.write(atob(msg.data));
    if (msg.type === 'error') term.writeln(`\r\n\x1b[31mSSH error: ${msg.message}\x1b[0m\r\n`);
  };
  ws.onclose = () => setConnected(false);
  ws.onerror = () => term.writeln('\r\n\x1b[31mConnection error\x1b[0m\r\n');

  term.onData(data => {
    if (ws && ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: 'data', data: btoa(data) }));
  });
  term.onResize(({ cols, rows }) => {
    if (ws && ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: 'resize', cols, rows }));
  });
}

function disconnect() {
  if (ws) { ws.send(JSON.stringify({ type: 'disconnect' })); ws.close(); ws = null; }
  setConnected(false);
}

connectBtn.addEventListener('click', connect);
disconnectBtn.addEventListener('click', disconnect);
clearBtn.addEventListener('click', () => { if (term) term.clear(); });

// Quick commands
qbar.addEventListener('click', e => {
  const btn = e.target.closest('.qbtn');
  if (!btn) return;
  if (!connected) { switchTab('panelConnect'); return; }
  const cmd = btn.dataset.cmd;
  if (ws && ws.readyState === WebSocket.OPEN)
    ws.send(JSON.stringify({ type: 'data', data: btoa(cmd + '\n') }));
  switchTab('panelTerminal');
});

// ── Config ───────────────────────────────────────────────────────────────────
async function loadConfig() {
  try {
    const cfg = await fetch('/api/config').then(r => r.json());
    if (cfg.ollamaHost) ollamaHost.value = cfg.ollamaHost;
    if (cfg.ollamaPort) ollamaPort.value = cfg.ollamaPort;
    if (cfg.sshUser)    sshUser.value = cfg.sshUser;
  } catch {}
}
saveConfigBtn.addEventListener('click', async () => {
  const cfg = {
    ollamaHost: ollamaHost.value,
    ollamaPort: parseInt(ollamaPort.value) || 11434,
    sshUser: sshUser.value,
  };
  await fetch('/api/config', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(cfg) });
  saveConfigBtn.textContent = t('configSaved');
  setTimeout(() => { saveConfigBtn.textContent = t('saveConfig'); }, 1500);
  loadModels();
});

// ── AI models ────────────────────────────────────────────────────────────────
const MODEL_TIPS = {
  mistral: '⚡ Fast · great for prompts',
  deepseek: '🧠 Deep reasoning · slower',
  qwen: '💬 Instruction following',
  llama: '⚡ Lightest & fastest',
  codellama: '💻 Code focused',
  phi: '⚡ Ultra light',
};
function getModelTip(name) {
  const k = Object.keys(MODEL_TIPS).find(k => name.toLowerCase().includes(k));
  return k ? MODEL_TIPS[k] : null;
}

async function loadModels() {
  try {
    const models = await fetch('/api/ai/models').then(r => r.json());
    modelSelect.innerHTML = '';
    if (!models.length) {
      modelSelect.innerHTML = '<option value="">No models — set PC IP</option>';
      return;
    }
    const sorted = [...models].sort((a, b) => {
      const aM = a.name.includes('mistral'), bM = b.name.includes('mistral');
      if (aM && !bM) return -1; if (bM && !aM) return 1;
      return (a.size || 0) - (b.size || 0);
    });
    sorted.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.name;
      const tip = getModelTip(m.name);
      opt.textContent = m.name + (tip ? ` — ${tip}` : '');
      modelSelect.appendChild(opt);
    });
    modelSelect.selectedIndex = 0;
  } catch {
    modelSelect.innerHTML = '<option value="">Ollama unreachable</option>';
  }
}

// ── AI chat ──────────────────────────────────────────────────────────────────
let chatHistory = [{ role: 'system', content: t('aiSystem') }];
let thinkTimer = null;

function startThinking() {
  aiRobotWrap.classList.add('thinking');
  let i = 0;
  const steps = t('thinking');
  thinkingStatus.textContent = steps[0];
  thinkingStatus.classList.add('visible');
  thinkTimer = setInterval(() => {
    i = (i + 1) % steps.length;
    thinkingStatus.textContent = steps[i];
  }, 1800);
}
function stopThinking() {
  aiRobotWrap.classList.remove('thinking');
  thinkingStatus.classList.remove('visible');
  clearInterval(thinkTimer);
}

function addMessage(role, content, streaming) {
  const div = document.createElement('div');
  div.className = `ai-msg ai-${role === 'user' ? 'user' : 'bot'}`;
  const avatar = document.createElement('div');
  avatar.className = 'ai-avatar ' + (role === 'user' ? 'user-avatar' : 'robot-avatar');
  if (role === 'user') {
    avatar.textContent = 'Du';
  } else {
    avatar.innerHTML = `<svg viewBox="0 0 20 20" fill="none" width="13" height="13"><rect x="2" y="4" width="16" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="7" cy="10" r="2" fill="currentColor"/><circle cx="13" cy="10" r="2" fill="currentColor"/><circle cx="7" cy="10" r=".7" fill="var(--bg4)"/><circle cx="13" cy="10" r=".7" fill="var(--bg4)"/><rect x="9" y="1" width="2" height="3" rx="1" fill="currentColor"/></svg>`;
  }
  const bubble = document.createElement('div');
  bubble.className = 'ai-bubble';
  bubble.textContent = content;
  div.appendChild(avatar);
  div.appendChild(bubble);
  aiMessages.appendChild(div);
  aiMessages.scrollTop = aiMessages.scrollHeight;
  return bubble;
}

async function sendAI() {
  const text = aiInput.value.trim();
  if (!text) return;
  aiInput.value = '';
  aiInput.style.height = '';

  const model = modelSelect.value;
  if (!model) { addMessage('assistant', 'No model selected. Set the Ollama PC IP in Connect → AI Settings first.'); return; }

  addMessage('user', text);
  chatHistory.push({ role: 'user', content: text });

  const bubble = addMessage('assistant', '');
  startThinking();
  let firstToken = true;
  let full = '';

  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, system: t('aiSystem'), messages: chatHistory.filter(m => m.role !== 'system') }),
    });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop();
      for (const part of parts) {
        if (!part.startsWith('data: ')) continue;
        const raw = part.slice(6);
        if (raw === '[DONE]') break;
        try {
          const d = JSON.parse(raw);
          if (d.content) {
            if (firstToken) { stopThinking(); firstToken = false; }
            full += d.content;
            bubble.textContent = full;
            aiMessages.scrollTop = aiMessages.scrollHeight;
          }
        } catch {}
      }
    }
    stopThinking();
    chatHistory.push({ role: 'assistant', content: full });
  } catch (err) {
    stopThinking();
    bubble.textContent = `Error: ${err.message}`;
  }
}

aiSend.addEventListener('click', sendAI);
aiInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAI(); }
});
aiInput.addEventListener('input', () => {
  aiInput.style.height = 'auto';
  aiInput.style.height = Math.min(aiInput.scrollHeight, 120) + 'px';
});

clearChatBtn.addEventListener('click', () => {
  chatHistory = [{ role: 'system', content: t('aiSystem') }];
  aiMessages.innerHTML = '';
  addMessage('assistant', t('welcomeAI'));
});

// ── Settings modal ────────────────────────────────────────────────────────────
settingsBtn.addEventListener('click', () => settingsModal.classList.toggle('hidden'));
closeSettings.addEventListener('click', () => settingsModal.classList.add('hidden'));
settingsModal.addEventListener('click', e => { if (e.target === settingsModal) settingsModal.classList.add('hidden'); });

document.querySelectorAll('.theme-btn').forEach(btn => {
  if (btn.dataset.theme === savedTheme) btn.classList.add('active');
  btn.addEventListener('click', () => {
    document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.documentElement.setAttribute('data-theme', btn.dataset.theme);
    localStorage.setItem('theme', btn.dataset.theme);
  });
});

document.querySelectorAll('.lang-btn').forEach(btn => {
  if (btn.dataset.lang === lang) btn.classList.add('active');
  btn.addEventListener('click', () => {
    document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    lang = btn.dataset.lang;
    localStorage.setItem('lang', lang);
    chatHistory[0] = { role: 'system', content: t('aiSystem') };
    document.getElementById('welcomeBubble').textContent = t('welcomeAI');
    connectBtn.childNodes[connectBtn.childNodes.length - 1].textContent = ' ' + t('connectBtn');
    disconnectBtn.childNodes[disconnectBtn.childNodes.length - 1].textContent = ' ' + t('disconnectBtn');
    saveConfigBtn.textContent = t('saveConfig');
  });
});

// ── Init ──────────────────────────────────────────────────────────────────────
loadConfig().then(loadModels);

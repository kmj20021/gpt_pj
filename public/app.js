const nicknameInput = document.getElementById('nickname');
const joinBtn = document.getElementById('joinBtn');
const messagesEl = document.getElementById('messages');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');

const eventSource = new EventSource('/events');
let clientId = null;
let joined = false;

function addMessage(type, text, nickname = '', sentAt = '') {
  const wrapper = document.createElement('article');
  wrapper.className = `message ${type}`;

  const body = document.createElement('div');
  body.textContent = type === 'chat' ? `${nickname}: ${text}` : text;

  wrapper.appendChild(body);

  if (sentAt) {
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = new Date(sentAt).toLocaleTimeString();
    wrapper.appendChild(meta);
  }

  messagesEl.appendChild(wrapper);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

async function enterChat() {
  const nickname = nicknameInput.value.trim();
  if (!nickname || !clientId) {
    addMessage('system', '닉네임을 입력하고 잠시 후 다시 시도하세요.');
    return;
  }

  const result = await postJson('/join', { clientId, nickname });
  if (!result.ok) {
    addMessage('system', result.message || '입장 실패');
    return;
  }

  joined = true;
  nicknameInput.disabled = true;
  joinBtn.disabled = true;
  chatInput.disabled = false;
  sendBtn.disabled = false;
  chatInput.focus();
}

joinBtn.addEventListener('click', () => {
  enterChat().catch(() => addMessage('system', '입장 중 오류가 발생했습니다.'));
});

nicknameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    enterChat().catch(() => addMessage('system', '입장 중 오류가 발생했습니다.'));
  }
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!joined) {
    addMessage('system', '먼저 입장 버튼을 눌러주세요.');
    return;
  }

  const text = chatInput.value.trim();
  if (!text) {
    return;
  }

  postJson('/chat', { clientId, text })
    .then((result) => {
      if (!result.ok) {
        addMessage('system', result.message || '메시지 전송 실패');
      }
    })
    .catch(() => addMessage('system', '메시지 전송 중 오류가 발생했습니다.'));

  chatInput.value = '';
  chatInput.focus();
});

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);

  if (!clientId && data.type === 'system') {
    clientId = data.clientId || clientId;
  }

  if (data.type === 'chat') {
    addMessage('chat', data.text, data.nickname, data.sentAt);
    return;
  }

  addMessage('system', data.text || '시스템 메시지');
};

eventSource.onerror = () => {
  addMessage('system', '서버 연결이 불안정합니다.');
};

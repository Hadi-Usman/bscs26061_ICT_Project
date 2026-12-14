const chat = document.getElementById("chat");
const input = document.getElementById("input");
const sendButton = document.getElementById("send");
const newChatButton = document.getElementById("new-chat-btn");
const themeToggle = document.getElementById("theme-toggle");
const statusPill = document.getElementById("status-pill");
const statusLabel = statusPill.querySelector(".status-label");
const welcomeState = document.getElementById("welcome-state");
const suggestionChips = document.querySelectorAll(".suggestion-chip");
const sidebar = document.getElementById("sidebar");
const chatHistoryList = document.getElementById("chat-history-list");

// Use relative "/chat" when served by FastAPI, or fallback to localhost:8000 if opened as a local file
const API_URL =
  window.location.protocol === "file:" ? "http://127.0.0.1:8000/chat" : "/chat";

// Stored only in memory so refreshing the page resets everything
let previousChats = [];
let currentChat = createEmptyChat();
let sessionId = currentChat.id;
let isSending = false;

function createSessionId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "session-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
}

function createEmptyChat() {
  return { id: createSessionId(), title: "", messages: [] };
}

// Theme Management
function initTheme() {
  const saved = localStorage.getItem("pdf-chatbot-theme");
  const theme = saved === "light" || saved === "dark" ? saved : "dark";
  document.documentElement.setAttribute("data-theme", theme);
}

themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("pdf-chatbot-theme", next);
});

// Status Indicator
function setStatus(state, text) {
  statusPill.classList.remove("busy", "error");
  if (state === "busy" || state === "error") {
    statusPill.classList.add(state);
  }
  statusLabel.textContent = text;
}

// Auto-resize textarea
function resizeInput() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
  sendButton.disabled = isSending || input.value.trim().length === 0;
}

function formatTime() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function hideWelcome() {
  if (welcomeState && welcomeState.parentElement) {
    welcomeState.style.display = "none";
  }
}

function showWelcome() {
  if (welcomeState) {
    welcomeState.style.display = "block";
  }
}

function createBotAvatar() {
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2a4 4 0 0 1 4 4v2h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2V6a4 4 0 0 1 4-4z"></path>
      <circle cx="9" cy="14" r="1"></circle>
      <circle cx="15" cy="14" r="1"></circle>
    </svg>
  `;
  return avatar;
}

function addMessage(text, who, options = {}) {
  hideWelcome();

  const timestamp = options.time || formatTime();
  const row = document.createElement("div");
  row.className = `message-row ${who}`;
  if (options.isError) row.classList.add("is-error");

  if (who === "bot") {
    row.appendChild(createBotAvatar());
  }

  const group = document.createElement("div");
  group.className = "message-group";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  if (options.isTyping) {
    bubble.innerHTML = `<div class="typing-indicator" aria-label="Thinking"><span></span><span></span><span></span></div>`;
  } else {
    bubble.textContent = text;
  }

  const meta = document.createElement("div");
  meta.className = "message-meta";

  const time = document.createElement("span");
  time.textContent = timestamp;
  meta.appendChild(time);

  let copyBtn = null;
  if (who === "bot") {
    copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.style.display = options.isTyping ? "none" : "inline-block";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(bubble.textContent);
        copyBtn.textContent = "Copied";
        copyBtn.classList.add("copied");
        setTimeout(() => {
          copyBtn.textContent = "Copy";
          copyBtn.classList.remove("copied");
        }, 1600);
      } catch {
        copyBtn.textContent = "Failed";
      }
    });
    meta.appendChild(copyBtn);
  }

  group.appendChild(bubble);
  group.appendChild(meta);
  row.appendChild(group);
  chat.appendChild(row);
  chat.scrollTop = chat.scrollHeight;

  return { row, bubble, copyBtn, time: timestamp };
}

function recordMessage(text, who, time, isError = false) {
  currentChat.messages.push({ text, who, time, isError });
  if (who === "user" && !currentChat.title) {
    currentChat.title = text;
  }
}

function saveCurrentChatIfNonEmpty() {
  if (currentChat.messages.length === 0) return;
  const exists = previousChats.some((c) => c.id === currentChat.id);
  if (!exists) {
    previousChats.unshift(currentChat);
  }
}

function renderSidebar() {
  if (previousChats.length === 0) {
    sidebar.hidden = true;
    chatHistoryList.innerHTML = "";
    return;
  }

  sidebar.hidden = false;
  chatHistoryList.innerHTML = "";

  previousChats.forEach((chatItem) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "history-item";
    if (chatItem.id === currentChat.id) {
      btn.classList.add("active");
    }
    btn.textContent = chatItem.title || "Untitled chat";
    btn.title = chatItem.title || "Untitled chat";
    btn.addEventListener("click", () => switchToChat(chatItem.id));
    chatHistoryList.appendChild(btn);
  });
}

function clearChatDom() {
  const messages = chat.querySelectorAll(".message-row");
  messages.forEach((msg) => msg.remove());
}

function switchToChat(chatId) {
  if (isSending || chatId === currentChat.id) return;

  saveCurrentChatIfNonEmpty();
  const target = previousChats.find((c) => c.id === chatId);
  if (!target) return;

  currentChat = target;
  sessionId = target.id;
  clearChatDom();

  if (target.messages.length === 0) {
    showWelcome();
  } else {
    target.messages.forEach((m) => {
      addMessage(m.text, m.who, { isError: m.isError, time: m.time });
    });
  }

  renderSidebar();
  setStatus("ready", "Ready");
  input.focus();
}

async function sendMessage(presetText) {
  if (isSending) return;

  const message = (typeof presetText === "string" ? presetText : input.value).trim();
  if (!message) return;

  isSending = true;
  const userMsg = addMessage(message, "user");
  recordMessage(message, "user", userMsg.time);

  if (typeof presetText !== "string") {
    input.value = "";
  }
  resizeInput();
  setStatus("busy", "Thinking...");

  const typingMsg = addMessage("", "bot", { isTyping: true });

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, session_id: sessionId })
    });

    if (!response.ok) {
      throw new Error(`Server returned status ${response.status}`);
    }

    const data = await response.json();
    const answerText = data.answer || "No response received.";
    typingMsg.bubble.textContent = answerText;
    if (typingMsg.copyBtn) {
      typingMsg.copyBtn.style.display = "inline-block";
    }
    recordMessage(answerText, "bot", typingMsg.time, false);
    setStatus("ready", "Ready");
  } catch (error) {
    const errText = `Unable to reach the server: ${error.message}`;
    typingMsg.row.classList.add("is-error");
    typingMsg.bubble.textContent = errText;
    recordMessage(errText, "bot", typingMsg.time, true);
    setStatus("error", "Offline");
  } finally {
    isSending = false;
    resizeInput();
    chat.scrollTop = chat.scrollHeight;
    input.focus();
  }
}

function resetChat() {
  if (isSending) return;

  saveCurrentChatIfNonEmpty();
  currentChat = createEmptyChat();
  sessionId = currentChat.id;

  clearChatDom();
  showWelcome();
  renderSidebar();
  setStatus("ready", "Ready");
  input.value = "";
  resizeInput();
  input.focus();
}

// Event Listeners
sendButton.addEventListener("click", () => sendMessage());

input.addEventListener("input", resizeInput);

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

newChatButton.addEventListener("click", resetChat);

suggestionChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const prompt = chip.getAttribute("data-prompt");
    if (prompt) sendMessage(prompt);
  });
});

// Initialize
initTheme();
resizeInput();
input.focus();

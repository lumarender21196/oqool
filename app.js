// app.js — state, actions and wiring
import { $, uid, toast, copyText, titleFrom, esc } from './js/util.js';
import { loadSettings, saveSettings, listChats, getChat, putChat, deleteChat, clearChats } from './js/store.js';
import { PRESETS, fromPreset, newModel, streamAnswer, testModel } from './js/providers.js';
import { renderEmpty, renderThread, renderComposer, updateCard, scrollToBottom } from './js/ui.js';
import { renderSettings, openModelSheet, renderDrawer } from './js/ui-settings.js';

const S = {
  settings: loadSettings(),
  chats: [],
  chat: null,
  view: 'chat',
  pending: [],
  draft: '',
  streaming: null,
  installPrompt: null,
  recog: null,
};

const MAX_IMAGE = 9 * 1024 * 1024;
const MAX_VIDEO = 18 * 1024 * 1024;

/* ---------------- helpers ---------------- */
const modelById = (id) => S.settings.models.find((m) => m.id === id);
const selectedModels = () => S.settings.selected.map(modelById).filter(Boolean);

function persist() {
  saveSettings(S.settings);
}

async function refreshChatList() {
  try {
    S.chats = await listChats();
  } catch (e) {
    console.warn('list failed', e);
  }
}

async function saveChat() {
  if (!S.chat || !S.chat.turns.length) return;
  S.chat.updatedAt = Date.now();
  try {
    await putChat(S.chat);
    await refreshChatList();
    renderDrawer(S, H);
  } catch (e) {
    console.warn('save failed', e);
  }
}

function newChat() {
  S.chat = { id: 'c_' + uid(), title: 'محادثة جديدة', createdAt: Date.now(), updatedAt: Date.now(), turns: [] };
  S.pending = [];
  S.draft = '';
  S.view = 'chat';
}

/* ---------------- render ---------------- */
function render() {
  const sub = $('#brand-sub');
  const n = S.settings.models.length;
  sub.textContent = n
    ? n === 1
      ? 'موديل واحد جاهز'
      : `${n} موديلات جاهزة · ${S.settings.selected.length} مختارة`
    : 'ضيف مفتاحك المجاني وابدأ';

  const screen = $('#screen');
  screen.innerHTML = '';
  const wrap = $('#composer-wrap');

  if (S.view === 'settings') {
    wrap.innerHTML = '';
    wrap.style.display = 'none';
    screen.appendChild(renderSettings(S, H));
    return;
  }
  wrap.style.display = '';
  if (!S.chat) newChat();

  if (!S.chat.turns.length) {
    screen.appendChild(renderEmpty(H));
  } else {
    screen.appendChild(renderThread(S.chat, H));
    requestAnimationFrame(() => scrollToBottom(true));
  }
  renderComposer(S, H);
}

/* ---------------- sending ---------------- */
function buildContext(uptoIndex) {
  const out = [];
  for (let i = 0; i <= uptoIndex; i++) {
    const t = S.chat.turns[i];
    if (t.role === 'user') {
      out.push({ role: 'user', text: t.text, attachments: t.attachments || [] });
    } else if (t.answers && t.answers.length) {
      const text = t.answers
        .filter((a) => a.text)
        .map((a) => (t.answers.length > 1 ? `${a.label}: ${a.text}` : a.text))
        .join('\n\n');
      if (text) out.push({ role: 'assistant', text });
    }
  }
  return out;
}

async function send() {
  const text = (S.draft || '').trim();
  if (!text && !S.pending.length) return;
  if (!S.settings.models.length) {
    toast('ضيف مفتاحك الأول');
    S.view = 'settings';
    render();
    return;
  }
  let picked = selectedModels();
  if (!picked.length) {
    S.settings.selected = [S.settings.models[0].id];
    persist();
    picked = selectedModels();
  }

  const hasVideo = S.pending.some((a) => a.kind === 'video');
  if (hasVideo && picked.some((m) => !m.video)) {
    toast('في موديل مختار مش بيشوف فيديو — هيشوف الصور بس', 3000);
  }

  const userTurn = {
    id: 't_' + uid(),
    role: 'user',
    text,
    attachments: S.pending.slice(),
    at: Date.now(),
  };
  const assistantTurn = {
    id: 't_' + uid(),
    role: 'assistant',
    at: Date.now(),
    answers: picked.map((m) => ({
      id: 'a_' + uid(),
      modelId: m.id,
      label: m.label,
      text: '',
      status: 'streaming',
      ms: 0,
      error: '',
    })),
  };

  S.chat.turns.push(userTurn, assistantTurn);
  if (S.chat.title === 'محادثة جديدة') S.chat.title = titleFrom(text || (S.pending[0]?.name ?? ''));
  S.pending = [];
  S.draft = '';
  S.streaming = { controller: new AbortController() };

  const userIndex = S.chat.turns.length - 2;
  const context = buildContext(userIndex);

  render();
  saveChat();

  const jobs = picked.map((model, i) => {
    const answer = assistantTurn.answers[i];
    return runOne(model, answer, context, S.streaming.controller.signal);
  });

  await Promise.allSettled(jobs);
  S.streaming = null;
  renderComposer(S, H);
  saveChat();
}

let rafPending = new Set();
function scheduleCardUpdate(answer) {
  if (rafPending.has(answer.id)) return;
  rafPending.add(answer.id);
  requestAnimationFrame(() => {
    rafPending.delete(answer.id);
    updateCard(answer);
    scrollToBottom();
  });
}

async function runOne(model, answer, context, signal) {
  const started = Date.now();
  try {
    await streamAnswer(model, context, {
      system: S.settings.system || '',
      signal,
      onDelta: (d) => {
        answer.text += d;
        scheduleCardUpdate(answer);
      },
    });
    answer.status = 'done';
    answer.ms = Date.now() - started;
    if (!answer.text) {
      answer.status = 'error';
      answer.error = 'الموديل رجّع رد فاضي. جرّب تاني.';
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      answer.status = 'done';
      answer.ms = Date.now() - started;
      answer.text += '\n\n_(اتوقف)_';
    } else {
      answer.status = 'error';
      answer.error = err.message || 'حصل خطأ في الاتصال';
    }
  }
  updateCard(answer);
  scrollToBottom();
}

async function regenerate(turn, ans) {
  const idx = S.chat.turns.indexOf(turn);
  if (idx < 1) return;
  const model = modelById(ans.modelId) || selectedModels()[0];
  if (!model) return;
  ans.text = '';
  ans.error = '';
  ans.status = 'streaming';
  ans.ms = 0;
  updateCard(ans);
  S.streaming = { controller: new AbortController() };
  renderComposer(S, H);
  const context = buildContext(idx - 1);
  await runOne(model, ans, context, S.streaming.controller.signal);
  S.streaming = null;
  renderComposer(S, H);
  saveChat();
}

/* ---------------- files ---------------- */
function kindOf(file) {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return 'file';
}

async function addFiles(files) {
  for (const f of files) {
    const kind = kindOf(f);
    if (kind === 'file') {
      toast('صور وفيديو بس في النسخة دي');
      continue;
    }
    const limit = kind === 'image' ? MAX_IMAGE : MAX_VIDEO;
    if (f.size > limit) {
      toast(kind === 'image' ? 'الصورة كبيرة (حد ٩ ميجا)' : 'الفيديو كبير (حد ١٨ ميجا)');
      continue;
    }
    S.pending.push({
      id: 'at_' + uid(),
      name: f.name || (kind === 'image' ? 'صورة' : 'فيديو'),
      mime: f.type || (kind === 'image' ? 'image/jpeg' : 'video/mp4'),
      kind,
      size: f.size,
      blob: f,
    });
  }
  renderComposer(S, H);
}

/* ---------------- voice ---------------- */
function toggleMic(btn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast('الصوت مش مدعوم في المتصفح ده');
    return;
  }
  if (S.recog) {
    S.recog.stop();
    S.recog = null;
    btn.classList.remove('rec');
    return;
  }
  const r = new SR();
  r.lang = 'ar-EG';
  r.interimResults = true;
  r.continuous = false;
  r.onresult = (e) => {
    let t = '';
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    S.draft = t;
    const input = $('#input');
    if (input) {
      input.value = t;
      input.style.height = Math.min(input.scrollHeight, 150) + 'px';
    }
  };
  r.onerror = () => {
    btn.classList.remove('rec');
    S.recog = null;
    toast('مش سامعك، جرّب تاني');
  };
  r.onend = () => {
    btn.classList.remove('rec');
    S.recog = null;
  };
  S.recog = r;
  btn.classList.add('rec');
  try {
    r.start();
  } catch {
    S.recog = null;
    btn.classList.remove('rec');
  }
}

/* ---------------- drawer / share ---------------- */
function openDrawer() {
  renderDrawer(S, H);
  $('#drawer').hidden = false;
  $('#drawer-backdrop').hidden = false;
}
function closeDrawer() {
  $('#drawer').hidden = true;
  $('#drawer-backdrop').hidden = true;
}

async function shareApp() {
  const url = location.origin + location.pathname;
  const data = { title: 'عقول', text: 'تطبيق دردشة عربي بيجمع أكتر من موديل ذكاء اصطناعي — بمفتاحك انت.', url };
  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch {}
  }
  const ok = await copyText(url);
  toast(ok ? 'اتنسخ اللينك' : url);
}

/* ---------------- handlers object ---------------- */
const H = {
  models: () => S.settings.models,
  modelsCount: () => S.settings.models.length,
  modelById,
  onSuggestion: (text) => {
    S.draft = text;
    renderComposer(S, H);
    $('#input')?.focus();
  },
  onSend: send,
  onStop: () => {
    if (S.streaming) {
      S.streaming.controller.abort();
      toast('اتوقف');
    }
  },
  onFiles: addFiles,
  onRemoveAttachment: (id) => {
    S.pending = S.pending.filter((a) => a.id !== id);
    renderComposer(S, H);
  },
  onMic: toggleMic,
  onCopy: async (text) => {
    const ok = await copyText(text);
    toast(ok ? 'اتنسخ' : 'مش قادر أنسخ');
  },
  onRegenerate: regenerate,
  onToggleModel: (id) => {
    const sel = S.settings.selected;
    const i = sel.indexOf(id);
    if (i >= 0) {
      if (sel.length === 1) {
        toast('لازم موديل واحد على الأقل');
        return;
      }
      sel.splice(i, 1);
    } else {
      if (sel.length >= 3) {
        toast('٣ موديلات في المرة كفاية');
        return;
      }
      sel.push(id);
    }
    persist();
    render();
  },
  onOpenSettings: () => {
    S.view = 'settings';
    render();
  },
  onBackToChat: () => {
    S.view = 'chat';
    render();
  },
  onAddModel: () => openModelSheet(S, H),
  onEditModel: (id) => {
    const m = modelById(id);
    if (m) openModelSheet(S, H, m);
  },
  onAddPreset: (presetId) => {
    const p = PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    const m = fromPreset(p);
    openModelSheet(S, H, { ...m, id: '' });
  },
  onTest: (m) => testModel(m),
  onSaveModel: (draft) => {
    const idx = S.settings.models.findIndex((m) => m.id === draft.id);
    if (idx >= 0) S.settings.models[idx] = draft;
    else {
      const m = { ...draft, id: 'm_' + uid() };
      S.settings.models.push(m);
      if (!S.settings.selected.length) S.settings.selected.push(m.id);
      draft.id = m.id;
    }
    if (!S.settings.selected.includes(draft.id)) S.settings.selected.push(draft.id);
    S.settings.selected = S.settings.selected.slice(0, 3);
    persist();
    toast('اتحفظ');
    render();
  },
  onDeleteModel: (id) => {
    S.settings.models = S.settings.models.filter((m) => m.id !== id);
    S.settings.selected = S.settings.selected.filter((x) => x !== id);
    if (!S.settings.selected.length && S.settings.models.length) {
      S.settings.selected = [S.settings.models[0].id];
    }
    persist();
    render();
  },
  onSystem: (text) => {
    S.settings.system = text;
    persist();
  },
  onClearChats: async () => {
    if (!confirm('تمسح كل المحادثات؟')) return;
    await clearChats();
    S.chats = [];
    newChat();
    render();
    toast('اتمسحت');
  },
  onWipe: async () => {
    if (!confirm('تمسح المفاتيح والمحادثات كلها؟')) return;
    await clearChats();
    localStorage.removeItem('oqool.settings.v1');
    S.settings = loadSettings();
    S.chats = [];
    newChat();
    render();
    toast('اتمسح كله');
  },
  onOpenChat: async (id) => {
    const c = await getChat(id);
    if (c) {
      S.chat = c;
      S.view = 'chat';
      closeDrawer();
      render();
    }
  },
  onDeleteChat: async (id) => {
    await deleteChat(id);
    await refreshChatList();
    if (S.chat && S.chat.id === id) newChat();
    renderDrawer(S, H);
    render();
  },
  onNewChat: () => {
    newChat();
    closeDrawer();
    render();
  },
};

/* ---------------- boot ---------------- */
async function boot() {
  $('#btn-menu').onclick = openDrawer;
  $('#btn-drawer-close').onclick = closeDrawer;
  $('#drawer-backdrop').onclick = closeDrawer;
  $('#btn-new').onclick = () => {
    newChat();
    render();
    toast('محادثة جديدة');
  };
  $('#btn-drawer-new').onclick = () => H.onNewChat();
  $('#btn-settings').onclick = () => {
    closeDrawer();
    H.onOpenSettings();
  };
  $('#btn-share').onclick = () => {
    closeDrawer();
    shareApp();
  };
  $('#btn-install').onclick = async () => {
    closeDrawer();
    if (S.installPrompt) {
      S.installPrompt.prompt();
      await S.installPrompt.userChoice;
      S.installPrompt = null;
    } else {
      toast('من قائمة المتصفح: «إضافة إلى الشاشة الرئيسية»', 3200);
    }
  };
  $('#brand').onclick = () => {
    if (S.view === 'settings') {
      S.view = 'chat';
      render();
    }
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    S.installPrompt = e;
  });

  await refreshChatList();
  if (S.chats.length) S.chat = await getChat(S.chats[0].id);
  if (!S.chat) newChat();
  if (!S.settings.selected.length && S.settings.models.length) {
    S.settings.selected = [S.settings.models[0].id];
    persist();
  }
  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', boot);

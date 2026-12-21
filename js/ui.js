// ui.js — chat surface: empty state, thread, answer cards, composer, picker
import { esc, fmtTime, colorFor, fmtSize } from './util.js';
import { mdToHtml } from './md.js';

const urlCache = new Map();
export function objUrl(att) {
  if (!att.blob) return '';
  if (!urlCache.has(att.id)) urlCache.set(att.id, URL.createObjectURL(att.blob));
  return urlCache.get(att.id);
}

const LOGO = `<svg viewBox="0 0 32 32"><circle cx="12" cy="13" r="7"/><circle cx="20" cy="13" r="7"/><circle cx="16" cy="21" r="7"/></svg>`;

export function renderEmpty(H) {
  const el = document.createElement('div');
  el.className = 'empty';
  const sugs = [
    ['اشرحلي حاجة صعبة', 'اشرحلي فكرة الـ blockchain كأني عنده ١٥ سنة'],
    ['اكتبلي حاجة', 'اكتبلي كابشن إنستجرام عن فيديو أنمي ملخص'],
    ['قارن بين موديلين', 'اسأل نفس السؤال لموديلين وشوف الفرق'],
    ['افهم فيديو', 'ارفع فيديو واسألني عنه'],
  ];
  el.innerHTML = `
    <div class="empty-mark">${LOGO}</div>
    <h1>إيه اللي في دماغك؟</h1>
    <p>${H.modelsCount() ? 'اختار موديل أو أكتر تحت، وابعت سؤالك.' : 'ابدأ بمفتاح مجاني من Google، وبعدها كل حاجة جاهزة.'}</p>
    ${H.modelsCount() ? '' : `<button class="btn primary" id="cta-key" style="max-width:280px;margin:0 auto">ضيف مفتاحك المجاني</button>`}
    <div class="chips">
      ${sugs
        .map(
          ([t, s]) => `<button class="chip-sug" data-sug="${esc(s)}"><b>${esc(t)}</b>${esc(s)}</button>`
        )
        .join('')}
    </div>
  `;
  el.querySelectorAll('[data-sug]').forEach((b) =>
    b.addEventListener('click', () => H.onSuggestion(b.dataset.sug))
  );
  const cta = el.querySelector('#cta-key');
  if (cta) cta.onclick = () => H.onOpenSettings();
  return el;
}

export function renderThread(chat, H) {
  const el = document.createElement('div');
  el.className = 'thread';
  el.id = 'thread';
  (chat.turns || []).forEach((turn) => {
    if (turn.role === 'user') {
      el.appendChild(userMessage(turn));
    } else {
      el.appendChild(assistantTurn(turn, H));
    }
  });
  return el;
}

function attachmentsHtml(atts = []) {
  if (!atts.length) return '';
  return `<div class="att">${atts
    .map((a) => {
      const src = objUrl(a);
      if (a.kind === 'image') return `<div class="att-thumb"><img src="${src}" alt="${esc(a.name)}"></div>`;
      if (a.kind === 'video')
        return `<div class="att-thumb"><video src="${src}" controls playsinline preload="metadata"></video><span>فيديو</span></div>`;
      return `<div class="att-thumb"><span>${esc(a.name)}</span></div>`;
    })
    .join('')}</div>`;
}

function userMessage(turn) {
  const el = document.createElement('div');
  el.className = 'msg msg-user';
  el.innerHTML = `<div class="bubble-user">${esc(turn.text || '')}${attachmentsHtml(turn.attachments)}</div>`;
  return el;
}

function assistantTurn(turn, H) {
  const wrap = document.createElement('div');
  wrap.className = 'msg msg-ai';
  const answers = turn.answers || [];
  const list = document.createElement('div');
  list.className = 'answers ' + (answers.length > 1 ? 'multi' : 'single');
  answers.forEach((a, i) => list.appendChild(answerCard(turn, a, i, H)));
  wrap.appendChild(list);
  return wrap;
}

export function answerCard(turn, ans, index, H) {
  const card = document.createElement('div');
  card.className = 'card' + (ans.status === 'error' ? ' is-error' : '');
  card.dataset.aid = ans.id;
  const model = H.modelById(ans.modelId);
  const dot = colorFor(index);
  const statusText =
    ans.status === 'streaming' ? 'بيكتب…' : ans.status === 'error' ? 'خطأ' : ans.ms ? `${(ans.ms / 1000).toFixed(1)}ث` : '';

  card.innerHTML = `
    <div class="card-head">
      <span class="dot ${dot}"></span>
      <span class="card-name">${esc(ans.label || model?.label || 'موديل')}</span>
      <span class="card-meta"><span class="status">${statusText}</span></span>
    </div>
    <div class="card-body">${
      ans.status === 'streaming' && !ans.text
        ? '<span class="typing"><i></i><i></i><i></i></span>'
        : ans.status === 'error'
        ? `<div class="err-text">${esc(ans.error || 'حصل خطأ')}</div>`
        : mdToHtml(ans.text || '')
    }</div>
    <div class="card-foot"></div>
  `;

  const foot = card.querySelector('.card-foot');
  if (ans.status === 'done' && ans.text) {
    foot.innerHTML = `
      <button class="mini" data-act="copy"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 011-1h9"/></svg>نسخ</button>
      <button class="mini" data-act="regen"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0113.7-5.7L20 8"/><path d="M20 4v4h-4"/><path d="M20 12a8 8 0 01-13.7 5.7L4 16"/><path d="M4 20v-4h4"/></svg>إعادة</button>
    `;
    foot.querySelector('[data-act=copy]').onclick = () => H.onCopy(ans.text);
    foot.querySelector('[data-act=regen]').onclick = () => H.onRegenerate(turn, ans);
  }
  return card;
}

/** Patch one card in place while streaming (cheap, keeps scroll stable). */
export function updateCard(answer) {
  const card = document.querySelector(`[data-aid="${answer.id}"]`);
  if (!card) return;
  const body = card.querySelector('.card-body');
  const status = card.querySelector('.status');
  card.classList.toggle('is-error', answer.status === 'error');
  if (answer.status === 'error') {
    body.innerHTML = `<div class="err-text">${esc(answer.error || 'حصل خطأ')}</div>`;
    status.textContent = 'خطأ';
  } else if (answer.status === 'streaming') {
    if (answer.text) body.innerHTML = mdToHtml(answer.text);
    else body.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    status.textContent = 'بيكتب…';
  } else {
    body.innerHTML = mdToHtml(answer.text || '');
    status.textContent = answer.ms ? `${(answer.ms / 1000).toFixed(1)}ث` : '';
    const foot = card.querySelector('.card-foot');
    if (foot && !foot.childElementCount && answer.text) {
      foot.innerHTML = `<button class="mini" data-act="copy"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 011-1h9"/></svg>نسخ</button>`;
    }
  }
}

export function renderComposer(state, H) {
  const wrap = document.getElementById('composer-wrap');
  wrap.innerHTML = '';

  // model chips
  const picker = document.createElement('div');
  picker.className = 'picker';
  const models = H.models();
  if (!models.length) {
    picker.innerHTML = `<button class="mchip add" data-act="settings">+ ضيف موديل</button>`;
  } else {
    models.forEach((m) => {
      const on = state.settings.selected.includes(m.id);
      const b = document.createElement('button');
      b.className = 'mchip' + (on ? ' on' : '');
      b.dataset.model = m.id;
      b.innerHTML = `<span class="dot ${colorFor(models.indexOf(m))}"></span>${esc(m.label)}`;
      b.onclick = () => H.onToggleModel(m.id);
      picker.appendChild(b);
    });
    const add = document.createElement('button');
    add.className = 'mchip add';
    add.dataset.act = 'settings';
    add.textContent = '+ موديل';
    add.onclick = () => H.onOpenSettings();
    picker.appendChild(add);
  }
  wrap.appendChild(picker);

  const selCount = state.settings.selected.length;
  if (selCount > 1) {
    const hint = document.createElement('div');
    hint.className = 'compare-hint';
    hint.textContent =
      selCount === 2
        ? 'مقارنة بين موديلين — كل واحد هيرد لوحده'
        : 'مقارنة بين ٣ موديلات — كل واحد هيرد لوحده';
    wrap.appendChild(hint);
  }

  // pending attachments
  if (state.pending.length) {
    const atts = document.createElement('div');
    atts.className = 'attachments';
    state.pending.forEach((a) => {
      const d = document.createElement('div');
      d.className = 'att-item';
      const src = objUrl(a);
      d.innerHTML =
        (a.kind === 'image'
          ? `<img src="${src}" alt="">`
          : a.kind === 'video'
          ? `<video src="${src}" muted playsinline></video>`
          : '') + `<div class="nm">${esc(a.name)}</div><button class="x" aria-label="حذف">×</button>`;
      d.querySelector('.x').onclick = () => H.onRemoveAttachment(a.id);
      atts.appendChild(d);
    });
    wrap.appendChild(atts);
  }

  const comp = document.createElement('div');
  comp.className = 'composer';
  comp.innerHTML = `
    <button class="c-btn" id="btn-attach" aria-label="أرفق صورة أو فيديو">
      <svg viewBox="0 0 24 24"><path d="M20 11.5l-7.8 7.8a4.5 4.5 0 01-6.4-6.4l7.6-7.6a3 3 0 014.3 4.3l-7.6 7.6a1.5 1.5 0 01-2.1-2.1l7-7"/></svg>
    </button>
    <textarea id="input" rows="1" placeholder="اكتب رسالتك…" enterkeyhint="send"></textarea>
    <button class="c-btn" id="btn-mic" aria-label="قول بصوتك">
      <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>
    </button>
    ${
      state.streaming
        ? `<button class="c-btn send" id="btn-stop" aria-label="وقف"><svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/></svg></button>`
        : `<button class="c-btn send" id="btn-send" aria-label="إرسال"><svg viewBox="0 0 24 24"><path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" stroke-width="2.1"/></svg></button>`
    }
    <input type="file" id="file" accept="image/*,video/*" multiple hidden>
  `;
  wrap.appendChild(comp);

  const input = comp.querySelector('#input');
  input.value = state.draft || '';
  input.addEventListener('input', () => {
    state.draft = input.value;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 150) + 'px';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 720) {
      e.preventDefault();
      H.onSend();
    }
  });
  input.style.height = Math.min(input.scrollHeight || 24, 150) + 'px';

  comp.querySelector('#btn-attach').onclick = () => comp.querySelector('#file').click();
  comp.querySelector('#file').onchange = (e) => {
    H.onFiles(Array.from(e.target.files || []));
    e.target.value = '';
  };
  comp.querySelector('#btn-mic').onclick = () => H.onMic(comp.querySelector('#btn-mic'));
  const send = comp.querySelector('#btn-send');
  if (send) send.onclick = () => H.onSend();
  const stop = comp.querySelector('#btn-stop');
  if (stop) stop.onclick = () => H.onStop();

  return { input };
}

export function scrollToBottom(force = false) {
  const t = document.getElementById('thread');
  if (!t) return;
  const near = t.scrollHeight - t.scrollTop - t.clientHeight < 220;
  if (force || near) t.scrollTop = t.scrollHeight;
}

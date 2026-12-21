// ui-settings.js — settings page, add/edit model sheet, conversations drawer
import { esc, fmtSize, colorFor } from './util.js';
import { PRESETS } from './providers.js';

export function renderSettings(S, H) {
  const page = document.createElement('div');
  page.className = 'page';
  const models = S.settings.models;

  page.innerHTML = `
    <div class="page-head">
      <button class="icon-btn" id="back" aria-label="رجوع">
        <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div>
        <h2>الإعدادات</h2>
        <p>مفاتيحك وموديلاتك على جهازك بس</p>
      </div>
    </div>

    <div class="sec">
      <p class="sec-title">الموديلات بتاعتك · ${models.length}</p>
      <div class="panel" id="model-list"></div>
      <div style="display:flex;gap:8px;margin-top:10px">
        <button class="btn primary" id="add-model">
          <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg>
          ضيف موديل
        </button>
      </div>
    </div>

    <div class="sec">
      <p class="sec-title">جرّب بسرعة</p>
      <div class="panel" id="preset-list"></div>
    </div>

    <div class="sec">
      <p class="sec-title">إزاي تجيب مفتاح مجاني</p>
      <div class="panel" style="padding:14px">
        <ol class="steps">
          <li>افتح <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> من متصفح الموبايل.</li>
          <li>سجّل دخول بحساب Google بتاعك (مجاني، مفيش كارت).</li>
          <li>اضغط <code>Create API key</code> وانسخ المفتاح اللي هيظهر.</li>
          <li>ارجع هنا، اضغط «ضيف موديل»، اختار Gemini، والصق المفتاح.</li>
        </ol>
        <div class="note" style="margin-top:12px">
          <b>مهم:</b> المفتاح بيتخزن في متصفحك انت بس، ومش بيتبعت لأي سيرفر غير الشركة اللي بتدي الموديل.
        </div>
      </div>
    </div>

    <div class="sec">
      <p class="sec-title">إعدادات عامة</p>
      <div class="panel">
        <div class="row">
          <div class="row-main">
            <div class="row-title">تعليمات للموديل</div>
            <div class="row-sub">تتقال لكل موديل قبل أي رسالة</div>
          </div>
        </div>
        <div style="padding:0 14px 14px">
          <textarea id="system" rows="3" placeholder="مثال: رد بالمصري، وباختصار."
            style="width:100%;padding:12px;border-radius:14px;background:#151c22;border:1px solid rgba(255,255,255,.075);color:#e9eff5;resize:vertical">${esc(
              S.settings.system || ''
            )}</textarea>
        </div>
      </div>
    </div>

    <div class="sec">
      <p class="sec-title">بياناتك</p>
      <div class="panel">
        <div class="row">
          <div class="row-main">
            <div class="row-title">امسح المحادثات</div>
            <div class="row-sub">${S.chats.length} محادثة محفوظة على الجهاز</div>
          </div>
          <button class="btn sm danger" id="clear-chats">مسح</button>
        </div>
        <div class="row">
          <div class="row-main">
            <div class="row-title">امسح كل حاجة</div>
            <div class="row-sub">المفاتيح والمحادثات</div>
          </div>
          <button class="btn sm danger" id="wipe">مسح الكل</button>
        </div>
      </div>
    </div>

    <p style="text-align:center;color:#66727f;font-size:11px;margin-top:8px">
      عقول · تطبيق ويب شغال من المتصفح · مفيش سيرفر بيشوف رسايلك
    </p>
  `;

  page.querySelector('#back').onclick = () => H.onBackToChat();
  page.querySelector('#add-model').onclick = () => H.onAddModel();
  page.querySelector('#clear-chats').onclick = () => H.onClearChats();
  page.querySelector('#wipe').onclick = () => H.onWipe();
  const sys = page.querySelector('#system');
  sys.onchange = () => H.onSystem(sys.value);

  // your models
  const list = page.querySelector('#model-list');
  if (!models.length) {
    list.innerHTML = `<div class="row"><div class="row-main"><div class="row-title">مفيش موديلات لسه</div><div class="row-sub">اضغط «ضيف موديل» تحت</div></div></div>`;
  } else {
    models.forEach((m, i) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `
        <span class="dot ${colorFor(i)}" style="margin-inline-start:2px"></span>
        <div class="row-main">
          <div class="row-title">${esc(m.label)}</div>
          <div class="row-sub" dir="ltr" style="text-align:right">${esc(m.model)}</div>
        </div>
        <div class="row-end">
          <span class="pill ${m.key ? 'ok' : 'no'}">${m.key ? 'مفتاح' : 'بدون'}</span>
          <button class="mini" data-edit="${m.id}">تعديل</button>
        </div>
      `;
      row.querySelector('[data-edit]').onclick = () => H.onEditModel(m.id);
      list.appendChild(row);
    });
  }

  // presets quick add
  const presets = page.querySelector('#preset-list');
  PRESETS.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `
      <div class="row-main">
        <div class="row-title">${esc(p.label)}</div>
        <div class="row-sub">${esc(p.tag)}</div>
      </div>
      <button class="btn sm" data-preset="${p.id}">إضافة</button>
    `;
    row.querySelector('[data-preset]').onclick = () => H.onAddPreset(p.id);
    presets.appendChild(row);
  });

  return page;
}

export function openModelSheet(S, H, existing) {
  const isEdit = !!existing;
  const m = existing
    ? { ...existing }
    : {
        id: '',
        label: '',
        kind: 'gemini',
        base: 'https://generativelanguage.googleapis.com',
        model: 'gemini-3.5-flash-lite',
        key: '',
        preset: '',
        vision: true,
        video: true,
      };

  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.innerHTML = `
    <div class="sheet-card">
      <h3>${isEdit ? 'تعديل الموديل' : 'ضيف موديل'}</h3>
      <p class="sub">كل موديل بمفتاحه. تقدر تضيف كذا واحد وتقارن بينهم.</p>

      ${
        isEdit
          ? ''
          : `<div class="field">
        <label>جاهز من القائمة</label>
        <select id="preset">
          <option value="">— اختار موديل جاهز —</option>
          ${PRESETS.map((p) => `<option value="${p.id}">${esc(p.label)} · ${esc(p.tag)}</option>`).join('')}
          <option value="custom">موديل مخصص (OpenAI-compatible)</option>
        </select>
      </div>`
      }

      <div class="field">
        <label>الاسم اللي هيظهر في الشات</label>
        <input id="f-label" value="${esc(m.label)}" placeholder="مثال: Gemini السريع">
      </div>

      <div class="two">
        <div class="field">
          <label>النوع</label>
          <select id="f-kind">
            <option value="gemini" ${m.kind === 'gemini' ? 'selected' : ''}>Google Gemini</option>
            <option value="openai" ${m.kind === 'openai' ? 'selected' : ''}>OpenAI-compatible</option>
          </select>
        </div>
        <div class="field">
          <label>اسم الموديل</label>
          <input id="f-model" dir="ltr" value="${esc(m.model)}" placeholder="gemini-3.5-flash-lite">
        </div>
      </div>

      <div class="field">
        <label>عنوان الـAPI (Base URL)</label>
        <input id="f-base" dir="ltr" value="${esc(m.base)}" placeholder="https://api.groq.com/openai/v1">
      </div>

      <div class="field">
        <label>المفتاح</label>
        <input id="f-key" dir="ltr" type="password" value="${esc(m.key)}" placeholder="الصق المفتاح هنا">
        <div class="help">بيتخزن في متصفحك بس. <a href="#" id="get-key">من فين أجيب مفتاح؟</a></div>
      </div>

      <div class="sheet-actions">
        <button class="btn primary" id="save">حفظ</button>
        ${isEdit ? `<button class="btn danger" id="del" style="max-width:110px">حذف</button>` : ''}
        <button class="btn ghost" id="cancel" style="max-width:110px">إلغاء</button>
      </div>
      <div id="test-out" class="note" style="margin-top:12px;display:none"></div>
    </div>
  `;
  document.body.appendChild(sheet);

  const $ = (s) => sheet.querySelector(s);
  const presetSel = $('#preset');
  if (presetSel) {
    presetSel.onchange = () => {
      const p = PRESETS.find((x) => x.id === presetSel.value);
      if (p) {
        $('#f-label').value = p.label;
        $('#f-kind').value = p.kind;
        $('#f-model').value = p.model;
        $('#f-base').value = p.base;
        $('#f-key').focus();
      }
    };
  }
  $('#f-kind').onchange = () => {
    const kind = $('#f-kind').value;
    if (kind === 'openai' && $('#f-base').value.includes('googleapis')) {
      $('#f-base').value = 'https://api.groq.com/openai/v1';
      $('#f-model').value = 'llama-3.3-70b-versatile';
    }
    if (kind === 'gemini' && !$('#f-base').value.includes('googleapis')) {
      $('#f-base').value = 'https://generativelanguage.googleapis.com';
      $('#f-model').value = 'gemini-3.5-flash-lite';
    }
  };
  $('#get-key').onclick = (e) => {
    e.preventDefault();
    const kind = $('#f-kind').value;
    const url = kind === 'gemini' ? 'https://aistudio.google.com/apikey' : 'https://console.groq.com/keys';
    window.open(url, '_blank', 'noopener');
  };
  $('#cancel').onclick = () => sheet.remove();
  sheet.onclick = (e) => {
    if (e.target === sheet) sheet.remove();
  };
  if ($('#del')) {
    $('#del').onclick = () => {
      sheet.remove();
      H.onDeleteModel(m.id);
    };
  }
  $('#save').onclick = () => {
    const out = $('#test-out');
    const draft = {
      ...m,
      label: $('#f-label').value.trim() || $('#f-model').value.trim() || 'موديل',
      kind: $('#f-kind').value,
      base: $('#f-base').value.trim().replace(/\/$/, ''),
      model: $('#f-model').value.trim(),
      key: $('#f-key').value.trim(),
      vision: $('#f-kind').value === 'gemini',
      video: $('#f-kind').value === 'gemini',
    };
    if (!draft.key) {
      out.style.display = 'block';
      out.textContent = 'لازم تحط المفتاح الأول.';
      return;
    }
    const btn = $('#save');
    btn.textContent = 'بجرّب…';
    btn.disabled = true;
    H.onTest(draft)
      .then(() => {
        out.style.display = 'block';
        out.textContent = 'المفتاح شغال ✓';
        H.onSaveModel(draft);
        setTimeout(() => sheet.remove(), 450);
      })
      .catch((err) => {
        out.style.display = 'block';
        out.textContent = 'المفتاح مش راضي يشتغل: ' + (err.message || err);
      })
      .finally(() => {
        btn.textContent = 'حفظ';
        btn.disabled = false;
      });
  };
}

export function renderDrawer(S, H) {
  const list = document.getElementById('drawer-list');
  if (!list) return;
  list.innerHTML = '';
  if (!S.chats.length) {
    list.innerHTML = `<div class="drawer-empty">مفيش محادثات محفوظة</div>`;
    return;
  }
  S.chats.forEach((c) => {
    const row = document.createElement('div');
    row.className = 'drawer-conv' + (S.chat && c.id === S.chat.id ? ' on' : '');
    row.innerHTML = `<span class="t">${esc(c.title || 'محادثة')}</span><button class="del" aria-label="حذف">×</button>`;
    row.onclick = (e) => {
      if (e.target.classList.contains('del')) return;
      H.onOpenChat(c.id);
    };
    row.querySelector('.del').onclick = (e) => {
      e.stopPropagation();
      H.onDeleteChat(c.id);
    };
    list.appendChild(row);
  });
}

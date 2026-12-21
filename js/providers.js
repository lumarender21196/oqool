// providers.js — one interface, many models. Gemini native + any OpenAI-compatible API.
import { blobToBase64 } from './util.js';

export const PRESETS = [
  {
    id: 'gemini-3-5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    kind: 'gemini',
    base: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3.5-flash-lite',
    tag: 'مجاني · الأسرع',
    vision: true,
    video: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyNote: 'مفتاح مجاني من Google AI Studio',
  },
  {
    id: 'gemini-3-5-flash',
    label: 'Gemini 3.5 Flash',
    kind: 'gemini',
    base: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3.5-flash',
    tag: 'مجاني · أذكى',
    vision: true,
    video: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyNote: 'نفس مفتاح Google AI Studio',
  },
  {
    id: 'gemini-3-8-flash',
    label: 'Gemini 3.8 Flash',
    kind: 'gemini',
    base: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3.8-flash',
    tag: 'مجاني · الأقوى',
    vision: true,
    video: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyNote: 'نفس مفتاح Google AI Studio',
  },
  {
    id: 'groq-llama',
    label: 'Groq · Llama',
    kind: 'openai',
    base: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    tag: 'مجاني · سريع جدًا',
    vision: false,
    video: false,
    keyUrl: 'https://console.groq.com/keys',
    keyNote: 'مفتاح مجاني من Groq',
  },
  {
    id: 'openrouter-free',
    label: 'OpenRouter · مجاني',
    kind: 'openai',
    base: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    tag: 'موديلات مجانية كتير',
    vision: false,
    video: false,
    keyUrl: 'https://openrouter.ai/keys',
    keyNote: 'مفتاح مجاني من OpenRouter',
  },
  {
    id: 'cerebras-llama',
    label: 'Cerebras · Llama',
    kind: 'openai',
    base: 'https://api.cerebras.ai/v1',
    model: 'llama-3.3-70b',
    tag: 'مجاني · سريع',
    vision: false,
    video: false,
    keyUrl: 'https://cloud.cerebras.ai/',
    keyNote: 'مفتاح مجاني من Cerebras',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    kind: 'openai',
    base: 'https://api.mistral.ai/v1',
    model: 'mistral-large-latest',
    tag: 'طبقة تجريبية مجانية',
    vision: false,
    video: false,
    keyUrl: 'https://console.mistral.ai/api-keys',
    keyNote: 'مفتاح من Mistral',
  },
];

export function newModel(over = {}) {
  return {
    id: 'm_' + Math.random().toString(36).slice(2, 9),
    label: '',
    kind: 'gemini',
    base: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3.5-flash-lite',
    key: '',
    preset: '',
    vision: true,
    video: true,
    ...over,
  };
}

export function fromPreset(p, key = '') {
  return newModel({
    label: p.label,
    kind: p.kind,
    base: p.base,
    model: p.model,
    key,
    preset: p.id,
    vision: !!p.vision,
    video: !!p.video,
  });
}

/* ---------- message conversion ---------- */

async function geminiContents(messages) {
  const out = [];
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  for (let idx = 0; idx < messages.length; idx++) {
    const m = messages[idx];
    const parts = [];
    const media = (m.attachments || []).filter((a) => a.kind === 'image' || a.kind === 'video');
    if (idx === lastUser && media.length) {
      for (const a of media.slice(0, 3)) {
        try {
          const data = await blobToBase64(a.blob);
          parts.push({ inline_data: { mime_type: a.mime || 'application/octet-stream', data } });
        } catch (e) {
          console.warn('attachment read failed', e);
        }
      }
    }
    if (m.text) parts.push({ text: m.text });
    if (!parts.length) continue;
    out.push({ role: m.role === 'assistant' ? 'model' : 'user', parts });
  }
  return out;
}

async function openaiMessages(messages) {
  const out = [];
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  for (let idx = 0; idx < messages.length; idx++) {
    const m = messages[idx];
    const imgs = (m.attachments || []).filter((a) => a.kind === 'image');
    if (idx === lastUser && imgs.length) {
      const content = [];
      if (m.text) content.push({ type: 'text', text: m.text });
      for (const a of imgs.slice(0, 3)) {
        const b64 = await blobToBase64(a.blob);
        content.push({ type: 'image_url', image_url: { url: `data:${a.mime};base64,${b64}` } });
      }
      out.push({ role: m.role, content });
    } else if (m.text) {
      out.push({ role: m.role, content: m.text });
    }
  }
  return out;
}

/* ---------- SSE reader ---------- */

async function readSSE(resp, onEvent) {
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        onEvent(JSON.parse(payload));
      } catch {
        /* partial json, ignore */
      }
    }
  }
}

function friendlyError(status, body, model) {
  let msg = '';
  try {
    const j = JSON.parse(body);
    msg = j.error?.message || j.message || '';
  } catch {
    msg = (body || '').slice(0, 160);
  }
  if (status === 400 && /API key not valid|API_KEY_INVALID|invalid_api_key/i.test(msg)) {
    return 'المفتاح مش صح. راجع المفتاح في الإعدادات.';
  }
  if (status === 401 || status === 403) {
    return 'المفتاح مرفوض أو مش عنده صلاحية للموديل ده.';
  }
  if (status === 429) {
    return 'وصلت حد الاستخدام المجاني دلوقتي. استنى شوية أو جرّب موديل تاني.';
  }
  if (status === 404) {
    return 'الموديل ده مش متاح لحسابك. جرّب اسم موديل تاني من الإعدادات.';
  }
  if (status === 503) {
    return 'الموديل مشغول عند الشركة دلوقتي. جرّب تاني أو موديل تاني.';
  }
  return msg ? `${msg}` : `حصل خطأ (${status}).`;
}

/* ---------- public API ---------- */

/**
 * Stream one answer.
 * @returns {Promise<string>} full text
 */
export async function streamAnswer(model, messages, { system = '', onDelta, signal } = {}) {
  if (!model.key) throw new Error('مفيش مفتاح للموديل ده. ضيفه من الإعدادات.');
  let full = '';
  const push = (t) => {
    if (!t) return;
    full += t;
    onDelta && onDelta(t);
  };

  if (model.kind === 'gemini') {
    const contents = await geminiContents(messages);
    const body = {
      contents,
      generationConfig: { temperature: 0.8, maxOutputTokens: 8192 },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const url =
      `${model.base.replace(/\/$/, '')}/v1beta/models/${encodeURIComponent(model.model)}:streamGenerateContent` +
      `?alt=sse&key=${encodeURIComponent(model.key)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(friendlyError(resp.status, text, model));
    }
    await readSSE(resp, (obj) => {
      const cand = obj.candidates && obj.candidates[0];
      if (!cand) return;
      const parts = cand.content?.parts || [];
      for (const p of parts) {
        if (p.thought) continue;
        if (typeof p.text === 'string') push(p.text);
      }
    });
    return full;
  }

  // OpenAI-compatible
  const msgs = await openaiMessages(messages);
  if (system) msgs.unshift({ role: 'system', content: system });
  const url = `${model.base.replace(/\/$/, '')}/chat/completions`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${model.key}`,
    },
    body: JSON.stringify({
      model: model.model,
      messages: msgs,
      stream: true,
      temperature: 0.8,
    }),
    signal,
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(friendlyError(resp.status, text, model));
  }
  await readSSE(resp, (obj) => {
    const d = obj.choices && obj.choices[0];
    if (!d) return;
    const t = d.delta?.content ?? d.message?.content ?? '';
    if (typeof t === 'string') push(t);
  });
  return full;
}

/** Quick key check — one tiny non-streaming request. */
export async function testModel(model) {
  if (model.kind === 'gemini') {
    const url = `${model.base.replace(/\/$/, '')}/v1beta/models/${encodeURIComponent(model.model)}:generateContent?key=${encodeURIComponent(model.key)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'قول تمام' }] }],
        generationConfig: { maxOutputTokens: 32 },
      }),
    });
    if (!resp.ok) throw new Error(friendlyError(resp.status, await resp.text(), model));
    return true;
  }
  const resp = await fetch(`${model.base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${model.key}` },
    body: JSON.stringify({
      model: model.model,
      messages: [{ role: 'user', content: 'say ok' }],
      max_tokens: 8,
      stream: false,
    }),
  });
  if (!resp.ok) throw new Error(friendlyError(resp.status, await resp.text(), model));
  return true;
}

/** List model ids from an OpenAI-compatible provider (helps pick a valid name). */
export async function listModels(model) {
  const base = model.base.replace(/\/$/, '');
  if (model.kind === 'gemini') {
    const resp = await fetch(`${base}/v1beta/models?key=${encodeURIComponent(model.key)}&pageSize=200`);
    if (!resp.ok) throw new Error(friendlyError(resp.status, await resp.text(), model));
    const j = await resp.json();
    return (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''));
  }
  const resp = await fetch(`${base}/models`, {
    headers: { authorization: `Bearer ${model.key}` },
  });
  if (!resp.ok) throw new Error(friendlyError(resp.status, await resp.text(), model));
  const j = await resp.json();
  return (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean);
}

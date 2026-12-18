import { createClient } from "npm:@supabase/supabase-js@2";

// Telegram sends this value in X-Telegram-Bot-Api-Secret-Token (set via setWebhook secret_token).
// All secrets come from Supabase Edge Function secrets, never from the code.
const WEBHOOK_SECRET = Deno.env.get("TG_WEBHOOK_SECRET") ?? "";
const BOT_TOKEN = Deno.env.get("TG_BOT_TOKEN") ?? "";
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MODELS = [Deno.env.get("GEMINI_MODEL") || "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest"].filter(Boolean);
const CHUNK = 10;

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// deno-lint-ignore no-explicit-any
type Item = { [k: string]: any };

/* ---------------- channel post parser (posts -> words) ---------------- */
function parsePosts(text: string): Item[] {
  const out: Item[] = [];
  let ch: number | null = null, topic: string | null = null, tagCh: number | null = null;
  let cur: Item | null = null, pending: string | null = null;
  const push = () => { if (cur && cur.pl && cur.ua) out.push(cur); cur = null; pending = null; };
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.replace(/\*\*|\|\||__/g, "").trim();
    if (!l) continue;
    let m = l.match(/Rozdzia[łl]\s*(\d+)\s*[·•:—–-]?\s*(.*)$/i);
    if (m && !/^#/.test(l)) { push(); ch = +m[1]; topic = m[2].trim() || null; continue; }
    if (/^#/.test(l)) { const t = l.match(/#rozdzia[łl]_?(\d+)/i); if (t) tagCh = +t[1]; continue; }
    m = l.match(/^(?:(?:\d️?⃣)+|\u{1F51F}|\d{1,3}[.)])\s*(.+)$/u);
    if (m) {
      push();
      let h = m[1].trim(), gram = "";
      const pr = h.match(/\[([^\]]+)\]/);
      if (pr) { h = h.replace(pr[0], " ").trim(); gram = "[" + pr[1] + "]"; }
      const g = h.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
      if (g) { h = g[1].trim(); gram = (gram ? gram + " " : "") + g[2].trim(); }
      cur = { pl: h.replace(/\s+/g, " "), gram, ua: "", lit: "", ex: "", exUa: "", ch, topic };
      continue;
    }
    if (!cur) continue;
    const c: Item = cur;
    const set = (k: string, v: string) => { if (k === "ua") c.ua = (c.ua ? c.ua + "; " : "") + v; else c[k] = v; };
    let k: string | null = null, v = "";
    if (/^дослівно\s*:/i.test(l)) { k = "lit"; v = l.replace(/^дослівно\s*:\s*/i, ""); }
    else if (/^=/.test(l)) { k = "ua"; v = l.replace(/^=\s*/, ""); }
    else if (/^💬/u.test(l)) { k = "ex"; v = l.replace(/^💬\s*/u, ""); }
    else if (/^(→|->)/.test(l)) { k = "exUa"; v = l.replace(/^(→|->)\s*/, ""); }
    if (k) { if (v) { set(k, v); pending = null; } else pending = k; continue; }
    if (pending) { set(pending, l); pending = null; }
  }
  push();
  return out.map((w) => {
    w.ch = w.ch || tagCh || 1;
    w.type = w.lit ? "idiom" : (w.topic && /слова|słowa/i.test(w.topic)) ? "word" : (w.pl.split(" ").length > 2 ? "idiom" : "word");
    w.topic = w.topic || "";
    return w;
  });
}

/* ---------------- helpers ---------------- */
async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error("tg", method, JSON.stringify(j).slice(0, 300));
  return j;
}
const say = (chat: number, text: string, extra: Record<string, unknown> = {}) =>
  tg("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

async function getSetting(key: string) {
  const { data } = await sb.from("bot_settings").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}
async function setSetting(key: string, value: unknown) {
  await sb.from("bot_settings").upsert({ key, value, updated_at: new Date().toISOString() });
}

const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const keycap = (n: number) => n === 10 ? "🔟" : String(n).split("").map((d) => d + "️⃣").join("");

function buildPost(ch: number, topic: string, items: Item[]): string {
  const allIdioms = items.every((i) => i.type === "idiom"), noIdioms = items.every((i) => i.type !== "idiom");
  const tags = allIdioms ? "#idiomy" : noIdioms ? "#słowa" : "#słowa #idiomy";
  const out = [`📚 Rozdział ${ch} · ${esc(topic || "Слова")}`, ""];
  items.forEach((w, i) => {
    out.push(`${keycap(i + 1)} <b>${esc(w.pl)}</b>${w.gram ? ` (${esc(w.gram)})` : ""}`);
    if (w.lit) out.push(`дослівно: ${esc(w.lit)}`);
    out.push(`= <tg-spoiler>${esc(w.ua)}</tg-spoiler>`);
    if (w.ex) {
      out.push(`💬 ${esc(w.ex)}`);
      if (w.exUa) out.push(`→ <tg-spoiler>${esc(w.exUa)}</tg-spoiler>`);
    }
    out.push("");
  });
  out.push(`#rozdział${ch} ${tags} #B2`);
  return out.join("\n");
}

/* ---------------- Gemini ---------------- */
const PROMPT = `You are a Polish→Ukrainian lexicographer preparing vocabulary cards for B2 learners of Polish whose native language is Ukrainian.
Input: a numbered list of Polish words or fixed expressions, possibly with typos or missing Polish diacritics.
Return exactly one item per input line, in the same order. Fields:
- pl: corrected dictionary form with correct Polish diacritics. Verbs in the infinitive, nouns in nominative singular (plural only for pluralia tantum or when the input is clearly a plural like "walory"), adjectives in masculine singular, expressions in their standard dictionary form. No parentheses.
- gram: very short grammar label with Polish abbreviations, NO parentheses. Nouns: "m", "ż", "n" (add "l.mn." for plural forms). Verbs: "ndk" or "dk", optionally the aspect pair like "dk: zrobić", and government like "+ N. czym?" or "od + D.". Adjectives "przym.", adverbs "przysł.", prepositions like "+ D.". Add "książk." or "pot." for register when relevant. Separate parts with "; ". For idioms usually "".
- ua: natural Ukrainian translation, 1–3 variants separated by commas. Use proper Ukrainian vocabulary, never Russian. For idioms prefer the closest real Ukrainian idiom, otherwise the meaning.
- lit: only for idioms — a literal word-for-word Ukrainian translation; "" for single words.
- ex: one natural Polish example sentence (6–12 words, B2 level, everyday context) using the word in a grammatically correct form.
- exUa: Ukrainian translation of ex.
- type: "idiom" for multi-word fixed expressions or phraseologisms, otherwise "word".
- note: if you corrected the spelling, or the input is not a real word or is ambiguous, a short note in Ukrainian (e.g. "dotklliwo → dotkliwie: такого слова немає, ймовірно мався на увазі прислівник"); otherwise "".
- topic (top level): "Слова" if most items are single words; otherwise a short Ukrainian topic name of 2–4 words that describes the expressions.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    topic: { type: "STRING" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          pl: { type: "STRING" }, gram: { type: "STRING" }, ua: { type: "STRING" }, lit: { type: "STRING" },
          ex: { type: "STRING" }, exUa: { type: "STRING" }, type: { type: "STRING", enum: ["word", "idiom"] },
          note: { type: "STRING" },
        },
        required: ["pl", "gram", "ua", "lit", "ex", "exUa", "type", "note"],
      },
    },
  },
  required: ["topic", "items"],
};

class GeminiError extends Error { constructor(public code: number, msg: string) { super(msg); } }

async function generate(words: string[]): Promise<{ topic: string; items: Item[] }> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: PROMPT }] },
    contents: [{ role: "user", parts: [{ text: words.map((w, i) => `${i + 1}. ${w}`).join("\n") }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.4 },
  });
  let last: GeminiError | null = null;
  for (const model of [...new Set(MODELS)]) {
    const t0 = Date.now();
    console.log("gemini start", model, words.length);
    let r: Response;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": GEMINI_KEY }, body,
        signal: AbortSignal.timeout(25000),
      });
    } catch (e) {
      console.error("gemini fetch failed", model, String(e));
      last = new GeminiError(504, "timeout"); continue;
    }
    console.log("gemini status", model, r.status, Date.now() - t0, "ms");
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      console.error("gemini error", model, r.status, JSON.stringify(j).slice(0, 400));
      const err = new GeminiError(r.status, j?.error?.message ?? `HTTP ${r.status}`);
      // busy / unavailable / missing model: try the next one
      if ([404, 429, 500, 503].includes(r.status)) { last = err; continue; }
      throw err;
    }
    const text = (j?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    const parsed = JSON.parse(text);
    const clean = (s: unknown) => String(s ?? "").replace(/[()]/g, "").replace(/\s+/g, " ").trim();
    parsed.items = (parsed.items ?? []).map((w: Item) => ({
      pl: clean(w.pl), gram: clean(w.gram), ua: String(w.ua ?? "").trim(), lit: String(w.lit ?? "").trim(),
      ex: String(w.ex ?? "").trim(), exUa: String(w.exUa ?? "").trim(),
      type: w.type === "idiom" ? "idiom" : "word", note: String(w.note ?? "").trim(),
    })).filter((w: Item) => w.pl && w.ua);
    console.log("gemini ok", model, parsed.items.length);
    return parsed;
  }
  throw last ?? new GeminiError(500, "no model");
}

function geminiText(e: unknown) {
  if (e instanceof GeminiError) {
    if (e.code === 503 || e.code === 504 || e.code === 500) return "Усі моделі Gemini зараз перевантажені. Спробуй за кілька хвилин.";
    if (e.code === 429) return "Gemini каже, що ліміт на зараз вичерпано. Спробуй за хвилину.";
    if (e.code === 400 || e.code === 403) return "Gemini не приймає ключ. Перевір GEMINI_API_KEY у Supabase.";
    return "Gemini не відповів (" + esc(e.message).slice(0, 150) + "). Спробуй ще раз.";
  }
  return "Не вдалося обробити відповідь ШІ. Натисни «Ще раз».";
}

/* ---------------- drafts ---------------- */
const keyboard = (id: string) => ({
  inline_keyboard: [[
    { text: "✅ Опублікувати", callback_data: "pub:" + id },
    { text: "🔁 Ще раз", callback_data: "re:" + id },
    { text: "✖ Скасувати", callback_data: "no:" + id },
  ]],
});
function previewText(d: { post_html: string; items: Item[] }) {
  const notes = d.items.filter((w) => w.note).map((w) => `• <b>${esc(w.pl)}</b>: ${esc(w.note)}`);
  return d.post_html + (notes.length ? "\n\n— — —\nℹ️ " + notes.join("\n") : "");
}

const HELP = `Надішли мені польські слова чи вирази — кожне з нового рядка або через кому. Помилки й відсутні польські літери я виправлю.

Першим рядком можна вказати розділ і тему:
<code>розділ 3</code> або <code>розділ 3 · Емоції</code>
Без цього беру останній розділ.

Я підготую пост за шаблоном, а ти натиснеш «Опублікувати» — він з'явиться в каналі, а слова на сайті.

/rozdzial 3 — змінити розділ за замовчуванням`;

function parseRequest(text: string) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let ch: number | null = null, topic: string | null = null;
  const head = lines[0]?.match(/^(?:розділ|rozdzia[łl]|rozdz\.?|р\.)\s*(\d+)\s*(?:[·•:—–-]\s*(.+))?$/i) ?? lines[0]?.match(/^(\d+)$/);
  if (head) { ch = +head[1]; topic = head[2]?.trim() || null; lines.shift(); }
  const words = lines.join("\n").split(/[\n,;]+/)
    .map((w) => w.replace(/^\s*(?:\d+[.)]|[-•*–—])\s*/, "").trim())
    .filter((w) => w && w.length < 80);
  return { ch, topic, words: [...new Set(words)].slice(0, 40) };
}

async function makeDrafts(chat: number, words: string[], ch: number, topicOverride: string | null) {
  await tg("sendChatAction", { chat_id: chat, action: "typing" });
  let res;
  try { res = await generate(words); } catch (e) { console.error(e); await say(chat, geminiText(e)); return; }
  if (!res.items.length) { await say(chat, "ШІ не впізнав жодного слова. Перевір список."); return; }
  const topic = topicOverride || res.topic || "Слова";
  for (let i = 0; i < res.items.length; i += CHUNK) {
    const items = res.items.slice(i, i + CHUNK);
    const post_html = buildPost(ch, topic, items);
    const { data: d, error } = await sb.from("bot_drafts")
      .insert({ words: words.slice(i, i + CHUNK), items, ch, topic, post_html }).select("id").single();
    if (error || !d) { console.error(error); await say(chat, "Не вдалося зберегти чернетку."); return; }
    const m = await say(chat, previewText({ post_html, items }), { reply_markup: keyboard(d.id) });
    if (m.ok) await sb.from("bot_drafts").update({ preview_msg_id: m.result.message_id }).eq("id", d.id);
  }
}

/* ---------------- handlers ---------------- */
async function onChannelPost(post: Item) {
  if (post.chat?.id) await setSetting("channel_id", post.chat.id);
  const text: string | undefined = post.text ?? post.caption;
  if (!text) return;
  const items = parsePosts(text);
  if (!items.length) { console.log("no items in message", post.message_id); return; }
  const { data, error } = await sb.rpc("tg_upsert_words", { items, msg_id: post.message_id });
  if (error) console.error("upsert failed", error.message);
  else console.log("upserted", data, "from message", post.message_id);
}

async function onPrivateMessage(msg: Item) {
  const chat = msg.chat.id, from = msg.from?.id, text: string = (msg.text ?? "").trim();
  if (!BOT_TOKEN) return;
  let owner = await getSetting("owner_id");
  if (!owner) {
    if (text.startsWith("/start")) {
      await setSetting("owner_id", from);
      owner = from;
      await say(chat, "Привіт! Тепер я працюю тільки з тобою.\n\n" + HELP);
    } else await say(chat, "Надішли /start, щоб почати.");
    return;
  }
  if (owner !== from) { await say(chat, "Це приватний бот."); return; }
  if (!text) { await say(chat, "Надішли слова текстом."); return; }
  if (/^\/(start|help)/.test(text)) { await say(chat, HELP); return; }
  const setCh = text.match(/^\/rozdzial\s+(\d+)/i);
  if (setCh) { await setSetting("default_ch", +setCh[1]); await say(chat, `Розділ за замовчуванням: ${+setCh[1]}`); return; }
  if (!GEMINI_KEY) { await say(chat, "Не задано GEMINI_API_KEY у Supabase."); return; }
  const req = parseRequest(text);
  if (!req.words.length) {
    if (req.ch) { await setSetting("default_ch", req.ch); await say(chat, `Розділ за замовчуванням: ${req.ch}`); }
    else await say(chat, HELP);
    return;
  }
  const ch = req.ch ?? (await getSetting("default_ch")) ?? 1;
  if (req.ch) await setSetting("default_ch", req.ch);
  if (!(await getSetting("channel_id"))) {
    await say(chat, "⚠️ Я ще не знаю, який канал твій. Опублікуй або відредагуй будь-який пост у каналі — тоді кнопка «Опублікувати» запрацює.");
  }
  await makeDrafts(chat, req.words, ch, req.topic);
}

async function onCallback(cb: Item) {
  const owner = await getSetting("owner_id");
  if (cb.from?.id !== owner) { await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Це приватний бот" }); return; }
  const [act, id] = String(cb.data ?? "").split(":");
  const chat = cb.message?.chat?.id, mid = cb.message?.message_id;
  const { data: d } = await sb.from("bot_drafts").select("*").eq("id", id).maybeSingle();
  if (!d) { await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Чернетку не знайдено" }); return; }
  if (d.status !== "draft") { await tg("answerCallbackQuery", { callback_query_id: cb.id, text: d.status === "published" ? "Вже опубліковано" : "Скасовано" }); return; }

  if (act === "pub") {
    const channel = await getSetting("channel_id");
    if (!channel) { await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Спершу опублікуй будь-який пост у каналі", show_alert: true }); return; }
    const m = await tg("sendMessage", { chat_id: channel, text: d.post_html, parse_mode: "HTML" });
    if (!m.ok) { await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Не вдалося опублікувати: " + (m.description ?? "").slice(0, 150), show_alert: true }); return; }
    const items = (d.items as Item[]).map((w) => ({ ...w, ch: d.ch, topic: d.topic }));
    const { error } = await sb.rpc("tg_upsert_words", { items, msg_id: m.result.message_id });
    if (error) console.error("upsert after publish failed", error.message);
    await sb.from("bot_drafts").update({ status: "published", channel_msg_id: m.result.message_id, updated_at: new Date().toISOString() }).eq("id", id);
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Опубліковано ✅" });
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [[{ text: "✅ Опубліковано", callback_data: "x:" + id }]] } });
    return;
  }
  if (act === "no") {
    await sb.from("bot_drafts").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id);
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Скасовано" });
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [[{ text: "✖ Скасовано", callback_data: "x:" + id }]] } });
    return;
  }
  if (act === "re") {
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Генерую заново…" });
    await tg("sendChatAction", { chat_id: chat, action: "typing" });
    let res;
    try { res = await generate(d.words as string[]); } catch (e) { console.error(e); await say(chat, geminiText(e)); return; }
    const items = res.items.slice(0, CHUNK);
    if (!items.length) { await say(chat, "ШІ нічого не повернув, спробуй ще раз."); return; }
    const post_html = buildPost(d.ch, d.topic, items);
    await sb.from("bot_drafts").update({ items, post_html, updated_at: new Date().toISOString() }).eq("id", id);
    const e = await tg("editMessageText", { chat_id: chat, message_id: mid, text: previewText({ post_html, items }), parse_mode: "HTML", reply_markup: keyboard(id) });
    if (!e.ok) await say(chat, previewText({ post_html, items }), { reply_markup: keyboard(id) });
    return;
  }
  await tg("answerCallbackQuery", { callback_query_id: cb.id });
}

async function handle(upd: Item) {
  try {
    // Telegram may resend an update if we answered slowly: process each update once.
    if (typeof upd.update_id === "number") {
      const lastId = await getSetting("last_update_id");
      if (typeof lastId === "number" && upd.update_id <= lastId) { console.log("skip duplicate", upd.update_id); return; }
      await setSetting("last_update_id", upd.update_id);
    }
    const post = upd.channel_post ?? upd.edited_channel_post;
    if (post) return await onChannelPost(post);
    if (upd.message && upd.message.chat?.type === "private") return await onPrivateMessage(upd.message);
    if (upd.callback_query) return await onCallback(upd.callback_query);
  } catch (e) {
    console.error("handler error", e);
  }
}

async function diag() {
  const out: Item = { hasKey: !!GEMINI_KEY, keyLen: GEMINI_KEY.length, hasBotToken: !!BOT_TOKEN };
  const t0 = Date.now();
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
      headers: { "x-goog-api-key": GEMINI_KEY }, signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => null);
    out.list = { status: r.status, ms: Date.now() - t0, error: j?.error?.message,
      flash: (j?.models ?? []).map((m: Item) => m.name).filter((n: string) => /flash/.test(n)) };
  } catch (e) { out.list = { error: String(e), ms: Date.now() - t0 }; }
  out.gen = {};
  for (const model of [...new Set(MODELS)]) {
    const t1 = Date.now();
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": GEMINI_KEY },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with the single word OK." }] }] }),
        signal: AbortSignal.timeout(20000),
      });
      const j = await r.json().catch(() => null);
      out.gen[model] = { status: r.status, ms: Date.now() - t1, error: j?.error?.message,
        text: (j?.candidates?.[0]?.content?.parts ?? []).map((p: Item) => p.text ?? "").join("").slice(0, 40) };
    } catch (e) { out.gen[model] = { error: String(e), ms: Date.now() - t1 }; }
  }
  return out;
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (!WEBHOOK_SECRET) return new Response("TG_WEBHOOK_SECRET is not set", { status: 500 });
  if (req.method === "GET" && url.searchParams.get("diag") === WEBHOOK_SECRET) {
    return new Response(JSON.stringify(await diag(), null, 2), { headers: { "content-type": "application/json" } });
  }
  if (req.method !== "POST") return new Response("ok");
  if (req.headers.get("x-telegram-bot-api-secret-token") !== WEBHOOK_SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  const upd = await req.json().catch(() => null);
  if (!upd) return new Response("ok");
  await handle(upd);
  return new Response("ok");
});

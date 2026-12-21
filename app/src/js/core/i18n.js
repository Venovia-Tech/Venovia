// Terjemahan Inggris (tombol ID/EN). Bahasa Indonesia tetap bahasa sumber di HTML & JS.
// Bila pengguna memilih EN, kamus (src/js/i18n/en.js) dimuat terpisah lalu semua teks di halaman
// — termasuk yang dirender belakangan oleh JS — diganti lewat pencocokan kalimat utuh + pola.
// Teks yang tidak ada di kamus dibiarkan apa adanya (nama tempat, nama orang, dll).
import { EN, LANG_KEY } from './util.js';

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const SKIP = 'script,style,textarea,code,pre,[data-no-i18n],[contenteditable]';
const SKIP_ATTR = 'script,style,[data-no-i18n]';
let DICT = null, RULES = [], UPPER = null;
const norm = (s) => s.replace(/\s+/g, ' ').trim();

// Terjemahkan satu kalimat; null bila tidak dikenal.
export function translate(raw) {
  if (!DICT) return null;
  const key = norm(raw);
  if (!key || !/[A-Za-zÀ-ÿ]/.test(key)) return null;
  if (Object.prototype.hasOwnProperty.call(DICT, key)) return DICT[key];
  // Teks yang ditulis kapital oleh JS (mis. label kategori)
  if (key === key.toUpperCase() && /[A-Z]{3}/.test(key)) {
    UPPER ??= Object.fromEntries(Object.entries(DICT).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
    if (UPPER[key]) return UPPER[key];
  }
  for (const [re, fn] of RULES) {
    const m = key.match(re);
    if (m) { const out = fn(m, translate); if (out != null) return out; }
  }
  // Pecah di pemisah umum lalu terjemahkan per bagian.
  for (const sep of [' · ', ' — ', ' / ', ', ']) {
    if (key.includes(sep)) {
      const parts = key.split(sep), out = parts.map((p) => translate(p) ?? p);
      if (out.some((o, i) => o !== parts[i])) return out.join(sep);
    }
  }
  const tail = key.match(/^(.*?)(\s*[:.!?…*·]+)$/);
  if (tail && tail[1]) { const t = translate(tail[1]); if (t != null) return t + tail[2]; }
  let m = key.match(/^([←→+−×✓•·]\s*)(.+)$/);
  if (m) { const t = translate(m[2]); if (t != null) return m[1] + t; }
  m = key.match(/^(.+?)(\s*[←→↗])$/);
  if (m) { const t = translate(m[1]); if (t != null) return t + m[2]; }
  return null;
}

const done = new WeakMap(); // node -> teks terakhir yang kita tulis (cegah loop)
function textNode(n) {
  const v = n.nodeValue;
  if (done.get(n) === v) return;
  const p = n.parentElement;
  if (!p || p.closest(SKIP)) return;
  const t = translate(v);
  if (t != null && t !== norm(v)) {
    const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
    const nv = lead + t + trail;
    done.set(n, nv);
    n.nodeValue = nv;
  } else done.set(n, v);
}
function attrs(el) {
  if (el.closest(SKIP_ATTR)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const t = translate(v);
    if (t != null && t !== v) el.setAttribute(a, t);
  }
}
function walk(root) {
  if (root.nodeType === 3) return textNode(root);
  if (root.nodeType !== 1) return;
  attrs(root);
  if (root.matches(SKIP)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => {
      if (n.nodeType === 1 && n.matches(SKIP)) { attrs(n); return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  while (w.nextNode()) { const n = w.currentNode; n.nodeType === 3 ? textNode(n) : attrs(n); }
}
function title() {
  const t = translate(document.title);
  if (t) document.title = t;
  const d = document.querySelector('meta[name="description"]');
  const dt = d && translate(d.content);
  if (dt) d.content = dt;
}

// Halaman legal: draf hukum tidak diterjemahkan otomatis; tampilkan pemberitahuan.
function legalNotice() {
  const page = document.body.dataset.page;
  if (page !== 'syarat' && page !== 'privasi') return;
  const main = document.querySelector('main');
  if (!main) return;
  main.querySelectorAll('.legal > :not(.crumbs):not(h1)').forEach((e) => e.setAttribute('data-no-i18n', ''));
  const n = document.createElement('div');
  n.className = 'container';
  n.innerHTML = '<p class="note mt-2" role="note">This legal page is currently available in Indonesian only. The Indonesian version is the one that applies.</p>';
  main.prepend(n);
}

export async function initI18n() {
  const html = document.documentElement;
  if (!EN) { html.classList.remove('i18n-pending'); return; }
  html.lang = 'en';
  try {
    const mod = await import('../i18n/en.js');
    DICT = mod.DICT; RULES = mod.RULES;
    legalNotice();
    title();
    walk(document.body);
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') textNode(m.target);
        else if (m.type === 'attributes') attrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    new MutationObserver(title).observe(document.querySelector('title') || html, { childList: true });
  } finally {
    html.classList.remove('i18n-pending');
  }
}

export function setLang(lang) {
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* diblokir */ }
  const u = new URL(location.href);
  u.searchParams.delete('lang');
  location.replace(u.href);
}

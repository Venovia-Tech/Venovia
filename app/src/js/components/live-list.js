// Daftar hasil dari database: pemuatan, galat, kosong, dan "Muat lebih banyak" (paginasi server).
import { $, esc } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { emptyState } from './cards.js';

export function liveList({ results = $('[data-results]'), count = $('[data-count]'), fetchPage, card, emptyMsg, pageSize = 12 }) {
  let seq = 0, offset = 0, total = 0, filters = {}, timer;
  const more = document.createElement('div');
  more.className = 'row mt-3';
  more.style.justifyContent = 'center';
  results.after(more);

  const paintMore = () => {
    more.innerHTML = offset < total
      ? `<button class="btn btn-ghost" type="button" data-more>Muat lebih banyak (${total - offset} lagi)</button>` : '';
  };

  async function load(reset) {
    const my = ++seq;
    if (reset) { offset = 0; results.setAttribute('aria-busy', 'true'); results.innerHTML = `<p class="muted small" style="grid-column:1/-1">Memuat…</p>`; more.innerHTML = ''; }
    try {
      const page = await fetchPage(filters, { limit: pageSize, offset });
      if (my !== seq) return; // hasil lama, abaikan
      total = page.total;
      const html = page.items.map(card).join('');
      if (reset) results.innerHTML = page.items.length ? html : emptyState(emptyMsg);
      else results.insertAdjacentHTML('beforeend', html);
      offset += page.items.length;
      count.textContent = total;
      observeReveal(results);
      paintMore();
    } catch (err) {
      if (my !== seq) return;
      results.innerHTML = `<div class="empty"><b>Gagal memuat data</b><p class="small">${esc(err.friendly || 'Koneksi bermasalah.')}</p><button class="btn btn-ghost btn-sm" type="button" data-retry>Coba lagi</button></div>`;
      more.innerHTML = '';
    } finally {
      if (my === seq) results.removeAttribute('aria-busy');
    }
  }

  more.addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { e.target.disabled = true; load(false); } });
  results.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) load(true); });

  return {
    update(f, { immediate = false } = {}) {
      filters = f;
      clearTimeout(timer);
      if (immediate) load(true); else timer = setTimeout(() => load(true), 250);
    },
  };
}

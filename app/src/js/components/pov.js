// Widget POV 3D: memuat three.js secara malas (lazy) hanya saat dibutuhkan.
import { ICON } from '../core/icons.js';
import { esc } from '../core/util.js';

export async function mountPov(container, { build, hint = 'Seret untuk menoleh · gulir/cubit untuk zoom', label = 'Ilustrasi 3D dari denah · bukan pemindaian venue nyata' } = {}) {
  container.classList.add('pov-viewport');
  container.innerHTML = `<div class="pov-loading" aria-live="polite"><span>Menyiapkan pratinjau 3D…</span></div>
    <div class="pov-hud"><span class="pov-tag" data-label>${esc(label)}</span>
      <span class="row" style="gap:8px"><button class="icon-btn" data-reset aria-label="Kembali menghadap panggung" title="Hadap panggung">${ICON.reset}</button>
      <button class="icon-btn" data-full aria-label="Layar penuh" title="Layar penuh">${ICON.expand}</button></span></div>
    <div class="pov-foot"><span class="pov-tag" data-info hidden></span><span class="pov-tag xs" data-hint>${esc(hint)}</span></div>`;

  const [{ PovViewer, webglAvailable }, scenes] = await Promise.all([import('../three/engine.js'), import('../three/scenes.js')]);
  if (!webglAvailable()) {
    container.querySelector('.pov-loading').outerHTML = `<div class="pov-fallback"><div class="stack" style="justify-items:center"><b style="color:#fff">Perangkat ini belum mendukung 3D (WebGL)</b><span class="small">Denah 2D dan informasi posisi tetap bisa dipakai untuk memilih.</span></div></div>`;
    return null;
  }
  const viewer = new PovViewer(container);
  const world = build(scenes);
  viewer.setWorld(world);
  const ov = world.overview();
  viewer.go(ov.eye, ov.look, false);
  container.querySelector('.pov-loading')?.remove();

  const info = container.querySelector('[data-info]');
  container.querySelector('[data-reset]').addEventListener('click', () => viewer.resetLook());
  container.querySelector('[data-full]').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else container.requestFullscreen?.().catch(() => {});
  });
  // sembunyikan petunjuk setelah interaksi pertama
  viewer.renderer.domElement.addEventListener('pointerdown', () => container.querySelector('[data-hint]')?.remove(), { once: true });

  return {
    viewer, world,
    go(view, animate = true) {
      if (!view) return;
      viewer.go(view.eye, view.look, animate);
      container.classList.remove('fly'); void container.offsetWidth; container.classList.add('fly');
    },
    overview() { const o = world.overview(); viewer.go(o.eye, o.look); },
    info(html) { info.hidden = !html; info.innerHTML = html || ''; },
    dispose() { viewer.dispose(); },
  };
}

// Muat widget hanya saat elemen hampir terlihat (hemat data di beranda)
export function whenVisible(el, fn) {
  if (!('IntersectionObserver' in window)) return fn();
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: '200px' });
  io.observe(el);
}

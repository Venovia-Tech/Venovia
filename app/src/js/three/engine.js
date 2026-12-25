// Mesin POV 3D VENOVIA (three.js).
// Prinsip: kamera berdiri DI posisi meja/kursi yang dipilih, lalu pengguna bisa menoleh (drag) dan zoom.
// Render hanya saat terlihat di layar & tab aktif → hemat baterai di HP.
import * as THREE from 'three';

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class PovViewer {
  constructor(container, { onFrame } = {}) {
    this.container = container;
    this.onFrame = onFrame;
    const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(max-width: 640px)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowEnd, powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowEnd ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.setAttribute('aria-label', 'Pratinjau 3D. Seret untuk menoleh, gulir atau cubit untuk zoom.');
    this.renderer.domElement.setAttribute('role', 'img');
    this.renderer.domElement.tabIndex = 0;
    container.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
    this.fovBase = 60;
    this.yaw = 0; this.pitch = 0; // offset pandangan relatif ke target
    this.pos = new THREE.Vector3(0, 1.6, 10);
    this.target = new THREE.Vector3();
    this.tween = null;
    this.clock = new THREE.Clock();
    this.visible = true;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._bindInput();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this._io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) this._loop(); }, { threshold: 0.01 });
    this._io.observe(container);
    this._vis = () => { if (!document.hidden) this._loop(); };
    document.addEventListener('visibilitychange', this._vis);
    this.resize();
  }

  setWorld(world) {
    if (this.world) this._disposeScene(this.world.scene);
    this.world = world;
    this._loop();
  }

  // Pindah ke sudut pandang baru (posisi mata + titik yang dilihat)
  go(eye, look, animate = true) {
    const from = { p: this.pos.clone(), t: this.target.clone(), yaw: this.yaw, pitch: this.pitch };
    const to = { p: eye.clone(), t: look.clone() };
    if (!animate || this.reduced) { this.pos.copy(to.p); this.target.copy(to.t); this.yaw = 0; this.pitch = 0; this._loop(); return; }
    this.tween = { from, to, start: performance.now(), dur: 1100 };
    this._loop();
  }

  resetLook() { this.yaw = 0; this.pitch = 0; this.camera.fov = this.fovBase; this.camera.updateProjectionMatrix(); this._loop(); }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.fovBase = w / h < 1 ? 72 : 60;
    this.camera.fov = Math.min(this.camera.fov || this.fovBase, 80);
    if (!this._zoomed) this.camera.fov = this.fovBase;
    this.camera.updateProjectionMatrix();
    this._loop();
  }

  _bindInput() {
    const el = this.renderer.domElement;
    let drag = null;
    const pts = new Map();
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch }; this._pinch = null; });
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this._pinch) this._zoom((this._pinch - d) * 0.12);
        this._pinch = d;
        return;
      }
      if (!drag) return;
      const k = 0.0042 * (this.camera.fov / 60);
      this.yaw = drag.yaw - (e.clientX - drag.x) * k;
      this.pitch = THREE.MathUtils.clamp(drag.pitch - (e.clientY - drag.y) * k, -0.9, 0.7);
      this._loop();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) this._pinch = null; if (!pts.size) drag = null; };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this._zoom(e.deltaY * 0.03); }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const step = 0.12;
      if (e.key === 'ArrowLeft') this.yaw += step;
      else if (e.key === 'ArrowRight') this.yaw -= step;
      else if (e.key === 'ArrowUp') this.pitch = Math.min(0.7, this.pitch + step);
      else if (e.key === 'ArrowDown') this.pitch = Math.max(-0.9, this.pitch - step);
      else if (e.key === '+' || e.key === '=') this._zoom(-4);
      else if (e.key === '-') this._zoom(4);
      else return;
      e.preventDefault();
      this._loop();
    });
  }

  _zoom(d) {
    this._zoomed = true;
    this.camera.fov = THREE.MathUtils.clamp(this.camera.fov + d, 25, 80);
    this.camera.updateProjectionMatrix();
    this._loop();
  }

  _applyCamera() {
    this.camera.position.copy(this.pos);
    const dir = new THREE.Vector3().subVectors(this.target, this.pos).normalize();
    const baseYaw = Math.atan2(dir.x, dir.z);
    const basePitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    const yaw = baseYaw + this.yaw, pitch = THREE.MathUtils.clamp(basePitch + this.pitch, -1.2, 1.2);
    const look = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(this.pos);
    this.camera.lookAt(look);
  }

  _loop() {
    if (this._raf || !this.world) return;
    const tick = (now) => {
      this._raf = 0;
      if (!this.visible || document.hidden || this._disposed) return;
      const t = this.clock.getElapsedTime();
      if (this.tween) {
        const k = Math.min(1, (now - this.tween.start) / this.tween.dur), e = easeInOut(k);
        const { from, to } = this.tween;
        // lintasan melengkung sedikit ke atas agar terasa "terbang" ke kursi
        this.pos.lerpVectors(from.p, to.p, e);
        this.pos.y += Math.sin(e * Math.PI) * Math.min(6, from.p.distanceTo(to.p) * 0.15);
        this.target.lerpVectors(from.t, to.t, e);
        this.yaw = from.yaw * (1 - e); this.pitch = from.pitch * (1 - e);
        // lensa melebar sedikit di tengah perjalanan, lalu kembali: terasa bergerak, bukan melompat
        if (!this._zoomed) { this.camera.fov = this.fovBase + Math.sin(e * Math.PI) * 7; this.camera.updateProjectionMatrix(); }
        if (k >= 1) this.tween = null;
      }
      this._applyCamera();
      if (!this.reduced) this.world.animate?.(t);
      this.renderer.render(this.world.scene, this.camera);
      this.onFrame?.();
      // lanjut animasi bila ada tween / animasi ambient
      if (this.tween || (!this.reduced && this.world.animate)) this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _disposeScene(scene) {
    scene.traverse((o) => {
      o.geometry?.dispose?.();
      const m = o.material;
      (Array.isArray(m) ? m : m ? [m] : []).forEach((mm) => { mm.map?.dispose?.(); mm.dispose?.(); });
    });
  }

  dispose() {
    this._disposed = true;
    cancelAnimationFrame(this._raf);
    this._ro.disconnect(); this._io.disconnect();
    document.removeEventListener('visibilitychange', this._vis);
    if (this.world) this._disposeScene(this.world.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

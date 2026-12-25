// Lengkung kursi: bentuk khas VENOVIA. Barisan kursi menghadap panggung, satu kursi "terpilih",
// dan garis pandangnya ke panggung. Mengikuti kursor di desktop; berpindah sendiri di HP.
// Hiasan saja (aria-hidden), digambar di canvas 2D. Berpindah 3 kali lalu diam (tidak bergerak terus-menerus).
import { EN } from '../core/util.js';
import { MOTION_OK } from '../core/motion.js';

const ROWS = 11, FIRST = 0.27, SPAN = 0.92; // baris, radius baris pertama, setengah bukaan (radian)
const ease = (t) => 1 - (1 - t) ** 3;
const label = (s) => (EN ? `Row ${s.row}, seat ${s.no}` : `Baris ${s.row}, kursi ${s.no}`);

export function mountSeatBowl(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let w, h, cx, cy, R, seats = [], raf = 0, born = 0, seat = null, from = null, movedAt = 0, nextAt = 0, pointer = false, picks = 0, wakeUntil = 0, calm = 1;

  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2), box = canvas.getBoundingClientRect();
    if (!box.width) return;
    w = box.width; h = box.height;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.min(h * 0.92, w / (2 * Math.sin(SPAN)) - 8); cx = w / 2; cy = h - 14;
    seats = [];
    for (let r = 0; r < ROWS; r++) {
      const rad = R * (FIRST + (1 - FIRST) * (r / (ROWS - 1)));
      const n = Math.round((2 * SPAN * rad) / Math.max(13, R * 0.042));
      for (let i = 0; i <= n; i++) {
        const a = -SPAN + (2 * SPAN * i) / n;
        if (Math.abs(Math.abs(a) - SPAN * 0.36) < 7 / rad) continue; // lorong
        seats.push({ x: cx + Math.sin(a) * rad, y: cy - Math.cos(a) * rad, r, a, row: String.fromCharCode(65 + r), no: i + 1 });
      }
    }
    seat = from = seats.find((s) => s.r === 5 && s.a > 0.2);
    draw(performance.now());
  }

  const choose = (s, now) => { if (s && s !== seat) { from = at(now); seat = s; movedAt = now; } };
  const at = (now) => { const k = MOTION_OK ? ease(Math.min(1, (now - movedAt) / 700)) : 1; return { x: from.x + (seat.x - from.x) * k, y: from.y + (seat.y - from.y) * k }; };

  function draw(now) {
    if (!seat) return;
    ctx.clearRect(0, 0, w, h);
    const age = MOTION_OK ? (now - born) / 1000 : 9;
    // gelombang cahaya memudar begitu lengkung kursi diam
    if (MOTION_OK) calm += ((picks < 3 ? 1 : 0) - calm) * 0.05;
    const p = at(now), half = R * 0.13;
    // bidang pandang: dari kursi ke kedua tepi panggung
    ctx.globalAlpha = Math.min(1, Math.max(0, age - 1.1));
    ctx.fillStyle = 'rgba(22,139,255,.16)';
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(cx - half, cy); ctx.lineTo(cx + half, cy); ctx.closePath(); ctx.fill();
    const side = Math.max(4.4, R * 0.0155);
    for (const s of seats) {
      const t = ease(Math.min(1, Math.max(0, (age - s.r * 0.09 - Math.abs(s.a) * 0.25) / 0.6)));
      if (!t) continue;
      const wave = MOTION_OK ? Math.max(0, Math.sin(now / 1500 - s.r * 0.55 + s.a * 1.3)) ** 6 * calm : 0;
      ctx.globalAlpha = t * (0.34 + wave * 0.4);
      ctx.fillStyle = '#d6e4ff';
      ctx.save(); ctx.translate(s.x, s.y + (1 - t) * 16); ctx.rotate(s.a); ctx.fillRect(-side / 2, -side / 2, side, side * 0.8); ctx.restore();
    }
    // panggung + kursi terpilih
    ctx.globalAlpha = Math.min(1, age * 1.6);
    ctx.fillStyle = '#f7faff'; ctx.fillRect(cx - half, cy, half * 2, 3);
    ctx.globalAlpha = Math.min(1, Math.max(0, age - 1.1));
    ctx.fillStyle = '#f32332'; ctx.fillRect(p.x - side, p.y - side, side * 2, side * 1.8);
    ctx.font = '600 13px Inter, sans-serif'; ctx.fillStyle = '#f7faff'; ctx.textBaseline = 'middle';
    const text = label(seat), tw = ctx.measureText(text).width, right = p.x + side + 10 + tw < w;
    ctx.fillStyle = 'rgba(8,13,24,.86)'; ctx.fillRect(right ? p.x + side + 5 : p.x - side - tw - 15, p.y - 12, tw + 10, 24);
    ctx.fillStyle = '#f7faff'; ctx.fillText(text, right ? p.x + side + 10 : p.x - side - tw - 10, p.y);
    ctx.globalAlpha = 1;
  }

  const loop = (now) => {
    if (!pointer && now > nextAt && picks < 3) { if (nextAt) { choose(seats[Math.floor(Math.random() * seats.length)], now); picks++; } nextAt = now + 3400; }
    draw(now);
    raf = picks < 3 || now < movedAt + 900 || now < wakeUntil ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => { wakeUntil = performance.now() + 1200; raf ||= requestAnimationFrame(loop); };
  layout();
  new ResizeObserver(layout).observe(canvas);
  const host = canvas.parentElement;
  host.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    pointer = x > 0 && y > 0 && x < w && y < h;
    if (!pointer) return;
    let best = null, d = Infinity;
    for (const s of seats) { const q = (s.x - x) ** 2 + (s.y - y) ** 2; if (q < d) { d = q; best = s; } }
    choose(best, performance.now()); if (MOTION_OK) wake(); else draw(performance.now());
  });
  host.addEventListener('pointerleave', () => { pointer = false; });
  if (!MOTION_OK) return;
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf); raf = 0;
    if (e.isIntersecting) { born ||= performance.now(); raf = requestAnimationFrame(loop); }
  }, { threshold: 0.15 }).observe(canvas);
}

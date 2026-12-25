// DATA DEMO — klub, lounge, dan bar fiktif. Denah dibangkitkan dari template
// sehingga denah 2D dan pandangan 3D memakai koordinat yang SAMA (POV bermakna, bukan dekorasi).
// Satuan denah: 0–100 (lebar) × 0–70 (dalam). 1 satuan ≈ 0,3 m.

export const CLUB_TYPES = [
  { id: 'club', label: 'Klub malam' },
  { id: 'lounge', label: 'Lounge' },
  { id: 'bar', label: 'Bar & live music' },
  { id: 'rooftop', label: 'Rooftop' },
];

export const TABLE_CATS = {
  vip: { label: 'VIP booth', color: '#c9a45c' },
  stage: { label: 'Samping panggung', color: '#e0795a' },
  sofa: { label: 'Sofa lounge', color: '#8f7cf0' },
  reguler: { label: 'Meja reguler', color: '#168bff' },
  bar: { label: 'Meja bar', color: '#36b5a2' },
};

function layoutClub(base) {
  const t = [];
  // Meja samping panggung
  t.push({ id: 'S1', cat: 'stage', x: 30, y: 13, w: 9, h: 6, cap: 10, min: base * 4 });
  t.push({ id: 'S2', cat: 'stage', x: 70, y: 13, w: 9, h: 6, cap: 10, min: base * 4 });
  // VIP booth dinding kiri & kanan
  [22, 32, 42, 52].forEach((y, i) => {
    t.push({ id: `V${i + 1}`, cat: 'vip', x: 8, y, w: 8, h: 7, cap: 8, min: base * (3 - i * 0.35) });
    t.push({ id: `V${i + 5}`, cat: 'vip', x: 92, y, w: 8, h: 7, cap: 8, min: base * (3 - i * 0.35) });
  });
  // Sofa belakang
  [28, 42, 58, 72].forEach((x, i) => t.push({ id: `L${i + 1}`, cat: 'sofa', x, y: 52, w: 10, h: 5, cap: 6, min: base * 1.6 }));
  // Meja reguler (high table) di tepi dance floor
  [26, 36, 64, 74].forEach((x, i) => t.push({ id: `R${i + 1}`, cat: 'reguler', x, y: 40, r: 2.6, cap: 4, min: base }));
  // Meja bar
  [30, 42, 54, 66].forEach((x, i) => t.push({ id: `B${i + 1}`, cat: 'bar', x, y: 63, r: 2.2, cap: 3, min: base * 0.6 }));
  return {
    stage: { x: 50, y: 6, w: 26, h: 7, label: 'DJ BOOTH' },
    zones: [
      { label: 'DANCE FLOOR', x: 50, y: 28, w: 30, h: 18 },
      { label: 'BAR', x: 48, y: 68, w: 46, h: 3, bar: true },
    ],
    tables: t,
  };
}

function layoutLounge(base) {
  const t = [];
  [18, 34, 50, 66, 82].forEach((x, i) => t.push({ id: `L${i + 1}`, cat: 'sofa', x, y: 24, w: 11, h: 6, cap: 6, min: base * 1.5 }));
  [26, 42, 58, 74].forEach((x, i) => t.push({ id: `R${i + 1}`, cat: 'reguler', x, y: 38, r: 2.8, cap: 4, min: base }));
  [12, 88].forEach((x, i) => t.push({ id: `V${i + 1}`, cat: 'vip', x, y: 46, w: 10, h: 10, cap: 10, min: base * 3.2 }));
  [30, 50, 70].forEach((x, i) => t.push({ id: `V${i + 3}`, cat: 'vip', x, y: 52, w: 10, h: 6, cap: 8, min: base * 2.4 }));
  [34, 46, 58].forEach((x, i) => t.push({ id: `B${i + 1}`, cat: 'bar', x, y: 63, r: 2.2, cap: 2, min: base * 0.5 }));
  return {
    stage: { x: 50, y: 8, w: 22, h: 7, label: 'LIVE STAGE' },
    zones: [{ label: 'BAR', x: 46, y: 68, w: 40, h: 3, bar: true }],
    tables: t,
  };
}

function layoutRooftop(base) {
  const t = [];
  // Cabana tepi kaca (menghadap kota)
  [14, 30, 46, 62, 78].forEach((x, i) => t.push({ id: `C${i + 1}`, cat: 'vip', x, y: 60, w: 12, h: 7, cap: 8, min: base * 2.6 }));
  [20, 36, 52, 68, 84].forEach((x, i) => t.push({ id: `R${i + 1}`, cat: 'reguler', x, y: 42, r: 2.8, cap: 4, min: base }));
  [10, 90].forEach((x, i) => t.push({ id: `L${i + 1}`, cat: 'sofa', x, y: 26, w: 10, h: 8, cap: 6, min: base * 1.6 }));
  t.push({ id: 'S1', cat: 'stage', x: 32, y: 14, w: 9, h: 6, cap: 8, min: base * 3.4 });
  t.push({ id: 'S2', cat: 'stage', x: 68, y: 14, w: 9, h: 6, cap: 8, min: base * 3.4 });
  return {
    stage: { x: 50, y: 7, w: 20, h: 6, label: 'DJ DECK' },
    zones: [{ label: 'SKYLINE VIEW · KACA', x: 50, y: 68.5, w: 96, h: 2, glass: true }],
    tables: t,
  };
}

const T = { club: layoutClub, lounge: layoutLounge, rooftop: layoutRooftop, bar: layoutLounge };

const raw = [
  { id: 'obsidian-club', name: 'Obsidian Club', type: 'club', city: 'Jakarta', area: 'SCBD, Jakarta Selatan', img: 'club-neon-crowd', gallery: ['club-neon-crowd', 'club-vip-sofa', 'club-bottle-service', 'club-main'], base: 2500000, hours: '22.00–04.00', days: 'Rabu–Sabtu', music: 'House · Tech house', dress: 'Smart casual, tanpa sandal', age: '21+', featured: true, desc: 'Klub dua tingkat dengan sistem suara line-array, LED wall 18 meter, dan deretan VIP booth menghadap DJ.' },
  { id: 'velvet-room', name: 'The Velvet Room', type: 'lounge', city: 'Jakarta', area: 'Senopati, Jakarta Selatan', img: 'club-lounge-seating', gallery: ['club-lounge-seating', 'club-vip-sofa', 'jazz-lounge', 'cocktail-bar'], base: 1500000, hours: '19.00–02.00', days: 'Setiap hari', music: 'Live jazz · Soul', dress: 'Smart casual', age: '21+', featured: true, desc: 'Lounge hangat dengan panggung live music kecil, sofa beludru, dan menu koktail musiman.' },
  { id: 'helios-sky', name: 'Helios Sky Bar', type: 'rooftop', city: 'Bali', area: 'Seminyak, Badung', img: 'rooftop-lights', gallery: ['rooftop-lights', 'rooftop-corner', 'riverfront-night'], base: 2000000, hours: '16.00–01.00', days: 'Setiap hari', music: 'Deep house · Sunset set', dress: 'Resort chic', age: '18+', featured: true, desc: 'Rooftop dengan cabana menghadap matahari terbenam dan DJ deck di tengah.' },
  { id: 'pulse-warehouse', name: 'Pulse Warehouse', type: 'club', city: 'Jakarta', area: 'Kemang, Jakarta Selatan', img: 'club-teal-crowd', gallery: ['club-teal-crowd', 'club-dj-teal', 'dj-booth'], base: 1800000, hours: '23.00–05.00', days: 'Jumat–Sabtu', music: 'Techno · Electro', dress: 'Bebas rapi', age: '21+', featured: false, desc: 'Gudang industrial dengan lantai dansa besar dan booth DJ di tengah ruangan.' },
  { id: 'cobalt-jazz-bar', name: 'Cobalt Jazz Bar', type: 'bar', city: 'Bandung', area: 'Braga, Bandung', img: 'jazz-lounge', gallery: ['jazz-lounge', 'cocktail-bar', 'jazz-concert'], base: 800000, hours: '18.00–01.00', days: 'Selasa–Minggu', music: 'Jazz · Blues', dress: 'Bebas rapi', age: '18+', featured: false, desc: 'Bar musik hidup legendaris versi demo, dengan meja dekat panggung untuk penikmat jazz.' },
  { id: 'aurora-club-surabaya', name: 'Aurora Club', type: 'club', city: 'Surabaya', area: 'Tunjungan, Surabaya', img: 'club-red-crowd', gallery: ['club-red-crowd', 'club-bottle-service', 'club-main'], base: 2000000, hours: '22.00–03.00', days: 'Kamis–Sabtu', music: 'EDM · Hip hop', dress: 'Smart casual', age: '21+', featured: true, desc: 'Klub besar dengan panggung untuk guest DJ dan VIP booth bertingkat.' },
  { id: 'mixology-house', name: 'Mixology House', type: 'bar', city: 'Jakarta', area: 'Menteng, Jakarta Pusat', img: 'cocktail-bar', gallery: ['cocktail-bar', 'jazz-lounge', 'club-lounge-seating'], base: 600000, hours: '17.00–01.00', days: 'Setiap hari', music: 'Lounge · Acoustic', dress: 'Bebas rapi', age: '18+', featured: false, desc: 'Bar koktail dengan meja bar menghadap bartender dan area sofa untuk grup.' },
  { id: 'lantern-rooftop-jkt', name: 'Lantern Rooftop', type: 'rooftop', city: 'Jakarta', area: 'Sudirman, Jakarta Pusat', img: 'rooftop-corner', gallery: ['rooftop-corner', 'scbd-night', 'rooftop-lights'], base: 1700000, hours: '17.00–02.00', days: 'Setiap hari', music: 'Nu-disco · Lounge', dress: 'Smart casual', age: '21+', featured: true, desc: 'Rooftop lantai 46 dengan cabana kaca menghadap gedung-gedung SCBD.' },
];

const round = (n) => Math.round(n / 50000) * 50000;

export const CLUBS = raw.map((c) => {
  const plan = T[c.type](c.base);
  plan.tables.forEach((t) => (t.min = round(t.min)));
  const mins = plan.tables.map((t) => t.min);
  return { ...c, plan, minFrom: Math.min(...mins), vipFrom: Math.min(...plan.tables.filter((t) => t.cat === 'vip').map((t) => t.min)) };
});

export const findClub = (id) => CLUBS.find((c) => c.id === id);
export const clubTypeLabel = (id) => CLUB_TYPES.find((t) => t.id === id)?.label || id;

// Ketersediaan demo: deterministik per tanggal+meja (agar hasil uji konsisten). BUKAN data nyata.
// Mode live: status meja dari database menggantikan simulasi. key = `${clubId}|${date}` → { kodeMeja: 'open'|'booked' }
export const LIVE_TABLES = new Map();
// Klub dari database (bukan demo): sebelum status live termuat, anggap tidak tersedia (jangan pakai simulasi).
export const DB_CLUBS = new Set();
export function tableStatus(clubId, tableId, date) {
  const live = LIVE_TABLES.get(`${clubId}|${date}`);
  if (live) return live[tableId] || 'booked';
  if (DB_CLUBS.has(clubId)) return 'booked';
  let h = 2166136261;
  for (const ch of `${clubId}|${tableId}|${date}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = ((h >>> 0) % 100) / 100;
  return r < 0.28 ? 'booked' : r < 0.4 ? 'few' : 'open';
}

// Info posisi yang dihitung dari koordinat (dipakai di panel & POV 3D)
export function tableInsight(club, t) {
  const s = club.plan.stage;
  const dx = t.x - s.x, dy = t.y - (s.y + s.h / 2);
  const dist = Math.sqrt(dx * dx + dy * dy) * 0.3; // meter
  const angle = Math.round((Math.atan2(Math.abs(dx), dy) * 180) / Math.PI);
  const view = dist < 6 ? 'Sangat dekat' : dist < 10 ? 'Dekat' : dist < 15 ? 'Sedang' : 'Jauh';
  const pros = [], cons = [];
  if (t.cat === 'vip') { pros.push('Area privat bersandaran tinggi', 'Layanan botol langsung ke meja'); }
  if (t.cat === 'stage') { pros.push('Paling dekat dengan DJ/panggung', 'Terlihat dari seluruh ruangan'); cons.push('Suara paling keras'); }
  if (t.cat === 'sofa') { pros.push('Nyaman untuk grup & mengobrol'); }
  if (t.cat === 'reguler') { pros.push('Harga masuk paling ringan', 'Langsung di tepi dance floor'); cons.push('Meja berdiri (high table)'); }
  if (t.cat === 'bar') { pros.push('Dekat bartender, pesanan cepat'); cons.push('Kursi bar, kapasitas kecil'); }
  if (dist > 14) cons.push('Panggung terlihat dari kejauhan');
  if (angle > 60) cons.push('Sudut pandang menyamping ke panggung');
  if (dist < 8 && t.cat !== 'stage') pros.push('Pandangan lurus ke panggung');
  return { dist: Math.max(2, dist), angle, view, pros, cons };
}

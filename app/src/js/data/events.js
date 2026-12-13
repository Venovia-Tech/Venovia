// DATA DEMO — acara, artis, dan penyelenggara fiktif. Tanggal dihitung relatif dari hari ini
// supaya demo selalu menampilkan acara mendatang.

export const EVENT_CATS = [
  { id: 'konser', label: 'Konser' },
  { id: 'festival', label: 'Festival' },
  { id: 'olahraga', label: 'Olahraga' },
  { id: 'pertunjukan', label: 'Teater & komedi' },
  { id: 'nightlife', label: 'Nightlife' },
];

const day = (offset, time) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return { date: iso, time };
};

// Peta kursi: tiap section punya baris × kolom dan kategori harga.
// Koordinat plan 0–100 × 0–80. 'stage' = panggung/lapangan.
export const SEATMAPS = {
  arena: {
    stage: { x: 50, y: 8, w: 34, h: 8, label: 'PANGGUNG' },
    sections: [
      { id: 'FA', cat: 'festival', ga: true, x: 50, y: 25, w: 40, h: 14, label: 'FESTIVAL (BERDIRI)' },
      { id: 'A1', cat: 'vip', x: 33, y: 43, rows: 5, cols: 10 },
      { id: 'A2', cat: 'vip', x: 67, y: 43, rows: 5, cols: 10 },
      { id: 'B1', cat: 'cat1', x: 14, y: 30, rows: 8, cols: 5, rot: -20 },
      { id: 'B2', cat: 'cat1', x: 86, y: 30, rows: 8, cols: 5, rot: 20 },
      { id: 'C1', cat: 'cat2', x: 25, y: 63, rows: 6, cols: 14 },
      { id: 'C2', cat: 'cat2', x: 75, y: 63, rows: 6, cols: 14 },
    ],
  },
  stadium: {
    stage: { x: 50, y: 40, w: 46, h: 26, label: 'LAPANGAN', pitch: true },
    sections: [
      { id: 'BAR', cat: 'cat1', x: 50, y: 14, rows: 5, cols: 26, label: 'Tribun Barat' },
      { id: 'TIM', cat: 'vip', x: 50, y: 66, rows: 5, cols: 26, label: 'Tribun Timur (VIP)' },
      { id: 'UTA', cat: 'cat2', x: 12, y: 40, rows: 14, cols: 5, label: 'Tribun Utara' },
      { id: 'SEL', cat: 'cat2', x: 88, y: 40, rows: 14, cols: 5, label: 'Tribun Selatan' },
    ],
  },
  theater: {
    stage: { x: 50, y: 7, w: 44, h: 7, label: 'PANGGUNG' },
    sections: [
      { id: 'ORC', cat: 'vip', x: 50, y: 26, rows: 5, cols: 20, label: 'Orchestra' },
      { id: 'MID', cat: 'cat1', x: 50, y: 45, rows: 6, cols: 22 },
      { id: 'BAL', cat: 'cat2', x: 50, y: 66, rows: 5, cols: 26, label: 'Balkon' },
    ],
  },
};

export const EVENTS = [
  {
    id: 'neon-tide-tour', title: 'Neon Tide — Asia Tour 2027', cat: 'konser', artist: 'Neon Tide (artis fiktif)', city: 'Jakarta', venue: 'Arena Gelora Demo', venueId: 'gelora-arena-senayan',
    ...day(16, '19.30'), img: 'arena-concert', organizer: 'Lumina Live (EO demo)', seatmap: 'arena', pov: 'concert', featured: true,
    desc: 'Pertunjukan arena dengan tata cahaya 360°, layar LED raksasa, dan setlist 22 lagu. Pilih kursimu lalu lihat pandangan ke panggung sebelum membayar.',
    tickets: { festival: ['Festival (berdiri)', 1250000], vip: ['VIP Seated', 2950000], cat1: ['Kategori 1 · Tribun samping', 1650000], cat2: ['Kategori 2 · Tribun belakang', 950000] },
  },
  {
    id: 'garuda-derby', title: 'Derby Nusantara: Garuda vs Samudra', cat: 'olahraga', artist: 'Klub demo', city: 'Surabaya', venue: 'Stadion Samudra Demo', venueId: 'samudra-stadium',
    ...day(9, '19.00'), img: 'football-stadium', organizer: 'Liga Demo Indonesia', seatmap: 'stadium', pov: 'stadium', featured: true,
    desc: 'Pertandingan rivalitas klasik. Peta kursi menunjukkan sudut pandang tiap tribun ke lapangan.',
    tickets: { vip: ['Tribun Timur VIP', 750000], cat1: ['Tribun Barat', 350000], cat2: ['Tribun Utara/Selatan', 150000] },
  },
  {
    id: 'bayu-jazz-evening', title: 'Bayu Quartet — Jazz Evening', cat: 'pertunjukan', artist: 'Bayu Quartet (fiktif)', city: 'Bandung', venue: 'Lumen Art Space', venueId: 'lumen-art-space',
    ...day(6, '20.00'), img: 'jazz-concert', organizer: 'Braga Sound (EO demo)', seatmap: 'theater', pov: 'concert', featured: true,
    desc: 'Konser jazz intim dengan kursi bernomor. Baris depan berjarak kurang dari 4 meter dari panggung.',
    tickets: { vip: ['Orchestra (depan)', 650000], cat1: ['Tengah', 450000], cat2: ['Balkon', 300000] },
  },
  {
    id: 'pantai-sound-fest', title: 'Pantai Sound Festival', cat: 'festival', artist: '20+ musisi (line-up demo)', city: 'Bali', venue: 'Samara Beachfront', venueId: 'samara-beach-club-venue',
    ...day(24, '15.00'), img: 'beach-festival', organizer: 'Island Pulse (EO demo)', seatmap: null, pov: 'concert', featured: true,
    desc: 'Festival tepi pantai dua panggung dari sore hingga tengah malam. Tiket berdiri (general admission) dengan area VIP deck.',
    tickets: { ga: ['General Admission · 1 hari', 850000], vip: ['VIP Deck · 1 hari', 2250000], ga2: ['General Admission · 2 hari', 1450000] },
  },
  {
    id: 'obsidian-saturdays', title: 'Obsidian Saturdays: Guest DJ', cat: 'nightlife', artist: 'DJ Kael (fiktif)', city: 'Jakarta', venue: 'Obsidian Club', clubId: 'obsidian-club',
    ...day(2, '22.00'), img: 'club-main', organizer: 'Obsidian Club', seatmap: null, pov: 'club', featured: true,
    desc: 'Malam house music dengan guest DJ. Beli tiket masuk di sini, atau pesan meja VIP lewat denah klub.',
    tickets: { ga: ['Tiket masuk (termasuk 1 minuman)', 300000], early: ['Early entry sebelum 23.00', 200000] },
  },
  {
    id: 'stand-up-semesta', title: 'Semesta Tertawa — Stand-up Special', cat: 'pertunjukan', artist: 'Raka Wiryawan (komika fiktif)', city: 'Jakarta', venue: 'Skyline Loft Sudirman', venueId: 'skyline-loft-sudirman',
    ...day(12, '19.00'), img: 'concert-silhouette', organizer: 'Komedi Kota (EO demo)', seatmap: 'theater', pov: 'concert', featured: false,
    desc: 'Rekaman spesial stand-up comedy. Kursi bernomor, pintu dibuka 60 menit sebelum acara.',
    tickets: { vip: ['Depan', 550000], cat1: ['Tengah', 375000], cat2: ['Belakang', 250000] },
  },
  {
    id: 'hoops-final', title: 'Final Liga Basket Demo', cat: 'olahraga', artist: 'Tim demo', city: 'Jakarta', venue: 'Arena Gelora Demo', venueId: 'gelora-arena-senayan',
    ...day(20, '18.30'), img: 'basketball-arena', organizer: 'Liga Basket Demo', seatmap: 'stadium', pov: 'stadium', featured: false,
    desc: 'Laga final musim reguler. Tribun Timur berada di sisi bangku pemain.',
    tickets: { vip: ['Courtside & Timur', 900000], cat1: ['Tribun Barat', 400000], cat2: ['Ujung lapangan', 200000] },
  },
  {
    id: 'rimba-akustik', title: 'Rimba Akustik di Taman', cat: 'konser', artist: 'Rimba (fiktif)', city: 'Bandung', venue: 'Cendana Garden Estate', venueId: 'cendana-garden-estate',
    ...day(30, '16.00'), img: 'lawn-festival', organizer: 'Taman Sora (EO demo)', seatmap: null, pov: 'concert', featured: false,
    desc: 'Konser akustik sore di taman. Bawa alas duduk, area piknik terbuka untuk semua pemegang tiket.',
    tickets: { ga: ['Piknik (general)', 275000], vip: ['Kursi depan + minuman', 650000] },
  },
  {
    id: 'electric-garden', title: 'Electric Garden Rave', cat: 'festival', artist: 'Line-up demo', city: 'Jakarta', venue: 'Nusantara Convention Hall', venueId: 'nusantara-convention-hall',
    ...day(38, '20.00'), img: 'festival-stage', organizer: 'Volt Collective (EO demo)', seatmap: null, pov: 'concert', featured: false,
    desc: 'Festival musik elektronik indoor dengan tiga ruang dan produksi visual imersif.',
    tickets: { ga: ['General Admission', 950000], vip: ['VIP Balcony', 2400000] },
  },
  {
    id: 'velvet-soul-night', title: 'Velvet Soul Night', cat: 'nightlife', artist: 'The Velvet Band (fiktif)', city: 'Jakarta', venue: 'The Velvet Room', clubId: 'velvet-room',
    ...day(4, '20.30'), img: 'jazz-lounge', organizer: 'The Velvet Room', seatmap: null, pov: 'club', featured: false,
    desc: 'Malam soul & R&B dengan band. Cover charge, atau pesan sofa lewat denah lounge.',
    tickets: { ga: ['Cover charge', 150000] },
  },
  {
    id: 'symphony-under-lights', title: 'Simfoni di Bawah Cahaya', cat: 'pertunjukan', artist: 'Orkestra Kota (fiktif)', city: 'Yogyakarta', venue: 'Kencana Heritage Hall', venueId: 'kencana-heritage-hall',
    ...day(45, '19.30'), img: 'grand-ballsaal', organizer: 'Klasik Nusantara (EO demo)', seatmap: 'theater', pov: 'ballroom', featured: false,
    desc: 'Konser musik klasik dengan kursi bernomor di aula heritage.',
    tickets: { vip: ['Orchestra', 750000], cat1: ['Tengah', 500000], cat2: ['Balkon', 300000] },
  },
  {
    id: 'live-in-the-park', title: 'Rock in the Park Vol. 3', cat: 'konser', artist: 'Kolektif band demo', city: 'Surabaya', venue: 'Pelita Expo Center', venueId: 'pelita-exhibition-center',
    ...day(27, '17.00'), img: 'park-concert', organizer: 'Arus Musik (EO demo)', seatmap: 'arena', pov: 'concert', featured: false,
    desc: 'Konser rock dengan festival area dan tribun duduk.',
    tickets: { festival: ['Festival', 450000], vip: ['VIP Seated', 1200000], cat1: ['Tribun samping', 650000], cat2: ['Tribun belakang', 350000] },
  },
];

export const CAT_COLORS = { vip: '#c9a45c', festival: '#e0795a', cat1: '#2f8cf0', cat2: '#36b5a2', ga: '#2f8cf0', ga2: '#36b5a2', early: '#8f7cf0' };

export const findEvent = (id) => EVENTS.find((e) => e.id === id);
export const eventCatLabel = (id) => EVENT_CATS.find((c) => c.id === id)?.label || id;
export const minTicket = (e) => Math.min(...Object.values(e.tickets).map((t) => t[1]));

// Kursi terjual (demo, deterministik)
// Mode live: kursi yang sudah ditahan/terjual menurut database. eventId → Set(label kursi)
export const LIVE_TAKEN = new Map();
export function seatSold(eventId, seatId) {
  const live = LIVE_TAKEN.get(eventId);
  if (live) return live.has(seatId);
  let h = 2166136261;
  for (const ch of `${eventId}|${seatId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 100) < 34;
}

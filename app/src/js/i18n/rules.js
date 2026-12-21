// Pola untuk teks dinamis (angka, tanggal, nama) — dipakai bersama kamus en.js.
// Setiap aturan: [regex, (match, t) => string|null]; t() menerjemahkan potongan lain lewat kamus
// (null bila tidak dikenal; aturan lalu mengembalikan null supaya tidak muncul teks campuran).
const UNIT = {
  tamu: ['guest', 'guests'], orang: ['person', 'people'], kursi: ['seat', 'seats'], meja: ['table', 'tables'],
  tempat: ['venue', 'venues'], acara: ['event', 'events'], hasil: ['result', 'results'], jam: ['hour', 'hours'],
  menit: ['minute', 'minutes'], hari: ['day', 'days'], tiket: ['ticket', 'tickets'], booth: ['booth', 'booths'],
  venue: ['venue', 'venues'], klub: ['club', 'clubs'], kota: ['city', 'cities'], bulan: ['month', 'months'],
  minggu: ['week', 'weeks'], malam: ['night', 'nights'], foto: ['photo', 'photos'], ulasan: ['review', 'reviews'],
  kategori: ['category', 'categories'], pesanan: ['order', 'orders'], permintaan: ['request', 'requests'],
  sofa: ['sofa', 'sofas'], lantai: ['floor', 'floors'], ruang: ['room', 'rooms'], kamar: ['room', 'rooms'],
  pintu: ['gate', 'gates'], panggung: ['stage', 'stages'], layar: ['screen', 'screens'], baris: ['row', 'rows'],
  zona: ['zone', 'zones'], tingkat: ['level', 'levels'], bintang: ['star', 'stars'], mitra: ['partner', 'partners'],
  duduk: ['seated', 'seated'], berdiri: ['standing', 'standing'], kendaraan: ['vehicle', 'vehicles'], mobil: ['car', 'cars'],
};
const plural = (n, w) => {
  const u = UNIT[w.toLowerCase()];
  if (!u) return null;
  const one = /^1$/.test(n.trim());
  return one ? u[0] : u[1];
};
const DAYN = { Senin: 'Monday', Selasa: 'Tuesday', Rabu: 'Wednesday', Kamis: 'Thursday', Jumat: 'Friday', Sabtu: 'Saturday', Minggu: 'Sunday' };
const day = (s) => s.split(/\s*([–-])\s*/).map((x) => DAYN[x] || x).join('');
const STATUS = { 'sudah dipesan': 'booked', 'sedang ditahan': 'on hold', 'sudah lewat': 'past', tersedia: 'available' };

export const RULES = [
  [/^(.+): (sudah dipesan|sedang ditahan|sudah lewat|tersedia)$/, (m) => `${m[1]}: ${STATUS[m[2]]}`],
  [/^(\d[\d.,]*(?:\s*[–-]\s*\d[\d.,]*)?\+?)\s+([a-z]+)(.*)$/i, (m, t) => {
    const u = plural(m[1].split(/[–-]/).pop(), m[2]);
    if (!u) return null;
    const rest = m[3].trim();
    const r = rest ? t(rest) : '';
    return r == null ? null : `${m[1]} ${u}${r ? ' ' + r : ''}`;
  }],
  [/^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu)(\s*[–-]\s*(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu))?$/, (m) => day(m[0])],
  [/^Balas < (\d+) (jam|hari|menit)$/, (m) => `Replies < ${m[1]} ${plural(m[1], m[2])}`],
  // Tombol jumlah tiket: nama kategori sering berupa nama diri, jadi boleh tidak diterjemahkan.
  [/^Tambah (.+)$/, (m, t) => `Add ${t(m[1]) ?? m[1]}`],
  [/^Kurangi (.+)$/, (m, t) => `Remove ${t(m[1]) ?? m[1]}`],
  [/^mulai (Rp.+)$/i, (m) => `from ${m[1]}`],
  [/^(Rp[\d.,]+\s?[A-Za-z]*) per (malam|acara|orang|jam|hari|meja)$/, (m) => `${m[1]} per ${{ malam: 'night', acara: 'event', orang: 'person', jam: 'hour', hari: 'day', meja: 'table' }[m[2]]}`],
  [/^Meja (.+)$/, (m, t) => (/^[A-Z0-9-]+$/.test(m[1]) ? `Table ${m[1]}` : null)],
  [/^Kursi (.+)$/, (m) => (/^[A-Z0-9-]+$/.test(m[1]) ? `Seat ${m[1]}` : null)],
  [/^[Bb]aris (.+)$/, (m) => `Row ${m[1]}`],
  [/^Lantai (\d+)$/, (m) => `Floor ${m[1]}`],
  [/^Halaman (\d+)$/, (m) => `Page ${m[1]}`],
  [/^maks\.? (.+)$/i, (m, t) => { const x = /^\d|^Rp/.test(m[1]) ? m[1] : t(m[1]); return x == null ? null : `max ${x}`; }],
  [/^min\.? (.+)$/i, (m, t) => (/^\d|^Rp/.test(m[1]) ? `min ${m[1]}` : null)],
  [/^Simpan (.+) ke favorit$/, (m) => `Save ${m[1]} to favourites`],
  [/^Hapus (.+) dari favorit$/, (m) => `Remove ${m[1]} from favourites`],
  [/^([\d.,]+) m ke (.+)$/i, (m, t) => `${m[1]} m to the ${t(m[2]) ?? m[2]}`],
  [/^Ke (.+)$/i, (m, t) => `To the ${t(m[1]) ?? m[1]}`],
  [/^s\/d (.+)$/, (m, t) => { const x = t(m[1]); return x == null ? null : `up to ${x}`; }],
  [/^(?:Venue )?[Mm]embalas (?:dalam kurang dari|<) (\d+) (jam|hari|menit)$/, (m) => `${/^V/.test(m[0]) ? 'The venue replies in under' : 'Replies <'} ${m[1]} ${plural(m[1], m[2])}`],
  [/^dalam kurang dari (\d+) (jam|hari|menit)$/, (m) => `in under ${m[1]} ${plural(m[1], m[2])}`],
  [/^< (\d+) (jam|hari|menit)$/, (m) => `< ${m[1]} ${plural(m[1], m[2])}`],
  [/^Lihat (\d+) foto$/, (m) => `See ${m[1]} photos`],
  [/^Buka foto (\d+)$/, (m) => `Open photo ${m[1]}`],
  [/^(.+), foto (\d+) \(ilustrasi\)$/, (m) => `${m[1]}, photo ${m[2]} (illustration)`],
  [/^(.+) — Sewa venue di (.+) \| VENOVIA$/, (m) => `${m[1]} — Venue hire in ${m[2]} | VENOVIA`],
  [/^(.+) — Reservasi meja & VIP di (.+) \| VENOVIA$/, (m) => `${m[1]} — Table & VIP reservations in ${m[2]} | VENOVIA`],
  [/^(.+) — Tiket di (.+) \| VENOVIA$/, (m) => `${m[1]} — Tickets at ${m[2]} | VENOVIA`],
  [/^Denah (.+)$/, (m, t) => { const x = t(m[1]); return x != null ? `${x} floor plan` : /^[A-Z]/.test(m[1]) ? `${m[1]} floor plan` : null; }],
  [/^Peta kursi ([A-Z].+)$/, (m) => `${m[1]} seat map`],
  [/^Lanjut reservasi meja (.+)$/, (m) => `Continue reserving table ${m[1]}`],
  [/^≈ (Rp\S+) per orang\.?$/, (m) => `≈ ${m[1]} per person.`],
  [/^Dress code: (.+)$/, (m, t) => `Dress code: ${t(m[1]) ?? m[1]}`],
  [/^(.+), (\d\d\.\d\d–\d\d\.\d\d)\. Reservasi meja dihormati hingga 60 menit setelah jam datang yang dipilih\.$/, (m, t) => `${t(m[1]) ?? m[1]}, ${m[2]}. Table reservations are held for up to 60 minutes after the chosen arrival time.`],
  [/^(.+)\. Venue dan alamat pada versi demo bersifat ilustrasi\.$/, (m) => `${m[1]}. Venues and addresses in the demo version are illustrative.`],
  [/^(.+)\. Penyelenggara bertanggung jawab atas pelaksanaan acara; VENOVIA menyediakan pemesanan \(versi live\)\.$/, (m, t) => `${t(m[1]) ?? m[1]}. The organiser is responsible for running the event; VENOVIA provides booking (live version).`],
  [/^(.+) \((fiktif|komika fiktif|artis fiktif)\)$/, (m) => `${m[1]} (fictional${m[2] === 'fiktif' ? '' : m[2] === 'komika fiktif' ? ' comedian' : ' artist'})`],
  [/^(.+) \(EO demo\)$/, (m) => `${m[1]} (demo organiser)`],
  [/^Ingin meja atau sofa\? Pesan lewat denah (.+), lengkap dengan pandangan 3D dari meja\.$/, (m) => `Want a table or sofa? Book on the ${m[1]} floor plan, with a 3D view from the table.`],
  [/^Acara ini tanpa kursi bernomor\. Pratinjau di samping adalah ilustrasi panggung standar dari area depan, bukan layout (.+) yang sebenarnya\.$/, (m) => `This event has no numbered seats. The preview alongside is an illustration of a standard stage from the front area, not the actual layout of ${m[1]}.`],
  [/^(\d+)\+ · (.+)$/, (m, t) => `${m[1]}+ · ${t(m[2]) ?? m[2]}`],
  [/^(\d+) (\S.*)$/, (m, t) => { const x = t(m[2]); return x == null ? null : `${m[1]} ${x}`; }],
  [/^meja tersedia ((?:(?! untuk ).)+)$/, (m) => `tables available ${m[1]}`],
  [/^meja tersedia (.+?) untuk (\d+) orang$/, (m) => `tables available ${m[1]} for ${m[2]} ${plural(m[2], 'orang')}`],
  [/^[Kk]ursi ([A-Z0-9-]+(?:, [A-Z0-9-]+)+)$/, (m) => `seats ${m[1]}`],
  [/^(\d+)× (.+)$/, (m, t) => `${m[1]}× ${t(m[2]) ?? m[2]}`],
  [/^Tanggal (.+?) dipilih( \(sedang ditahan tamu lain, kamu masuk antrean\))?$/, (m) => `Date ${m[1]} selected${m[2] ? ' (on hold for another guest, you are on the waitlist)' : ''}`],
  [/^Meja (\S+) sudah dipesan\. Pilih meja lain\.$/, (m) => `Table ${m[1]} is already booked. Choose another table.`],
  [/^Terima kasih, (.+?)\. Pada versi live, tim VENOVIA menghubungi (.+?) dalam 1 hari kerja untuk menjadwalkan onboarding (.+)\.$/, (m) => `Thank you, ${m[1]}. In the live version, the VENOVIA team contacts ${m[2]} within 1 business day to schedule onboarding for ${m[3]}.`],
  [/^Terima kasih, (.+) \(demo\)$/, (m) => `Thank you, ${m[1]} (demo)`],
  [/^Pada versi live, tim VENOVIA membalas ke (.+)\.$/, (m) => `In the live version, the VENOVIA team replies to ${m[1]}.`],
  [/^Pada versi live, kami mengabari (.+) saat pemesanan nyata dibuka\.$/, (m) => `In the live version, we notify ${m[1]} when real booking opens.`],
  [/^Pada versi live, kami mengirim tautan aktivasi akun ke (.+)\.$/, (m) => `In the live version, we send an account activation link to ${m[1]}.`],
  [/^\. Pada versi live, setelah pembayaran terverifikasi, e-ticket dengan kode unik dikirim ke (.+)\.$/, (m) => `. In the live version, once payment is verified, an e-ticket with a unique code is sent to ${m[1]}.`],
  [/^(Permintaan ini|Reservasi ini|Pesanan ini|Pendaftaran ini|Pesan ini|Permintaan penawaran ini) belum terhubung ke sistem venue atau pembayaran, jadi belum ada yang terkirim atau ditagihkan\. Data hanya tersimpan di perangkat ini \(lihat$/, (m) => `${{ 'Permintaan ini': 'This request', 'Reservasi ini': 'This reservation', 'Pesanan ini': 'This order', 'Pendaftaran ini': 'This sign-up', 'Pesan ini': 'This message', 'Permintaan penawaran ini': 'This quote request' }[m[1]]} is not connected to a venue or payment system yet, so nothing has been sent or charged. The data is only saved on this device (see`],
  [/^menerima permintaan ini dan mengonfirmasi lewat WhatsApp ke (.+?)\. Setelah dikonfirmasi, kamu membayar deposit (Rp[\d.,]+[A-Za-z]*)\.$/, (m) => `accepts this request and confirms via WhatsApp to ${m[1]}. Once confirmed, you pay a deposit of ${m[2]}.`],
  [/^Biaya layanan \(contoh, (Rp[\d.,]+)\/tiket\)$/, (m) => `Service fee (example, ${m[1]}/ticket)`],
  [/^Pesan: (.+)$/, (m, t) => `Message: ${t(m[1]) ?? m[1]}`],
  [/^±?([\d.,]+) m dari panggung$/, (m) => `${m[0].startsWith('±') ? '±' : ''}${m[1]} m from the stage`],
  [/^Meja tamu baris ke-(\d+)$/, (m) => `Guest table, row ${m[1]}`],
];

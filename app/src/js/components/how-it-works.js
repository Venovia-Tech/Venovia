// Cara kerja per peran + formulir akses awal (halaman Tentang).
import { $, $$, esc, url, todayISO, refCode, store, fmtDate } from '../core/util.js';
import { validate, formData, modal, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';

// ---------- Cara kerja per peran ----------
const HOW = {
  tamu: { label: 'Untuk tamu', steps: [
    ['Cari', 'Pilih pengalaman, kota, dan tanggal. Saring berdasarkan kapasitas, harga, atau kategori.'],
    ['Lihat dulu', 'Buka galeri, denah meja atau peta kursi, lalu cek pandangan POV 3D dari posisimu.'],
    ['Pesan', 'Isi data tamu. Harga, deposit, dan ketentuan tampil lengkap sebelum konfirmasi.'],
    ['Datang', 'Tunjukkan kode QR di pintu masuk. Riwayat pesanan tersimpan di akunmu.'],
  ], foot: ['Mulai dari venue, meja, atau acara.', 'Mulai cari', 'venue/'] },
  venue: { label: 'Partner venue', steps: [
    ['Daftar', 'Isi profil hotel, klub, restoran, atau venue. Pilot gratis 1 bulan.'],
    ['Pasang listing', 'Unggah foto, kapasitas, paket harga, dan denah meja. Tim kami bantu siapkan POV 3D.'],
    ['Terima pesanan', 'Kelola ketersediaan, permintaan penawaran, dan reservasi dari satu dasbor.'],
    ['Check-in & laporan', 'Scan QR tamu di pintu. Komisi hanya dihitung saat tamu hadir atau acara berjalan.'],
  ], foot: ['Tanpa biaya bulanan dan tanpa biaya setup.', 'Jadi partner', 'mitra/#daftar'] },
  eo: { label: 'Penyelenggara acara', steps: [
    ['Buat acara', 'Masukkan detail acara, kategori tiket, kuota, dan peta kursi venue.'],
    ['Jual tiket', 'Tamu memilih kategori atau kursi dan melihat pandangan ke panggung sebelum membeli.'],
    ['Pantau penjualan', 'Lihat tiket terjual dan pendapatan secara langsung di dasbor penyelenggara.'],
    ['Scan di pintu', 'E-tiket ber-QR diperiksa lewat halaman scan check-in, tanpa alat tambahan.'],
  ], foot: ['Untuk EO, promotor, dan pengelola venue acara.', 'Hubungi tim partner', 'mitra/?aud=eo'] },
};
function renderHow(k) {
  const h = HOW[k];
  $('[data-how-steps]').innerHTML = h.steps.map(([b, t]) => `<div class="how-step"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  $('[data-how-foot]').innerHTML = `<span class="muted">${esc(h.foot[0])}</span><a class="arrow-link" href="${h.foot[2].startsWith('#') ? h.foot[2] : url(h.foot[2])}">${esc(h.foot[1])}</a>`;
  $$('[data-how-tabs] button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.how === k)));
}
$('[data-how-tabs]').innerHTML = Object.entries(HOW).map(([k, h]) => `<button role="tab" data-how="${k}">${esc(h.label)}</button>`).join('');
$('[data-how-tabs]').addEventListener('click', (e) => { const b = e.target.closest('[data-how]'); if (b) renderHow(b.dataset.how); });
renderHow('tamu');

// ---------- Akses awal ----------
const wl = $('[data-waitlist]');
if (CONFIG.waitlistUrl) {
  wl.outerHTML = `<a class="btn btn-primary" href="${esc(CONFIG.waitlistUrl)}" target="_blank" rel="noopener" style="justify-self:start">Daftar akses awal</a>`;
} else {
  wl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate(wl)) return;
    const d = formData(wl);
    const code = refCode('VAW');
    store.addActivity({ type: 'kontak', code, title: 'Daftar akses awal', detail: `${d.want} · ${fmtDate(todayISO())}`, link: '', status: 'Demo — belum dikirim' });
    modal(`<div class="success-ic">${ICON.check}</div><h2 style="font-size:1.5rem">Terima kasih, ${esc(d.name)} (demo)</h2>
      <p class="muted">Pada versi live, kami mengabari ${esc(d.whatsapp)} saat pemesanan nyata dibuka.</p>
      ${demoNote('Pendaftaran ini')}<button class="btn btn-primary" data-close style="justify-self:start">Tutup</button>`);
    wl.reset();
  });
}

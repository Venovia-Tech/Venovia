import { $, $$, esc, params, setParams, refCode, store } from '../core/util.js';
import { modal, validate, formData, demoNote, observeReveal } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';

const AUD = {
  klub: {
    tab: 'Klub, lounge & bar',
    title: 'Jual meja VIP dari denah, bukan dari chat panjang.',
    points: ['Denah interaktif dengan status meja per tanggal', 'Min. spend & deposit per meja, aturan jam dan tanggal tutup', 'Pratinjau 3D dari tiap meja ke DJ atau panggung', 'Check-in tamu dengan kode booking', 'Laporan meja terisi, no-show, dan pendapatan'],
    kpis: [['Meja terisi', '18/24'], ['Deposit masuk', 'Rp42 jt'], ['No-show', '1'], ['Rating', '4,8']],
    rows: [['VTB-7Q2', 'V2 · VIP booth', '23.00', 'Dikonfirmasi'], ['VTB-8KD', 'S1 · Meja panggung', '22.30', 'Menunggu'], ['VTB-2LM', 'L3 · Sofa', '23.30', 'Check-in'], ['VTB-5RX', 'R4 · High table', '00.00', 'Dikonfirmasi']],
  },
  venue: {
    tab: 'Venue & ballroom',
    title: 'Permintaan penawaran yang sudah lengkap sejak awal.',
    points: ['Kalender ketersediaan dan tanggal tutup', 'Paket, layout, dan kapasitas yang jelas', 'Tur 3D ruangan untuk calon klien', 'Inbox penawaran: tanggal, jumlah tamu, jenis acara, anggaran', 'Komisi hanya bila acara terlaksana'],
    kpis: [['Permintaan', '27'], ['Survei lokasi', '9'], ['Booking', '4'], ['Rata respons', '3 jam']],
    rows: [['VNU-3PA', 'Pernikahan · 600 tamu', '14 Feb', 'Penawaran dikirim'], ['VNU-9TK', 'Gathering kantor · 250', '22 Jan', 'Survei'], ['VNU-1ZX', 'Seminar · 400', '5 Mar', 'Baru'], ['VNU-6QE', 'Launching · 150', '18 Jan', 'Booking']],
  },
  eo: {
    tab: 'Penyelenggara acara',
    title: 'Tiket dengan peta kursi dan "lihat dari kursi".',
    points: ['Peta kursi & kategori tiket, termasuk area berdiri', 'Penahanan kursi otomatis selama checkout', 'Pratinjau pandangan dari kursi untuk pembeli', 'Scan e-ticket di pintu masuk', 'Laporan penjualan per kategori secara langsung'],
    kpis: [['Tiket terjual', '6.420'], ['Kapasitas', '78%'], ['VIP terjual', '92%'], ['Pendapatan', 'Rp8,1 M']],
    rows: [['Festival', '2.900 / 3.500', '83%', 'Aktif'], ['VIP Seated', '920 / 1.000', '92%', 'Hampir habis'], ['Kategori 1', '1.600 / 2.400', '67%', 'Aktif'], ['Kategori 2', '1.000 / 1.800', '56%', 'Aktif']],
  },
};

const p = params();
let aud = AUD[p.aud] ? p.aud : 'klub';
const tabs = $('[data-aud]');
tabs.innerHTML = Object.entries(AUD).map(([k, a]) => `<button role="tab" data-a="${k}" aria-selected="false">${esc(a.tab)}</button>`).join('');

function render() {
  const a = AUD[aud];
  $$('[data-a]', tabs).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.a === aud)));
  $('[data-aud-body]').innerHTML = `<h2>${esc(a.title)}</h2><ul class="list-check" style="grid-template-columns:1fr">${a.points.map((x) => `<li><span style="width:20px;height:20px;color:var(--blue);flex:none">${ICON.check}</span>${esc(x)}</li>`).join('')}</ul>
    <div class="row"><a class="btn btn-primary" href="#daftar">Daftar pilot gratis</a><a class="btn btn-ghost" href="#harga">Lihat biaya</a></div>`;
  const head = aud === 'eo' ? ['Kategori', 'Terjual', 'Persentase', 'Status'] : aud === 'venue' ? ['Kode', 'Acara', 'Tanggal', 'Status'] : ['Kode', 'Meja', 'Jam datang', 'Status'];
  $('[data-dash]').innerHTML = `<div class="dash-kpis">${a.kpis.map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('')}</div>
    <table class="dash-table"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${a.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <span class="xs" style="color:var(--muted-dark)">Angka contoh untuk ilustrasi, bukan data mitra nyata.</span>`;
  $('#p-type').value = aud === 'klub' ? 'klub' : aud;
  setParams({ aud });
}
tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) { aud = b.dataset.a; render(); } });
render();

$('[data-faq]').innerHTML = [
  ['Apakah ada biaya untuk mulai?', 'Tidak. Tidak ada biaya bulanan maupun setup. Mitra awal mendapat pilot gratis 1 bulan.'],
  ['Kapan komisi ditagih?', 'Meja: 10% dari deposit, hanya saat tamu check-in. Sewa venue: 5% dari nilai booking (maks. Rp5 jt per acara), hanya bila acara terlaksana. Pemesanan dari link milik venue sendiri: 0%.'],
  ['Siapa yang membuat denah dan pratinjau 3D?', 'Tim VENOVIA membantu berdasarkan denah dan foto yang kamu kirim. Kamu meninjau dan menyetujui sebelum tayang.'],
  ['Apakah saya tetap bisa menerima reservasi lewat WhatsApp?', 'Bisa. VENOVIA membantu merapikan alur dan menyatukan jadwal, bukan menggantikan saluran yang sudah jalan.'],
  ['Bagaimana dengan deposit dan pembayaran?', 'Versi live akan memakai payment gateway berlisensi di Indonesia. Situs ini masih versi demo, belum ada pembayaran yang diproses.'],
].map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');

$('[data-get]').innerHTML = ['Listing & denah interaktif', 'Pratinjau 3D dari denah', 'Dasbor reservasi', 'Pendampingan onboarding', 'Laporan mingguan'].map((x) => `<li><span style="width:18px;height:18px;color:var(--blue);flex:none">${ICON.check}</span>${x}</li>`).join('');
$('[data-get]').style.gridTemplateColumns = '1fr';
const direct = [];
if (CONFIG.whatsapp) direct.push(`<a class="btn btn-dark btn-sm" href="https://wa.me/${encodeURIComponent(CONFIG.whatsapp)}?text=${encodeURIComponent('Halo VENOVIA, saya tertarik program pilot mitra.')}" target="_blank" rel="noopener">Chat WhatsApp</a>`);
if (CONFIG.email) direct.push(`<a class="btn btn-ghost btn-sm" href="mailto:${encodeURIComponent(CONFIG.email)}?subject=${encodeURIComponent('Pilot mitra VENOVIA')}">Kirim email</a>`);
$('[data-direct]').innerHTML = direct.length ? `<div class="row">${direct.join('')}</div>` : '<p class="xs muted">Kontak resmi (WhatsApp/email) akan ditampilkan di sini setelah diisi di pengaturan situs.</p>';

$('[data-form]').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!validate(form)) return;
  const d = formData(form);
  const code = refCode('VMT');
  store.addActivity({ type: 'mitra', code, title: `Pendaftaran mitra: ${d.business}`, detail: `${d.city}${d.capacity ? ' · kapasitas ' + d.capacity : ''}`, link: 'mitra/#daftar', status: 'Demo — belum dikirim' });
  modal(`<div class="success-ic">${ICON.check}</div><h2 style="font-size:1.5rem">Pendaftaran tercatat (demo)</h2>
    <p class="muted">Terima kasih, ${esc(d.name)}. Pada versi live, tim VENOVIA menghubungi ${esc(d.whatsapp)} dalam 1 hari kerja untuk menjadwalkan onboarding ${esc(d.business)}.</p>
    <div><span class="xs muted">Kode referensi</span><br><span class="ref-code">${code}</span></div>
    ${demoNote('Pendaftaran ini')}
    ${direct.length ? `<p class="small">Ingin cepat? Hubungi kami langsung:</p><div class="row">${direct.join('')}</div>` : ''}
    <button class="btn btn-primary" data-close style="justify-self:start">Tutup</button>`);
  form.reset();
  render();
});
observeReveal();

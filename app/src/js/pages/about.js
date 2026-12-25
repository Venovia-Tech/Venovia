import { $, esc, img } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import '../components/how-it-works.js';
import credits from '../data/photo-credits.json';

const rows = [
  ['Pencarian, filter, dan halaman detail', 'Berfungsi', 'ok', 'Data contoh di dalam situs'],
  ['Denah meja & peta kursi interaktif', 'Berfungsi', 'ok', 'Ketersediaan adalah simulasi'],
  ['Pratinjau POV 3D dari meja/kursi', 'Berfungsi', 'ok', 'Ruangan berupa ilustrasi, bukan pemindaian'],
  ['Favorit & "Aktivitas saya"', 'Berfungsi lokal', 'ok', 'Tersimpan di browser perangkat ini saja'],
  ['Permintaan penawaran venue', 'Simulasi', 'warn', 'Belum terkirim ke venue'],
  ['Reservasi meja & deposit', 'Simulasi', 'warn', 'Belum ada konfirmasi atau pembayaran'],
  ['Checkout tiket', 'Simulasi', 'warn', 'Tidak ada pembayaran, tidak ada e-ticket sah'],
  ['Akun, login, OTP', 'Belum dibuat', 'bad', 'Butuh backend'],
  ['Dasbor mitra', 'Mockup', 'bad', 'Tampilan contoh di halaman Mitra'],
];
$('[data-status]').innerHTML = `<thead><tr><th scope="col">Fitur</th><th scope="col">Status</th><th scope="col">Catatan</th></tr></thead><tbody>${rows
  .map(([f, s, c, n]) => `<tr><td><b>${esc(f)}</b></td><td><span class="badge ${c}">${esc(s)}</span></td><td class="muted">${esc(n)}</td></tr>`).join('')}</tbody>`;

$('[data-credits]').innerHTML = credits.map((c) => `<div class="card-panel row" style="gap:14px;align-items:flex-start;padding:14px;flex-wrap:nowrap">
  <img src="${img(c.file, 'sm')}" alt="" loading="lazy" width="72" height="54" style="width:72px;height:54px;object-fit:cover;border-radius:8px;flex:none">
  <div class="xs" style="min-width:0"><a class="link" href="${esc(c.source)}" target="_blank" rel="noopener" style="word-break:break-word">${esc(c.title.replace(/^File:/, '').replace(/\.(jpe?g|png)$/i, ''))}</a><br><span class="muted">${esc(c.author)} · ${esc(c.license)}</span></div></div>`).join('');
observeReveal();

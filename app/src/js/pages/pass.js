// QR dari tautan WhatsApp. Token ada setelah tanda # sehingga tidak pernah terkirim ke server situs; QR digambar di perangkat.
import { $, url } from '../core/util.js';
import '../core/ui.js';

const box = $('[data-pass]');
const token = decodeURIComponent(location.hash.slice(1));
if (!/^[\w.-]{20,200}$/.test(token)) {
  box.innerHTML = `<h1 style="font-size:1.4rem">Tautan QR tidak lengkap</h1><p class="muted">Buka lagi tautan dari pesan WhatsApp VENOVIA, atau lihat pesanan di akunmu.</p><a class="btn btn-primary" href="${url('saya/')}">Buka akun</a>`;
} else {
  const { default: QR } = await import('qrcode');
  box.innerHTML = `<h1 style="font-size:1.4rem">QR reservasi</h1><div data-qr style="background:#fff;padding:20px;border-radius:18px"></div><p>Tunjukkan QR ini ke petugas di pintu masuk.</p><p class="small muted">Jangan bagikan tautan ini. Siapa pun yang memegangnya bisa memakai QR ini, dan QR hanya berlaku satu kali.</p>`;
  $('[data-qr]', box).innerHTML = await QR.toString(token, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
}

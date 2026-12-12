import{$ as p,s as o,p as w,e as s,f as x,r as d,u as r,v as I,a as T,b as j,c as q,I as y,d as S}from"./ui-Dabu64VU.js";import{f as D}from"./events-DxbppFlh.js";const b=p("[data-body]");let e=null;try{e=JSON.parse(o.get("venovia.order")||w().o||"null")}catch{e=null}const t=e&&D(e.eventId);function h(i,l){p("[data-hold]").hidden=!0,b.innerHTML=`<div class="empty"><div style="width:48px;height:48px">${y.ticket}</div><b>${s(i)}</b><p class="small">${s(l)}</p><a class="btn btn-primary btn-sm" href="${t?r("acara/detail.html?id="+t.id):r("acara/")}">${t?"Pilih tiket lagi":"Lihat acara"}</a></div>`}var f;!e||!t||!((f=e.items)!=null&&f.length)?h("Belum ada pesanan","Pilih acara dan tiket terlebih dahulu."):Date.now()>e.expires?(o.del("venovia.order"),h("Waktu penahanan habis","Kursi sudah dilepas kembali. Silakan pilih ulang.")):M();function M(){const i=e.items.reduce((a,n)=>a+n.qty,0),m=e.items.reduce((a,n)=>a+n.price*n.qty,0)+e.fee*i;b.innerHTML=`<div class="detail-layout">
    <form class="stack" style="gap:28px" data-form novalidate>
      <div class="notice"><b>Versi demo.</b> Halaman ini menunjukkan alur checkout. Tidak ada pembayaran yang diproses dan tidak ada e-ticket sah yang diterbitkan.</div>
      <fieldset class="stack" style="border:0;padding:0;margin:0;gap:14px">
        <legend><h2 style="font-size:1.3rem">1. Data pemesan</h2></legend>
        <div class="form-grid">
          <div class="field"><label for="c-name">Nama lengkap (sesuai identitas)</label><input class="input" id="c-name" name="name" autocomplete="name" data-req="Isi nama lengkap"><span class="err"></span></div>
          <div class="field"><label for="c-email">Email (e-ticket dikirim ke sini)</label><input class="input" id="c-email" name="email" type="email" autocomplete="email" data-req="Isi email"><span class="err"></span></div>
          <div class="field"><label for="c-wa">Nomor WhatsApp</label><input class="input" id="c-wa" name="whatsapp" inputmode="tel" autocomplete="tel" placeholder="0812…" data-req="Isi nomor WhatsApp" data-phone><span class="err"></span></div>
        </div>
      </fieldset>
      <fieldset class="stack" style="border:0;padding:0;margin:0;gap:12px">
        <legend><h2 style="font-size:1.3rem">2. Metode pembayaran</h2></legend>
        <p class="small muted">Belum terhubung ke payment gateway. Pilihan di bawah hanya contoh tampilan.</p>
        <div class="grid grid-2" style="gap:10px">
          ${[["va","Virtual account bank"],["qris","QRIS"],["ewallet","E-wallet"],["card","Kartu kredit/debit"]].map(([a,n],u)=>`<label class="check card-panel" style="padding:14px 16px"><input type="radio" name="pay" value="${a}" ${u===0?"checked":""}><span><b>${n}</b><br><span class="xs muted">Demo · tidak aktif</span></span></label>`).join("")}
        </div>
      </fieldset>
      <label class="check"><input type="checkbox" name="agree" data-req="Centang untuk melanjutkan"><span>Saya menyetujui ketentuan tiket dan memahami bahwa ini <b>pesanan demo</b> tanpa pembayaran.<span class="err" style="display:block"></span></span></label>
      <button class="btn btn-primary" type="submit" style="justify-self:start">Buat pesanan demo</button>
    </form>
    <aside class="sticky"><div class="booking-card">
      <b>${s(t.title)}</b>
      <span class="small muted">${x(t.date)} · ${s(t.time)} · ${s(t.venue)}, ${s(t.city)}</span>
      ${e.items.map(a=>`<div class="sum-row"><span>${a.qty}× ${s(a.label)}${a.seats.length?`<br><span class="xs muted">Kursi ${a.seats.map(s).join(", ")}</span>`:""}</span><b>${d(a.price*a.qty)}</b></div>`).join("")}
      <div class="sum-row"><span class="muted">Biaya layanan (contoh)</span><span>${d(e.fee*i)}</span></div>
      <div class="sum-row total"><span>Total</span><span>${d(m)}</span></div>
      <a class="small" href="${r("acara/detail.html?id="+t.id)}">Ubah tiket</a>
    </div></aside>
  </div>`,p("[data-form]").addEventListener("submit",a=>{a.preventDefault();const n=a.currentTarget;if(!I(n))return;const u=T(n),k=j("VTK"),c=e.items.flatMap($=>$.seats);q.addActivity({type:"tiket",code:k,title:t.title,detail:`${i} tiket · ${d(m)}${c.length?" · kursi "+c.join(", "):""}`,link:`acara/detail.html?id=${t.id}`,status:"Demo — tidak dibayar"}),o.del("venovia.order"),clearInterval(v),p("[data-hold]").hidden=!0,b.innerHTML=`<div class="card-panel stack" style="max-width:640px;margin:0 auto;gap:16px;text-align:left">
      <div class="success-ic">${y.check}</div>
      <h2 style="font-size:1.6rem">Pesanan demo dibuat</h2>
      <p class="muted">Tidak ada pembayaran yang ditarik dan <b>belum ada e-ticket sah</b>. Pada versi live, setelah pembayaran terverifikasi, e-ticket dengan kode unik dikirim ke ${s(u.email)}.</p>
      <div><span class="xs muted">Kode referensi demo</span><br><span class="ref-code">${k}</span></div>
      <div class="sum-row"><span>${s(t.title)}</span><b>${i} tiket</b></div>
      ${c.length?`<div class="sum-row"><span>Kursi</span><b>${c.map(s).join(", ")}</b></div>`:""}
      <div class="sum-row total"><span>Total (tidak ditagih)</span><span>${d(m)}</span></div>
      ${S("Pesanan ini")}
      <div class="row"><a class="btn btn-primary" href="${r("saya/")}">Lihat aktivitas saya</a><a class="btn btn-ghost" href="${r("acara/")}">Cari acara lain</a></div>
    </div>`,window.scrollTo({top:0,behavior:"smooth"})})}const v=e&&t?setInterval(g,1e3):null;function g(){const i=Math.max(0,e.expires-Date.now()),l=p("[data-timer]");l&&(l.textContent=`${String(Math.floor(i/6e4)).padStart(2,"0")}:${String(Math.floor(i%6e4/1e3)).padStart(2,"0")}`),i||(clearInterval(v),o.del("venovia.order"),h("Waktu penahanan habis","Kursi sudah dilepas kembali. Silakan pilih ulang."))}v&&g();

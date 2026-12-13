import"./modulepreload-polyfill-B5Qt9EMX.js";import{u as l,$ as p,s as c,p as $,e as s,f as w,r,a as x,b as I}from"./util-LSk43Ov6.js";import{v as T,f as j,d as q}from"./ui-B8IGYEpj.js";import{I as f}from"./icons-DtaIkPNh.js";import{f as S}from"./events-BeIoKugi.js";import{C as D}from"./config-0V6CX2UR.js";D.live&&location.replace(l("saya/#pesanan"));const b=p("[data-body]");let e=null;try{e=JSON.parse(c.get("venovia.order")||$().o||"null")}catch{e=null}const t=e&&S(e.eventId);function h(i,d){p("[data-hold]").hidden=!0,b.innerHTML=`<div class="empty"><div style="width:48px;height:48px">${f.ticket}</div><b>${s(i)}</b><p class="small">${s(d)}</p><a class="btn btn-primary btn-sm" href="${t?l("acara/detail.html?id="+t.id):l("acara/")}">${t?"Pilih tiket lagi":"Lihat acara"}</a></div>`}!e||!t||!e.items?.length?h("Belum ada pesanan","Pilih acara dan tiket terlebih dahulu."):Date.now()>e.expires?(c.del("venovia.order"),h("Waktu penahanan habis","Kursi sudah dilepas kembali. Silakan pilih ulang.")):M();function M(){const i=e.items.reduce((a,n)=>a+n.qty,0),m=e.items.reduce((a,n)=>a+n.price*n.qty,0)+e.fee*i;b.innerHTML=`<div class="detail-layout">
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
      <span class="small muted">${w(t.date)} · ${s(t.time)} · ${s(t.venue)}, ${s(t.city)}</span>
      ${e.items.map(a=>`<div class="sum-row"><span>${a.qty}× ${s(a.label)}${a.seats.length?`<br><span class="xs muted">Kursi ${a.seats.map(s).join(", ")}</span>`:""}</span><b>${r(a.price*a.qty)}</b></div>`).join("")}
      <div class="sum-row"><span class="muted">Biaya layanan (contoh)</span><span>${r(e.fee*i)}</span></div>
      <div class="sum-row total"><span>Total</span><span>${r(m)}</span></div>
      <a class="small" href="${l("acara/detail.html?id="+t.id)}">Ubah tiket</a>
    </div></aside>
  </div>`,p("[data-form]").addEventListener("submit",a=>{a.preventDefault();const n=a.currentTarget;if(!T(n))return;const u=j(n),k=x("VTK"),o=e.items.flatMap(g=>g.seats);I.addActivity({type:"tiket",code:k,title:t.title,detail:`${i} tiket · ${r(m)}${o.length?" · kursi "+o.join(", "):""}`,link:`acara/detail.html?id=${t.id}`,status:"Demo — tidak dibayar"}),c.del("venovia.order"),clearInterval(v),p("[data-hold]").hidden=!0,b.innerHTML=`<div class="card-panel stack" style="max-width:640px;margin:0 auto;gap:16px;text-align:left">
      <div class="success-ic">${f.check}</div>
      <h2 style="font-size:1.6rem">Pesanan demo dibuat</h2>
      <p class="muted">Tidak ada pembayaran yang ditarik dan <b>belum ada e-ticket sah</b>. Pada versi live, setelah pembayaran terverifikasi, e-ticket dengan kode unik dikirim ke ${s(u.email)}.</p>
      <div><span class="xs muted">Kode referensi demo</span><br><span class="ref-code">${k}</span></div>
      <div class="sum-row"><span>${s(t.title)}</span><b>${i} tiket</b></div>
      ${o.length?`<div class="sum-row"><span>Kursi</span><b>${o.map(s).join(", ")}</b></div>`:""}
      <div class="sum-row total"><span>Total (tidak ditagih)</span><span>${r(m)}</span></div>
      ${q("Pesanan ini")}
      <div class="row"><a class="btn btn-primary" href="${l("saya/")}">Lihat aktivitas saya</a><a class="btn btn-ghost" href="${l("acara/")}">Cari acara lain</a></div>
    </div>`,window.scrollTo({top:0,behavior:"smooth"})})}const v=e&&t?setInterval(y,1e3):null;function y(){const i=Math.max(0,e.expires-Date.now()),d=p("[data-timer]");d&&(d.textContent=`${String(Math.floor(i/6e4)).padStart(2,"0")}:${String(Math.floor(i%6e4/1e3)).padStart(2,"0")}`),i||(clearInterval(v),c.del("venovia.order"),h("Waktu penahanan habis","Kursi sudah dilepas kembali. Silakan pilih ulang."))}v&&y();

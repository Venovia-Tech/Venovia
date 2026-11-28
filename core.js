/* Venovia core — logika back-end yang sama dipakai di browser (mode demo, data di localStorage)
   dan di server Node (server.js, data di file JSON). Catatan: ganti penyimpanan JSON dengan PostgreSQL untuk produksi. */
(function(root){
"use strict";
function layoutRects(L){var tiers={},out=[];L.sections.forEach(function(s){(tiers[s.tier]=tiers[s.tier]||[]).push(s);});
  var keys=Object.keys(tiers).sort(function(a,b){return a-b;}),ord={L:0,C:1,R:2};
  keys.forEach(function(k,ti){var arr=tiers[k].slice().sort(function(a,b){return ord[a.pos]-ord[b.pos];}),n=arr.length,W=380,gap=8,hasC=arr.some(function(s){return s.pos==="C";}),ws=[];
    if(n===1)ws=[W];else{var avail=W-gap*(n-1);if(hasC){var cw=avail*0.42,o=(avail-cw)/(n-1);ws=arr.map(function(s){return s.pos==="C"?cw:o;});}else ws=arr.map(function(){return avail/n;});}
    var x=10;arr.forEach(function(s,i){out.push({id:s.id,x:x,y:78+ti*92,w:ws[i],h:80,tier:ti,s:s});x+=ws[i]+gap;});});
  return {rects:out,height:78+keys.length*92+8};}
var CFG={FEE:0.05,TAX:0.15,HOLD_MS:10*60*1000,MAXQ:6};
function seed(now){
  var D=function(s){return s;};
  var cats={stadium:{VIP:{name:"VIP",price:4500000},CAT1:{name:"CAT 1",price:3200000},CAT2:{name:"CAT 2",price:1800000},CAT3:{name:"CAT 3",price:900000},FA:{name:"Festival A",price:2200000,ga:1,cap:1200},FB:{name:"Festival B",price:1500000,ga:1,cap:2000}}};
  var events=[
   {id:"E1",title:"Lumen World Tour 2027",artist:"Lumen (artis fiktif)",city:"Jakarta",genre:"Pop/Rock",date:"2027-03-20",time:"19:00",venueId:"V1",pov:"stadium",cats:cats.stadium,hot:1,desc:"Konser stadion berskala besar dengan panggung T-stage dan layar LED. Pilih kursi dan lihat pandangannya langsung dari sektor yang Anda mau.",owner:"demo-org"},
   {id:"E2",title:"Midnight Pulse: DJ Night",artist:"Kolektif DJ (fiktif)",city:"Jakarta",genre:"Elektronik",date:"2027-01-16",time:"21:00",venueId:"V2",pov:"club",cats:{DF:{name:"Dance floor",price:250000,ga:1,cap:600},BR:{name:"Bar (walk-in)",price:0,ga:1,cap:30},VIP:{name:"VIP sofa (min. spend)",price:5000000,ga:1,cap:5},LNG:{name:"Regular sofa (min. spend)",price:2000000,ga:1,cap:8},PRV:{name:"Private room (min. spend)",price:8000000,ga:1,cap:2}},hot:1,desc:"Malam elektronik di klub dengan LED wall, balkon, dan booth VIP. Cek posisi sebelum memesan meja.",owner:"demo-org"},
   {id:"E3",title:"Rimba Echo Acoustic Evening",artist:"Rimba Echo (fiktif)",city:"Bandung",genre:"Akustik",date:"2027-02-06",time:"19:30",venueId:"V3",pov:"photo",cats:{A:{name:"VIP depan",price:750000},B:{name:"Reguler kiri",price:400000},C:{name:"Reguler tengah",price:400000},D:{name:"Reguler kanan",price:400000},E:{name:"Balkon",price:250000}},layout:{stage:"Panggung",sections:[{id:"A",name:"VIP depan",cat:"A",tier:1,pos:"C",rows:4,cols:14},{id:"B",name:"Reguler kiri",cat:"B",tier:2,pos:"L",rows:8,cols:8},{id:"C",name:"Reguler tengah",cat:"C",tier:2,pos:"C",rows:8,cols:14},{id:"D",name:"Reguler kanan",cat:"D",tier:2,pos:"R",rows:8,cols:8},{id:"E",name:"Balkon",cat:"E",tier:3,pos:"C",rows:5,cols:24}]},desc:"Malam akustik di auditorium. POV 360° akan ditambahkan setelah pemotretan venue.",owner:"demo-org"},
   {id:"E4",title:"Solstice Harbor Beach Fest",artist:"Berbagai artis (fiktif)",city:"Bali",genre:"Festival",date:"2027-05-08",time:"15:00",venueId:"V4",pov:"photo",cats:{GA:{name:"General admission",price:450000,ga:1,cap:3000},VIP:{name:"VIP deck",price:1200000,ga:1,cap:300}},hot:1,desc:"Festival pantai dua hari. Foto 360° area panggung dan VIP deck menyusul.",owner:"demo-org"},
   {id:"E5",title:"Stand-up Night Surabaya",artist:"Komika (fiktif)",city:"Surabaya",genre:"Komedi",date:"2027-02-27",time:"20:00",venueId:"V5",pov:"photo",cats:{A:{name:"Barisan depan",price:350000},B:{name:"Reguler",price:200000}},layout:{stage:"Panggung",sections:[{id:"A",name:"Barisan depan",cat:"A",tier:1,pos:"C",rows:3,cols:16},{id:"B",name:"Reguler",cat:"B",tier:2,pos:"C",rows:10,cols:20}]},desc:"Pertunjukan komedi di teater kecil.",owner:"demo-org"},
   {id:"E6",title:"Jazz di Taman",artist:"Ensembel jazz (fiktif)",city:"Yogyakarta",genre:"Jazz",date:"2027-04-10",time:"17:00",venueId:"V6",pov:"photo",cats:{A:{name:"Kursi depan",price:500000},B:{name:"Kursi kiri",price:350000},C:{name:"Kursi kanan",price:350000}},layout:{stage:"Panggung",sections:[{id:"A",name:"Kursi depan",cat:"A",tier:1,pos:"C",rows:4,cols:16},{id:"B",name:"Kursi kiri",cat:"B",tier:2,pos:"L",rows:6,cols:9},{id:"C",name:"Kursi kanan",cat:"C",tier:2,pos:"R",rows:6,cols:9}]},desc:"Sore jazz di taman terbuka.",owner:"demo-org"}
  ];
  var venues=[
   {id:"V1",name:"Stadion Contoh Jakarta",type:"Stadion",city:"Jakarta",cap:"hingga 78.000 (model demo lebih kecil)",pov:"stadium",from:850000000,packages:[{id:"P1",name:"Sewa penuh sehari",price:850000000}],feat:["Tribun 2 tingkat","Area festival","Akses logistik besar"],ownerId:"demo-venue",desc:"Model stadion contoh (bukan venue nyata)."},
   {id:"V2",name:"Klub Contoh Jakarta",type:"Klub malam",city:"Jakarta",cap:"hingga 800",pov:"club",from:60000000,packages:[{id:"P1",name:"Sewa malam (buyout)",price:60000000},{id:"P2",name:"Sewa area VIP",price:15000000}],feat:["LED wall","Balkon","Booth VIP","Private room"],ownerId:"demo-venue",desc:"Klub dengan lantai dansa, balkon, dan booth VIP (venue contoh)."},
   {id:"V3",name:"Auditorium Contoh Bandung",type:"Auditorium",city:"Bandung",cap:"hingga 700",pov:"photo",from:25000000,packages:[{id:"P1",name:"Sewa hari (8 jam)",price:25000000}],feat:["Balkon","Tata suara","Ruang ganti"],ownerId:"demo-venue",desc:"Auditorium untuk konser dan seminar (venue contoh)."},
   {id:"V4",name:"Area Pantai Contoh Bali",type:"Outdoor",city:"Bali",cap:"hingga 4.000",pov:"photo",from:120000000,packages:[{id:"P1",name:"Sewa area dua hari",price:120000000}],feat:["Tepi pantai","Area VIP deck"],ownerId:"demo-venue",desc:"Area terbuka tepi pantai (venue contoh)."},
   {id:"V5",name:"Teater Contoh Surabaya",type:"Teater",city:"Surabaya",cap:"hingga 300",pov:"photo",from:12000000,packages:[{id:"P1",name:"Sewa malam",price:12000000}],feat:["Panggung proscenium","Tata cahaya"],ownerId:"demo-venue",desc:"Teater kecil untuk pertunjukan (venue contoh)."},
   {id:"V6",name:"Taman Terbuka Contoh Yogyakarta",type:"Outdoor",city:"Yogyakarta",cap:"hingga 1.000",pov:"photo",from:30000000,packages:[{id:"P1",name:"Sewa sore–malam",price:30000000}],feat:["Taman","Panggung portabel"],ownerId:"demo-venue",desc:"Taman terbuka (venue contoh)."},
   {id:"V7",name:"Ballroom Hotel Contoh Jakarta",type:"Ballroom",city:"Jakarta",cap:"hingga 600",pov:"photo",from:45000000,packages:[{id:"P1",name:"Sewa ballroom + katering paket A",price:45000000}],feat:["Katering","Panggung","Ruang rias"],ownerId:"demo-venue",desc:"Ballroom untuk acara perusahaan dan pernikahan (venue contoh)."},
   {id:"V8",name:"Restoran & Dining Contoh Jakarta",type:"Restoran",city:"Jakarta",cap:"hingga 120",pov:"photo",from:18000000,packages:[{id:"P1",name:"Buyout dining area",price:18000000},{id:"P2",name:"Private dining room",price:6000000}],feat:["Dapur terbuka","Private dining","Area bar"],ownerId:"demo-venue",desc:"Restoran untuk acara privat (venue contoh)."}
  ];
  return {users:[],sessions:{},events:events,venues:venues,holds:{},orders:[],tickets:[],sold:{},bookings:[],seq:1,seeded:now};
}
function Core(store,env){
  var db=store.load()||seed(env.now());
  if(!db.events)db=seed(env.now());db.stats=db.stats||{};
  function save(){store.save(db);}
  function ok(d){return {ok:true,data:d};}
  function err(m){return {ok:false,error:m};}
  function id(p){return p+(db.seq++).toString(36).toUpperCase()+env.rand(3).toUpperCase();}
  function sweep(){var n=env.now();Object.keys(db.holds).forEach(function(k){if(db.holds[k].expires<=n)delete db.holds[k];});}
  function userOf(tk){var u=tk&&db.sessions[tk];return u?db.users.filter(function(x){return x.id===u;})[0]:null;}
  function pub(u){return {id:u.id,name:u.name,email:u.email,role:u.role};}
  function heldQty(eventId,key,exceptHold){var q=0;Object.keys(db.holds).forEach(function(h){if(h===exceptHold)return;var H=db.holds[h];if(H.eventId!==eventId)return;H.items.forEach(function(it){if(it.key===key)q+=it.qty;});});return q;}
  function soldQty(eventId,key){return (db.sold[eventId]&&db.sold[eventId][key])||0;}
  function evById(i){return db.events.filter(function(e){return e.id===i;})[0];}
  function veById(i){return db.venues.filter(function(e){return e.id===i;})[0];}
  function stat(i){db.stats[i]=db.stats[i]||{views:0,holds:0,paid:0};return db.stats[i];}
  function secLeft(e,s){var sold=0,k,m=db.sold[e.id]||{};for(k in m)if(k.indexOf(s.id+"-")===0)sold+=m[k];var held=0;Object.keys(db.holds).forEach(function(h){var H=db.holds[h];if(H.eventId===e.id)H.items.forEach(function(it){if(it.key.indexOf(s.id+"-")===0)held+=it.qty;});});return s.rows*s.cols-sold-held;}
  function avail(e){var o={};if(e.layout)e.layout.sections.forEach(function(s){o[s.id]=secLeft(e,s);});Object.keys(e.cats).forEach(function(c){var C=e.cats[c];if(C.ga)o[c]=Math.max(0,C.cap-soldQty(e.id,"GA-"+c)-heldQty(e.id,"GA-"+c));});return o;}
  var API={
   register:async function(tk,p){
     if(!p||!p.name||!p.email||!p.password)return err("Lengkapi nama, email, dan kata sandi.");
     if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email))return err("Format email tidak valid.");
     if(p.password.length<6)return err("Kata sandi minimal 6 karakter.");
     if(db.users.some(function(u){return u.email===p.email.toLowerCase();}))return err("Email sudah terdaftar.");
     var role=["buyer","organizer","venue"].indexOf(p.role)>=0?p.role:"buyer";
     var u={id:id("U"),name:p.name,email:p.email.toLowerCase(),hash:await env.hash(p.password),role:role,created:env.now()};
     db.users.push(u);var t=env.rand(24);db.sessions[t]=u.id;save();return ok({token:t,user:pub(u)});},
   login:async function(tk,p){
     var u=db.users.filter(function(x){return x.email===String(p.email||"").toLowerCase();})[0];
     if(!u||u.hash!==await env.hash(p.password||""))return err("Email atau kata sandi salah.");
     var t=env.rand(24);db.sessions[t]=u.id;save();return ok({token:t,user:pub(u)});},
   logout:async function(tk){delete db.sessions[tk];save();return ok(1);},
   me:async function(tk){var u=userOf(tk);return u?ok(pub(u)):err("Belum masuk.");},
   events:async function(tk,p){p=p||{};var q=(p.q||"").toLowerCase();return ok(db.events.filter(function(e){
       return (!q||(e.title+" "+e.artist+" "+e.city).toLowerCase().indexOf(q)>=0)&&(!p.city||e.city===p.city)&&(!p.genre||e.genre===p.genre);
     }).map(function(e){var v=veById(e.venueId),min=Infinity;Object.keys(e.cats).forEach(function(c){if(e.cats[c].price>0)min=Math.min(min,e.cats[c].price);});return {id:e.id,title:e.title,artist:e.artist,city:e.city,genre:e.genre,date:e.date,time:e.time,pov:e.pov,hot:e.hot,venue:v?v.name:"",from:min===Infinity?0:min};}));},
   event:async function(tk,p){sweep();var e=evById(p.id);if(!e)return err("Acara tidak ditemukan.");if(!p.silent)stat(e.id).views++;var out=JSON.parse(JSON.stringify(e));out.venue=veById(e.venueId);out.avail=avail(e);
     var taken=[];Object.keys(db.sold[e.id]||{}).forEach(function(k){if(k.indexOf("GA-")!==0)taken.push(k);});Object.keys(db.holds).forEach(function(h){var H=db.holds[h];if(H.eventId===e.id)H.items.forEach(function(it){if(it.key.indexOf("GA-")!==0)taken.push(it.key);});});out.taken=taken;out.cfg=CFG;return ok(out);},
   venues:async function(tk,p){p=p||{};var q=(p.q||"").toLowerCase();return ok(db.venues.filter(function(v){return (!q||(v.name+" "+v.city+" "+v.type).toLowerCase().indexOf(q)>=0)&&(!p.city||v.city===p.city)&&(!p.type||v.type===p.type);}));},
   venue:async function(tk,p){var v=veById(p.id);if(!v)return err("Venue tidak ditemukan.");var busy=db.bookings.filter(function(b){return b.venueId===v.id&&(b.status==="approved"||b.status==="dp_paid");}).map(function(b){return b.date;});return ok({venue:v,busy:busy});},
   hold:async function(tk,p){var u=userOf(tk);if(!u)return err("Masuk dulu untuk memesan.");sweep();var e=evById(p.eventId);if(!e)return err("Acara tidak ditemukan.");
     var items=(p.items||[]);
     if(e.layout){items=items.map(function(i){var m=/^([A-Z0-9]+)-(\d+)-(\d+)$/.exec(String(i&&i.key));if(!m)return null;var sc=e.layout.sections.filter(function(x){return x.id===m[1];})[0];if(!sc||+m[2]>=sc.rows||+m[3]>=sc.cols)return null;return {key:i.key,cat:sc.cat,qty:1,label:"Blok "+sc.name+" · baris "+(+m[2]+1)+" · kursi "+(+m[3]+1)};}).filter(Boolean);}
     else items=items.filter(function(i){return i&&i.key&&i.cat&&e.cats[i.cat];});
     if(!items.length)return err("Keranjang kosong.");
     var n=0;items.forEach(function(i){i.qty=Math.max(1,Math.floor(i.qty||1));n+=i.qty;});if(n>CFG.MAXQ)return err("Maksimal "+CFG.MAXQ+" tiket per transaksi.");
     Object.keys(db.holds).forEach(function(h){if(db.holds[h].userId===u.id&&db.holds[h].eventId===e.id)delete db.holds[h];});
     var clean=[],sub=0;
     for(var k=0;k<items.length;k++){var it=items[k],C=e.cats[it.cat],isGA=it.key.indexOf("GA-")===0||C.ga;
       if(isGA){var key="GA-"+it.cat;var left=C.cap-soldQty(e.id,key)-heldQty(e.id,key);if(it.qty>left)return err("Stok "+C.name+" tinggal "+Math.max(0,left)+".");clean.push({key:key,cat:it.cat,qty:it.qty,label:it.label||C.name,price:C.price});sub+=C.price*it.qty;}
       else{if(soldQty(e.id,it.key)||heldQty(e.id,it.key))return err("Kursi "+it.key+" baru saja diambil pengguna lain. Pilih kursi lain.");clean.push({key:it.key,cat:it.cat,qty:1,label:it.label||it.key,price:C.price});sub+=C.price;}}
     var fee=Math.round(sub*CFG.FEE),tax=Math.round(sub*CFG.TAX),h=id("H");stat(e.id).holds++;db.holds[h]={id:h,userId:u.id,eventId:e.id,items:clean,expires:env.now()+CFG.HOLD_MS,sub:sub,fee:fee,tax:tax,total:sub+fee+tax};save();return ok(db.holds[h]);},
   release:async function(tk,p){var u=userOf(tk);var h=db.holds[p.holdId];if(h&&u&&h.userId===u.id){delete db.holds[p.holdId];save();}return ok(1);},
   checkout:async function(tk,p){var u=userOf(tk);if(!u)return err("Masuk dulu.");sweep();var h=db.holds[p.holdId];if(!h||h.userId!==u.id)return err("Waktu penahanan kursi habis. Pilih ulang.");
     if(!p.buyer||!p.buyer.name||!p.buyer.phone)return err("Lengkapi nama dan nomor HP pembeli.");
     var e=evById(h.eventId);db.sold[e.id]=db.sold[e.id]||{};
     for(var i=0;i<h.items.length;i++){var it=h.items[i];var C=e.cats[it.cat];var cap=(it.key.indexOf("GA-")===0)?C.cap:1;if(soldQty(e.id,it.key)+it.qty>cap)return err("Stok berubah. Ulangi pemesanan.");}
     var o={id:id("O"),userId:u.id,eventId:e.id,items:h.items,sub:h.sub,fee:h.fee,tax:h.tax,total:h.total,method:p.method||"qris",status:"paid (simulasi)",buyer:p.buyer,created:env.now()};
     var tks=[];h.items.forEach(function(it){db.sold[e.id][it.key]=(db.sold[e.id][it.key]||0)+it.qty;for(var q=0;q<it.qty;q++){var t={code:"VNV-"+env.rand(8).toUpperCase(),orderId:o.id,eventId:e.id,userId:u.id,label:it.label,cat:it.cat,status:"valid"};db.tickets.push(t);tks.push(t);}});
     db.orders.push(o);stat(e.id).paid++;delete db.holds[h.id];save();return ok({order:o,tickets:tks});},
   myTickets:async function(tk){var u=userOf(tk);if(!u)return err("Masuk dulu.");return ok(db.tickets.filter(function(t){return t.userId===u.id;}).map(function(t){var e=evById(t.eventId);return {code:t.code,label:t.label,cat:t.cat,status:t.status,event:e?{id:e.id,title:e.title,date:e.date,time:e.time,city:e.city}:null};}));},
   bookVenue:async function(tk,p){var u=userOf(tk);if(!u)return err("Masuk dulu untuk mengajukan booking.");var v=veById(p.venueId);if(!v)return err("Venue tidak ditemukan.");
     var pk=v.packages.filter(function(x){return x.id===p.pkg;})[0];if(!pk)return err("Pilih paket.");if(!p.date||p.date<env.today())return err("Pilih tanggal yang valid (tidak di masa lalu).");
     var pax=Math.floor(+p.pax||0);if(pax<1)return err("Isi perkiraan jumlah tamu.");
     if(db.bookings.some(function(b){return b.venueId===v.id&&b.date===p.date&&(b.status==="approved"||b.status==="dp_paid");}))return err("Tanggal itu sudah terisi. Pilih tanggal lain.");
     var b={id:id("B"),userId:u.id,venueId:v.id,date:p.date,pax:pax,pkg:pk.id,pkgName:pk.name,notes:p.notes||"",amount:pk.price,dp:Math.round(pk.price*0.3),status:"pending",created:env.now()};db.bookings.push(b);save();return ok(b);},
   myBookings:async function(tk){var u=userOf(tk);if(!u)return err("Masuk dulu.");return ok(db.bookings.filter(function(b){return b.userId===u.id;}).map(function(b){var v=veById(b.venueId);return Object.assign({venue:v?v.name:""},b);}));},
   payDeposit:async function(tk,p){var u=userOf(tk);var b=db.bookings.filter(function(x){return x.id===p.id&&u&&x.userId===u.id;})[0];if(!b)return err("Booking tidak ditemukan.");if(b.status!=="approved")return err("DP bisa dibayar setelah booking disetujui venue.");b.status="dp_paid";save();return ok(b);},
   myEvents:async function(tk){var u=userOf(tk);if(!u||u.role!=="organizer")return err("Khusus akun penyelenggara.");return ok(db.events.filter(function(e){return e.owner===u.id||e.owner==="demo-org"&&u.email==="penyelenggara@venovia.demo";}).map(function(e){var s=db.sold[e.id]||{},tix=0,rev=0;Object.keys(s).forEach(function(k){tix+=s[k];});db.orders.forEach(function(o){if(o.eventId===e.id)rev+=o.sub;});return {id:e.id,title:e.title,date:e.date,city:e.city,tickets:tix,revenue:rev};}));},
   eventStats:async function(tk,p){var u=userOf(tk);if(!u||u.role!=="organizer")return err("Khusus akun penyelenggara.");var e=evById(p.id);if(!e)return err("Acara tidak ditemukan.");
     if(!(e.owner===u.id||e.owner==="demo-org"&&u.email==="penyelenggara@venovia.demo"))return err("Bukan acara Anda.");sweep();var st=stat(e.id),byCat={},rev=0,tix=0,secs={};
     Object.keys(e.cats).forEach(function(k){var C=e.cats[k];byCat[k]={name:C.name,price:C.price,sold:0,revenue:0,cap:C.ga?C.cap:0};});
     if(e.layout)e.layout.sections.forEach(function(s){var sold=0,m=db.sold[e.id]||{},k;for(k in m)if(k.indexOf(s.id+"-")===0)sold+=m[k];secs[s.id]={sold:sold,total:s.rows*s.cols};byCat[s.cat].cap=s.rows*s.cols;});
     var orders=db.orders.filter(function(o){return o.eventId===e.id;});
     orders.forEach(function(o){rev+=o.sub;o.items.forEach(function(it){var c=byCat[it.cat];if(c){c.sold+=it.qty;c.revenue+=it.price*it.qty;}tix+=it.qty;});});
     return ok({event:{id:e.id,title:e.title,date:e.date,city:e.city,layout:e.layout||null},views:st.views,holds:st.holds,paid:st.paid,revenue:rev,tickets:tix,byCat:byCat,sections:secs,orders:orders.map(function(o){var q=0;o.items.forEach(function(i){q+=i.qty;});return {id:o.id,buyer:o.buyer.name,qty:q,total:o.total,sub:o.sub,method:o.method,created:o.created};})});},
   createEvent:async function(tk,p){var u=userOf(tk);if(!u||u.role!=="organizer")return err("Khusus akun penyelenggara.");
     if(p.sections&&p.sections.length){if(!p.title||!p.date||!p.venueId)return err("Lengkapi judul, tanggal, dan venue.");if(p.date<env.today())return err("Tanggal acara tidak boleh di masa lalu.");var vv=veById(p.venueId);if(!vv)return err("Venue tidak ditemukan.");
       if(p.sections.length>8)return err("Maksimal 8 blok kursi.");var L="ABCDEFGH",secs=[],cats={};
       for(var i=0;i<p.sections.length;i++){var x=p.sections[i];var rows=Math.floor(+x.rows),cols=Math.floor(+x.cols),pr=Math.round(+x.price),tier=Math.floor(+x.tier);
         if(!x.name||!(rows>=1&&rows<=30)||!(cols>=1&&cols<=40)||!(pr>=0)||!(tier>=1&&tier<=4)||["L","C","R"].indexOf(x.pos)<0)return err("Blok "+(i+1)+" tidak valid: isi nama, baris 1–30, kursi 1–40, harga, lantai 1–4.");
         secs.push({id:L[i],name:String(x.name).slice(0,40),cat:L[i],tier:tier,pos:x.pos,rows:rows,cols:cols});cats[L[i]]={name:String(x.name).slice(0,40),price:pr};}
       var seen={};for(var j=0;j<secs.length;j++){var key=secs[j].tier+secs[j].pos;if(seen[key])return err("Dua blok menempati posisi yang sama (lantai "+secs[j].tier+", "+secs[j].pos+").");seen[key]=1;}
       var ev={id:id("E"),title:String(p.title).slice(0,80),artist:String(p.artist||"").slice(0,60),city:vv.city,genre:p.genre||"Lainnya",date:p.date,time:p.time||"19:00",venueId:vv.id,pov:"photo",cats:cats,layout:{stage:"Panggung",sections:secs},desc:String(p.desc||"").slice(0,400),owner:u.id};db.events.push(ev);save();return ok(ev);}
     if(!p.title||!p.date||!p.venueId||!p.cats||!p.cats.length)return err("Lengkapi judul, tanggal, venue, dan minimal satu kategori tiket.");
     var v=veById(p.venueId);if(!v)return err("Venue tidak ditemukan.");var cats={};p.cats.forEach(function(c,i){if(c.name&&c.price>=0&&c.cap>0)cats["C"+(i+1)]={name:c.name,price:+c.price,ga:1,cap:+c.cap};});if(!Object.keys(cats).length)return err("Kategori tiket tidak valid.");
     var e={id:id("E"),title:p.title,artist:p.artist||"",city:v.city,genre:p.genre||"Lainnya",date:p.date,time:p.time||"19:00",venueId:v.id,pov:"photo",cats:cats,desc:p.desc||"",owner:u.id};db.events.push(e);save();return ok(e);},
   partnerBookings:async function(tk){var u=userOf(tk);if(!u||u.role!=="venue")return err("Khusus akun pemilik venue.");var mine=db.venues.filter(function(v){return v.ownerId===u.id||v.ownerId==="demo-venue"&&u.email==="venue@venovia.demo";}).map(function(v){return v.id;});
     return ok(db.bookings.filter(function(b){return mine.indexOf(b.venueId)>=0;}).map(function(b){var v=veById(b.venueId),c=db.users.filter(function(x){return x.id===b.userId;})[0];return Object.assign({venue:v.name,customer:c?c.name:"-"},b);}));},
   decideBooking:async function(tk,p){var u=userOf(tk);if(!u||u.role!=="venue")return err("Khusus akun pemilik venue.");var b=db.bookings.filter(function(x){return x.id===p.id;})[0];if(!b)return err("Booking tidak ditemukan.");
     var v=veById(b.venueId);if(!(v.ownerId===u.id||v.ownerId==="demo-venue"&&u.email==="venue@venovia.demo"))return err("Bukan venue Anda.");
     if(p.decision==="approve"){if(db.bookings.some(function(x){return x.id!==b.id&&x.venueId===b.venueId&&x.date===b.date&&(x.status==="approved"||x.status==="dp_paid");}))return err("Tanggal sudah dipakai booking lain.");b.status="approved";}else b.status="rejected";save();return ok(b);},
   resetDemo:async function(){var keep=db.users;db=seed(env.now());db.users=keep;save();return ok(1);}
  };
  /* akun demo */
  (async function(){ if(!db.users.length){
    var mk=async function(n,e,r){db.users.push({id:id("U"),name:n,email:e,hash:await env.hash("demo1234"),role:r,created:env.now()});};
    await mk("Pembeli Demo","pembeli@venovia.demo","buyer");await mk("Penyelenggara Demo","penyelenggara@venovia.demo","organizer");await mk("Pemilik Venue Demo","venue@venovia.demo","venue");save();}})();
  return {call:async function(fn,tk,p){try{if(!API[fn])return err("Fungsi tidak dikenal.");return await API[fn](tk,p);}catch(x){return err("Terjadi kesalahan: "+x.message);}},ready:async function(){await new Promise(function(r){setTimeout(r,0);});}};
}
Core.layoutRects=layoutRects;root.VenoviaCore=Core;if(typeof module!=="undefined")module.exports=Core;
})(typeof window!=="undefined"?window:globalThis);

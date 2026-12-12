/* Venovia — server Node.js (tanpa dependensi). Jalankan: node server.js  → buka http://localhost:3000
   Data tersimpan di data.json. Untuk produksi: ganti penyimpanan dengan PostgreSQL dan jalankan di belakang HTTPS. */
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const Core=require("./core.js");
const DATA=path.join(__dirname,"data.json");
const store={load(){try{return JSON.parse(fs.readFileSync(DATA,"utf8"));}catch(e){return null;}},save(o){fs.writeFileSync(DATA,JSON.stringify(o));}};
const env={now:()=>Date.now(),today:()=>new Date().toISOString().slice(0,10),rand:n=>crypto.randomBytes(n*2).toString("hex").slice(0,n),hash:async s=>crypto.createHash("sha256").update("venovia-salt:"+s).digest("hex")};
const core=Core(store,env);
const hits={};
http.createServer((req,res)=>{
  if(req.method==="POST"&&req.url==="/api/rpc"){
    const ip=req.socket.remoteAddress,k=ip+":"+Math.floor(Date.now()/60000);hits[k]=(hits[k]||0)+1;
    if(hits[k]>240){res.writeHead(429);return res.end('{"ok":false,"error":"Terlalu banyak permintaan."}');}
    let b="";req.on("data",c=>{b+=c;if(b.length>1e6)req.destroy();});
    req.on("end",async()=>{let j={};try{j=JSON.parse(b);}catch(e){}
      const r=await core.call(String(j.fn||""),j.token||null,j.payload||{});
      res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(r));});
    return;
  }
  if(req.method==="GET"&&(req.url==="/"||req.url.startsWith("/?"))){
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
    const f=path.join(__dirname,"venovia.html");
    return res.end(fs.readFileSync(f,"utf8").replace("<head>","<head><script>window.VENOVIA_API=location.origin;</script>"));
  }
  res.writeHead(404);res.end("Not found");
}).listen(process.env.PORT||3000,()=>console.log("Venovia berjalan di http://localhost:"+(process.env.PORT||3000)));

// Adegan 3D dibangun dari DATA denah/peta kursi (bukan model dekoratif).
// Semua model adalah ilustrasi skematik: proporsi mengikuti denah, bukan pemindaian venue nyata.
import * as THREE from 'three';
import { TABLE_CATS } from '../data/clubs.js';
import { CAT_COLORS } from '../data/events.js';
import { seatsFor } from '../data/seat-geometry.js';

const GLOW = 0x6cc6ff;

// ---------- Helper umum ----------
function ledTexture(w = 256, h = 128, palette = ['#2f8cf0', '#6cc6ff', '#8f7cf0']) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let last = -1;
  const draw = (t) => {
    if (t - last < 0.066) return; // ~15 fps cukup untuk layar LED
    last = t;
    ctx.fillStyle = '#04070c';
    ctx.fillRect(0, 0, w, h);
    const bars = 32;
    for (let i = 0; i < bars; i++) {
      const v = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 + i * 0.45) * Math.cos(t * 0.6 + i * 0.13));
      const g = ctx.createLinearGradient(0, h, 0, h - v * h);
      g.addColorStop(0, palette[0]); g.addColorStop(0.6, palette[1]); g.addColorStop(1, palette[2]);
      ctx.fillStyle = g;
      ctx.fillRect(i * (w / bars) + 1, h - v * h, w / bars - 2, v * h);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    tex.needsUpdate = true;
  };
  draw(0);
  return { tex, draw };
}

function textTexture(text, { w = 1024, h = 256, bg = '#05080e', fg = '#e9f4ff', font = '800 120px "Plus Jakarta Sans", sans-serif' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function beams(scene, origins, colors, length = 14) {
  const geo = new THREE.ConeGeometry(1.6, length, 24, 1, true);
  geo.translate(0, -length / 2, 0);
  const list = origins.map((o, i) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(o);
    m.userData.phase = i * 1.3;
    scene.add(m);
    return m;
  });
  return (t) => list.forEach((m) => { m.rotation.z = Math.sin(t * 0.5 + m.userData.phase) * 0.55; m.rotation.x = Math.cos(t * 0.4 + m.userData.phase) * 0.35; });
}

function crowd(scene, points, { color = 0x1a2232, scale = 1 } = {}) {
  const geo = new THREE.CapsuleGeometry(0.2 * scale, 0.95 * scale, 3, 6);
  geo.translate(0, 0.68 * scale, 0);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const mesh = new THREE.InstancedMesh(geo, mat, points.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  points.forEach((p, i) => {
    dummy.position.set(p.x, p.y || 0, p.z);
    dummy.scale.setScalar(0.9 + Math.random() * 0.2);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHSL(0.6 + Math.random() * 0.1, 0.15, 0.08 + Math.random() * 0.1));
  });
  mesh.userData.base = points;
  scene.add(mesh);
  return (t) => {
    points.forEach((p, i) => {
      dummy.position.set(p.x, (p.y || 0) + Math.max(0, Math.sin(t * 6 + i * 1.7)) * 0.12, p.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

const marker = () => {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 40), new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.5 }));
  pillar.position.y = 1.3;
  g.add(ring, pillar);
  g.visible = false;
  return g;
};

// =========================================================
// 1) KLUB / LOUNGE / ROOFTOP — dari club.plan
// =========================================================
export function buildClub(club) {
  const S = 0.3;
  const W = 100 * S, D = 70 * S, H = club.type === 'rooftop' ? 0 : 5;
  const X = (x) => (x - 50) * S, Z = (y) => y * S;
  const scene = new THREE.Scene();
  const rooftop = club.type === 'rooftop';
  scene.background = new THREE.Color(rooftop ? 0x0a1424 : 0x05060a);
  scene.fog = new THREE.FogExp2(rooftop ? 0x0a1424 : 0x06070c, rooftop ? 0.012 : 0.03);

  scene.add(new THREE.HemisphereLight(0x6d80b0, 0x101018, rooftop ? 1.0 : 0.85));
  const key = new THREE.PointLight(0x6c8cff, 60, 40, 1.6); key.position.set(0, 4.5, 6); scene.add(key);
  const warm = new THREE.PointLight(0xffa860, 30, 30, 1.8); warm.position.set(0, 3, D - 2); scene.add(warm);
  const magenta = new THREE.PointLight(0xd056ff, 40, 30, 1.8); magenta.position.set(-8, 4, 4); scene.add(magenta);
  const cyan = new THREE.PointLight(0x37d0ff, 40, 30, 1.8); cyan.position.set(8, 4, 4); scene.add(cyan);

  // Lantai (sedikit mengilap)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, D + 6), new THREE.MeshStandardMaterial({ color: rooftop ? 0x2a2723 : 0x0d0f16, roughness: rooftop ? 0.8 : 0.32, metalness: 0.25 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, D / 2);
  scene.add(floor);

  if (!rooftop) {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x121521, roughness: 0.9 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.3), wallMat); back.position.set(0, H / 2, -0.15); scene.add(back);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.3, H, D), wallMat); left.position.set(-W / 2, H / 2, D / 2); scene.add(left);
    const right = left.clone(); right.position.x = W / 2; scene.add(right);
    const rear = back.clone(); rear.position.z = D + 0.15; scene.add(rear);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x07080c, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, D / 2); scene.add(ceil);
    // strip LED dinding samping
    const strip = new THREE.MeshBasicMaterial({ color: 0x2f8cf0 });
    [-W / 2 + 0.2, W / 2 - 0.2].forEach((x) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, D), strip); s.position.set(x, 3.2, D / 2); scene.add(s); });
  } else {
    // Skyline kota (silhouette gedung dengan jendela bercahaya)
    const bMat = new THREE.MeshStandardMaterial({ color: 0x0f1a2c, emissive: 0x0b1626, roughness: 0.9 });
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffd38a });
    for (let i = 0; i < 46; i++) {
      const w = 4 + Math.random() * 6, h = 12 + Math.random() * 45;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), bMat);
      const ang = (i / 46) * Math.PI * 2;
      const r = 60 + Math.random() * 40;
      b.position.set(Math.sin(ang) * r, h / 2 - 8, D / 2 + Math.cos(ang) * r);
      scene.add(b);
      for (let k = 0; k < 6; k++) {
        const wl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.9), winMat);
        wl.position.set(b.position.x + (Math.random() - 0.5) * w * 0.8, -8 + Math.random() * h, b.position.z);
        wl.lookAt(0, wl.position.y, D / 2);
        wl.position.add(new THREE.Vector3(0, 0, 0).subVectors(new THREE.Vector3(0, wl.position.y, D / 2), wl.position).normalize().multiplyScalar(w / 2 + 0.05));
        scene.add(wl);
      }
    }
    // pagar kaca
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W, 1.1, 0.05), new THREE.MeshStandardMaterial({ color: 0x88c6ff, transparent: true, opacity: 0.18, roughness: 0.1 }));
    glass.position.set(0, 0.55, D + 0.4); scene.add(glass);
    // lampu gantung
    const bulb = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
    for (let i = 0; i < 60; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), bulb); b.position.set(-W / 2 + (i / 59) * W, 3.4 + Math.sin(i * 0.6) * 0.25, D * 0.45); scene.add(b); }
  }

  // DJ booth / panggung + LED wall
  const st = club.plan.stage;
  const led = ledTexture();
  const ledW = rooftop ? 8 : 16;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(ledW, rooftop ? 3 : 4.2), new THREE.MeshBasicMaterial({ map: led.tex, toneMapped: false }));
  wall.position.set(X(st.x), rooftop ? 2.6 : 2.6, rooftop ? Z(st.y) - 1.4 : 0.02);
  scene.add(wall);
  const booth = new THREE.Mesh(new THREE.BoxGeometry(st.w * S, 1.15, st.h * S), new THREE.MeshStandardMaterial({ color: 0x15171f, roughness: 0.4, metalness: 0.6 }));
  booth.position.set(X(st.x), 0.575, Z(st.y + st.h / 2));
  scene.add(booth);
  const boothFront = new THREE.Mesh(new THREE.PlaneGeometry(st.w * S, 0.12), new THREE.MeshBasicMaterial({ color: GLOW }));
  boothFront.position.set(X(st.x), 1.0, Z(st.y + st.h) + 0.01); scene.add(boothFront);
  const stageTarget = new THREE.Vector3(X(st.x), 2.2, Z(st.y + st.h / 2));

  // Zona (dance floor, bar)
  club.plan.zones.forEach((z) => {
    if (z.bar) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(z.w * S, 1.1, 0.8), new THREE.MeshStandardMaterial({ color: 0x1b1712, roughness: 0.35, metalness: 0.4 }));
      bar.position.set(X(z.x), 0.55, Z(z.y)); scene.add(bar);
      const glowStrip = new THREE.Mesh(new THREE.PlaneGeometry(z.w * S, 0.08), new THREE.MeshBasicMaterial({ color: 0xffb35c }));
      glowStrip.position.set(X(z.x), 1.02, Z(z.y) - 0.41); glowStrip.rotation.y = Math.PI; scene.add(glowStrip);
      const shelf = new THREE.Mesh(new THREE.PlaneGeometry(z.w * S, 1.4), new THREE.MeshBasicMaterial({ color: 0x3a2610 }));
      shelf.position.set(X(z.x), 2.1, D - 0.05); shelf.rotation.y = Math.PI; if (!rooftop) scene.add(shelf);
    } else if (!z.glass) {
      const df = new THREE.Mesh(new THREE.PlaneGeometry(z.w * S, z.h * S), new THREE.MeshStandardMaterial({ color: 0x101a2e, emissive: 0x0d2a55, emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.4 }));
      df.rotation.x = -Math.PI / 2; df.position.set(X(z.x), 0.01, Z(z.y)); scene.add(df);
      // kerumunan di dance floor
      const pts = [];
      for (let i = 0; i < 70; i++) pts.push({ x: X(z.x) + (Math.random() - 0.5) * z.w * S * 0.9, z: Z(z.y) + (Math.random() - 0.5) * z.h * S * 0.9 });
      scene.userData.crowd = crowd(scene, pts);
    }
  });

  // Meja dari denah
  const tableMeshes = {};
  club.plan.tables.forEach((t) => {
    const color = new THREE.Color(TABLE_CATS[t.cat].color);
    const mat = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.55), emissive: color, emissiveIntensity: 0.12, roughness: 0.55 });
    const g = new THREE.Group();
    if (t.r) {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(t.r * S, t.r * S, 0.06, 24), mat); top.position.y = 1.05;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 1.05, 10), new THREE.MeshStandardMaterial({ color: 0x222, metalness: 0.8, roughness: 0.3 })); leg.position.y = 0.52;
      g.add(top, leg);
    } else {
      const w = t.w * S, d = t.h * S;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), mat); seat.position.y = 0.225;
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, 0.25), mat);
      // sandaran di sisi yang membelakangi panggung
      back.position.set(0, 0.6, d / 2 - 0.12);
      const tbl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.5, d * 0.35), new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.3, metalness: 0.5 }));
      tbl.position.set(0, 0.5, -d * 0.1);
      g.add(seat, back, tbl);
      // orientasi menghadap panggung
      g.lookAt(new THREE.Vector3(X(st.x) - X(t.x), 0, Z(st.y) - Z(t.y)).normalize().multiplyScalar(-1));
    }
    g.position.set(X(t.x), 0, Z(t.y));
    scene.add(g);
    tableMeshes[t.id] = { group: g, mat };
  });

  const mk = marker(); scene.add(mk);
  const moveBeams = beams(scene, [new THREE.Vector3(-6, rooftop ? 6 : H, 3), new THREE.Vector3(6, rooftop ? 6 : H, 3), new THREE.Vector3(0, rooftop ? 6 : H, 6)], [0x6c8cff, 0xd056ff, 0x37d0ff], rooftop ? 8 : H);

  let sel = null;
  const api = {
    scene,
    stageTarget,
    overview: () => ({ eye: new THREE.Vector3(0, rooftop ? 9 : 4.6, D + (rooftop ? 6 : -0.6)), look: new THREE.Vector3(0, 0.6, D * 0.42) }),
    eyeFor(t) {
      const seated = t.cat === 'vip' || t.cat === 'sofa';
      const eye = new THREE.Vector3(X(t.x), seated ? 1.15 : 1.6, Z(t.y) + (t.h ? t.h * S * 0.15 : 0.6));
      return { eye, look: stageTarget.clone() };
    },
    select(id) {
      if (sel) { sel.mat.emissiveIntensity = 0.12; }
      sel = tableMeshes[id];
      const t = club.plan.tables.find((x) => x.id === id);
      if (sel && t) { sel.mat.emissiveIntensity = 0.9; mk.visible = true; mk.position.set(X(t.x), 0.02, Z(t.y)); } else mk.visible = false;
    },
    animate(t) {
      led.draw(t);
      moveBeams(t);
      scene.userData.crowd?.(t);
      magenta.intensity = 30 + Math.sin(t * 2.1) * 18;
      cyan.intensity = 30 + Math.cos(t * 1.7) * 18;
      mk.rotation.y = t;
    },
  };
  return api;
}

// =========================================================
// 2) KONSER ARENA / TEATER — dari SEATMAPS.arena / theater
// =========================================================
export function buildConcert(map, { theater = false } = {}) {
  const S = theater ? 0.42 : 0.55;
  const X = (x) => (x - 50) * S, Z = (y) => y * S;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060b);
  scene.fog = new THREE.FogExp2(0x04060b, theater ? 0.018 : 0.012);
  scene.add(new THREE.HemisphereLight(0x50607e, 0x050505, theater ? 0.75 : 0.5));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ color: theater ? 0x2a1216 : 0x0b0d12, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = 30; scene.add(floor);

  // Panggung
  const st = map.stage;
  const stageW = st.w * S, stageD = st.h * S * 1.4, stageH = theater ? 1.1 : 1.8;
  const stage = new THREE.Mesh(new THREE.BoxGeometry(stageW, stageH, stageD), new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.5, metalness: 0.3 }));
  stage.position.set(X(st.x), stageH / 2, Z(st.y));
  scene.add(stage);
  const stageTarget = new THREE.Vector3(X(st.x), stageH + 2, Z(st.y));

  const led = ledTexture(256, 128, theater ? ['#b27a2f', '#ffcf86', '#fff2d6'] : ['#2f8cf0', '#6cc6ff', '#d056ff']);
  const scrW = stageW * 0.8, scrH = theater ? 4 : 8;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), new THREE.MeshBasicMaterial({ map: led.tex, toneMapped: false }));
  screen.position.set(X(st.x), stageH + scrH / 2 + 0.6, Z(st.y) - stageD / 2 + 0.05);
  scene.add(screen);
  if (!theater) {
    // layar samping + rangka truss
    [-1, 1].forEach((s) => {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(5, 8), new THREE.MeshBasicMaterial({ map: led.tex, toneMapped: false }));
      side.position.set(X(st.x) + s * (stageW / 2 + 4), 7, Z(st.y) + 1); scene.add(side);
    });
    const truss = new THREE.MeshStandardMaterial({ color: 0x8a8f99, metalness: 0.9, roughness: 0.3 });
    [-1, 1].forEach((s) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 0.5), truss); p.position.set(X(st.x) + s * (stageW / 2 - 0.5), 7, Z(st.y) - stageD / 2 + 0.6); scene.add(p); });
    const top = new THREE.Mesh(new THREE.BoxGeometry(stageW, 0.5, 0.5), truss); top.position.set(X(st.x), 14, Z(st.y) - stageD / 2 + 0.6); scene.add(top);
  } else {
    // tirai teater
    const curtain = new THREE.MeshStandardMaterial({ color: 0x5a0f18, roughness: 0.9 });
    [-1, 1].forEach((s) => { const c = new THREE.Mesh(new THREE.BoxGeometry(3, 8, 0.3), curtain); c.position.set(X(st.x) + s * (stageW / 2 + 1.2), 4, Z(st.y) - stageD / 2 + 0.4); scene.add(c); });
    const wallM = new THREE.MeshStandardMaterial({ color: 0x2a1a17, roughness: 0.9 });
    [-1, 1].forEach((s) => { const w = new THREE.Mesh(new THREE.BoxGeometry(0.4, 12, 40), wallM); w.position.set(s * 24, 6, 18); scene.add(w); });
  }
  // musisi di panggung (siluet)
  crowd(scene, [-3, -1, 1.2, 3.4].map((x) => ({ x: X(st.x) + x, z: Z(st.y), y: stageH })), { color: 0x0b0b10, scale: 1.05 });

  const lightA = new THREE.SpotLight(0x6c8cff, 400, 80, 0.5, 0.6, 1.2); lightA.position.set(-10, 16, Z(st.y) + 4); lightA.target.position.set(0, 0, Z(st.y) + 18);
  const lightB = new THREE.SpotLight(theater ? 0xffd08a : 0xd056ff, 400, 80, 0.5, 0.6, 1.2); lightB.position.set(10, 16, Z(st.y) + 4); lightB.target.position.set(0, 0, Z(st.y) + 18);
  const front = new THREE.PointLight(0xffffff, theater ? 120 : 80, 40, 1.6); front.position.set(0, 7, Z(st.y) + 8);
  scene.add(lightA, lightA.target, lightB, lightB.target, front);

  // Section: festival (berdiri) + kursi bertingkat
  const seats = seatsFor(map);
  const seatGeo = new THREE.BoxGeometry(0.55, 0.5, 0.5);
  const seatMesh = new THREE.InstancedMesh(seatGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), seats.length);
  const riserGeo = new THREE.BoxGeometry(1, 1, 1);
  const riserMesh = new THREE.InstancedMesh(riserGeo, new THREE.MeshStandardMaterial({ color: 0x1a1d25, roughness: 0.9 }), seats.length);
  const d = new THREE.Object3D(), col = new THREE.Color();
  const seatPos = {};
  const people = [];
  const stageWorld = new THREE.Vector2(X(st.x), Z(st.y));
  seats.forEach((s, i) => {
    const elev = (theater ? 0.35 : 0.55) * s.rowIndex + (theater ? 0.2 : 0.6) + (s.sec.startsWith('C') || s.sec === 'BAL' ? (theater ? 3.2 : 2.5) : 0);
    const x = X(s.x), z = Z(s.y);
    d.position.set(x, elev + 0.25, z);
    d.lookAt(stageWorld.x, elev + 0.25, stageWorld.y);
    d.scale.set(1, 1, 1);
    d.updateMatrix();
    seatMesh.setMatrixAt(i, d.matrix);
    seatMesh.setColorAt(i, col.set(CAT_COLORS[s.cat] || '#888').multiplyScalar(0.45));
    d.position.set(x, elev / 2, z); d.scale.set(S * 1.6, Math.max(0.01, elev), S * 1.6); d.rotation.set(0, 0, 0); d.updateMatrix();
    riserMesh.setMatrixAt(i, d.matrix);
    seatPos[s.id] = { x, z, elev, s };
    if ((i * 7919) % 10 < 6) people.push({ x, z, y: elev });
  });
  scene.add(seatMesh, riserMesh);
  const crowdFns = [];
  if (people.length) crowdFns.push(crowd(scene, people, { scale: 0.95 }));
  map.sections.filter((s) => s.ga).forEach((sec) => {
    const area = new THREE.Mesh(new THREE.PlaneGeometry(sec.w * S, sec.h * S), new THREE.MeshStandardMaterial({ color: 0x141a26, roughness: 0.8 }));
    area.rotation.x = -Math.PI / 2; area.position.set(X(sec.x), 0.02, Z(sec.y)); scene.add(area);
    const pts = [];
    for (let i = 0; i < 260; i++) pts.push({ x: X(sec.x) + (Math.random() - 0.5) * sec.w * S * 0.95, z: Z(sec.y) + (Math.random() - 0.5) * sec.h * S * 0.9 });
    crowdFns.push(crowd(scene, pts));
  });

  const moveBeams = beams(scene, [-12, -6, 0, 6, 12].map((x) => new THREE.Vector3(x, 14, Z(st.y) - 1)), theater ? [0xffd08a] : [0x6c8cff, 0xd056ff, 0x37d0ff], 22);
  const mk = marker(); scene.add(mk);

  return {
    scene,
    stageTarget,
    seatPos,
    overview: () => ({ eye: new THREE.Vector3(0, theater ? 9 : 16, Z(80) + 6), look: new THREE.Vector3(0, 1, Z(st.y) + 6) }),
    eyeFor(seatId) {
      const p = seatPos[seatId];
      if (!p) return null;
      return { eye: new THREE.Vector3(p.x, p.elev + 1.2, p.z), look: stageTarget.clone() };
    },
    eyeForGA(sec) {
      return { eye: new THREE.Vector3(X(sec.x), 1.65, Z(sec.y - sec.h * 0.25)), look: stageTarget.clone() };
    },
    select(seatId) {
      const p = seatPos[seatId];
      if (p) { mk.visible = true; mk.position.set(p.x, p.elev + 0.02, p.z); } else mk.visible = false;
    },
    animate(t) { led.draw(t); moveBeams(t); crowdFns.forEach((f) => f(t)); mk.rotation.y = t; },
  };
}

// =========================================================
// 3) STADION / ARENA OLAHRAGA — dari SEATMAPS.stadium
// =========================================================
function pitchTexture(court) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 600;
  const x = c.getContext('2d');
  if (court) {
    x.fillStyle = '#b57a45'; x.fillRect(0, 0, 1024, 600);
    for (let i = 0; i < 1024; i += 32) { x.fillStyle = i % 64 ? '#bb8150' : '#ad733f'; x.fillRect(i, 0, 32, 600); }
    x.strokeStyle = '#fff'; x.lineWidth = 6;
    x.strokeRect(30, 30, 964, 540); x.beginPath(); x.moveTo(512, 30); x.lineTo(512, 570); x.stroke();
    x.beginPath(); x.arc(512, 300, 70, 0, Math.PI * 2); x.stroke();
    [[30, 1], [994, -1]].forEach(([bx, s]) => { x.strokeRect(s > 0 ? bx : bx - 190, 210, 190, 180); x.beginPath(); x.arc(bx, 300, 250, -Math.PI / 2.6, Math.PI / 2.6, s < 0); x.stroke(); });
  } else {
    for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#2f7d3b' : '#358a42'; x.fillRect((i * 1024) / 12, 0, 1024 / 12 + 1, 600); }
    x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 5;
    x.strokeRect(24, 24, 976, 552); x.beginPath(); x.moveTo(512, 24); x.lineTo(512, 576); x.stroke();
    x.beginPath(); x.arc(512, 300, 80, 0, Math.PI * 2); x.stroke();
    x.strokeRect(24, 160, 150, 280); x.strokeRect(850, 160, 150, 280);
    x.strokeRect(24, 230, 55, 140); x.strokeRect(945, 230, 55, 140);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildStadium(map, { court = false } = {}) {
  const S = court ? 0.75 : 1.5;
  const X = (x) => (x - 50) * S, Z = (y) => (y - 40) * S;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(court ? 0x06080d : 0x0b1830);
  scene.fog = new THREE.Fog(court ? 0x06080d : 0x0b1830, 60, court ? 140 : 320);
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x20242c, court ? 1.0 : 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(20, 60, 10); scene.add(sun);

  const st = map.stage;
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(st.w * S, st.h * S), new THREE.MeshStandardMaterial({ map: pitchTexture(court), roughness: court ? 0.4 : 0.9 }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.set(X(st.x), 0.01, Z(st.y)); scene.add(pitch);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: court ? 0x15181f : 0x1f5a2a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const stageTarget = new THREE.Vector3(X(st.x), 0.5, Z(st.y));

  // Pemain (siluet) di lapangan
  const players = [];
  for (let i = 0; i < (court ? 10 : 22); i++) players.push({ x: X(st.x) + (Math.random() - 0.5) * st.w * S * 0.8, z: Z(st.y) + (Math.random() - 0.5) * st.h * S * 0.8 });
  const playerCrowd = crowd(scene, players, { color: 0xd9e4f2, scale: 1 });

  const seats = seatsFor(map);
  const tierMat = new THREE.MeshStandardMaterial({ color: 0x2b3240, roughness: 0.95 });
  const seatPos = {};
  const people = [];
  const tierGeo = new THREE.BoxGeometry(1, 1, 1);
  const tiers = new THREE.InstancedMesh(tierGeo, tierMat, seats.length);
  const d = new THREE.Object3D();
  const step = 1.55 * S;
  seats.forEach((s, i) => {
    const elev = 1.2 + s.rowIndex * (court ? 0.55 : 0.9);
    const x = X(s.x), z = Z(s.y);
    d.position.set(x, elev / 2, z); d.scale.set(step, elev, step); d.updateMatrix();
    tiers.setMatrixAt(i, d.matrix);
    seatPos[s.id] = { x, z, elev, s };
    // isi tiap posisi kursi dengan beberapa penonton agar tribun terasa penuh
    const fill = court ? 2 : 4;
    for (let k = 0; k < fill; k++) people.push({ x: x + (Math.random() - 0.5) * step * 0.8, z: z + (Math.random() - 0.5) * step * 0.8, y: elev });
  });
  scene.add(tiers);
  const crowdMesh = (() => {
    const geo = new THREE.CapsuleGeometry(0.22, 0.6, 2, 5); geo.translate(0, 0.5, 0);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), people.length);
    const c = new THREE.Color();
    const palettes = court ? [0x1b6fcf, 0xe0e6ef, 0xd9a400] : [0x1b6fcf, 0xe5484d, 0xf2f2f2, 0x1f2a3a];
    people.forEach((p, i) => { d.position.set(p.x, p.y, p.z); d.scale.setScalar(1); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, c.set(palettes[i % palettes.length]).multiplyScalar(0.55 + Math.random() * 0.3)); });
    scene.add(m);
    return m;
  })();

  // Tiang lampu / atap
  if (!court) {
    const pole = new THREE.MeshStandardMaterial({ color: 0x9aa3b0, metalness: 0.8, roughness: 0.4 });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 50, 10), pole); p.position.set(sx * 80, 25, sz * 62); scene.add(p);
      const l = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 0.6), lamp); l.position.set(sx * 80, 50, sz * 62); l.lookAt(0, 0, 0); scene.add(l);
    });
  } else {
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(140, 120), new THREE.MeshStandardMaterial({ color: 0x0a0c12 }));
    roof.rotation.x = Math.PI / 2; roof.position.y = 26; scene.add(roof);
    const board = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 8), new THREE.MeshBasicMaterial({ map: ledTexture().tex, toneMapped: false }));
    board.position.set(X(st.x), 16, Z(st.y)); scene.add(board);
    const spot = new THREE.PointLight(0xffffff, 900, 80, 1.5); spot.position.set(0, 22, 0); scene.add(spot);
  }

  const mk = marker(); scene.add(mk);
  return {
    scene, stageTarget, seatPos,
    overview: () => ({ eye: new THREE.Vector3(0, court ? 26 : 60, Z(95)), look: stageTarget.clone() }),
    eyeFor(seatId) {
      const p = seatPos[seatId];
      if (!p) return null;
      return { eye: new THREE.Vector3(p.x, p.elev + 1.2, p.z), look: stageTarget.clone() };
    },
    select(seatId) { const p = seatPos[seatId]; if (p) { mk.visible = true; mk.position.set(p.x, p.elev + 0.05, p.z); } else mk.visible = false; },
    animate(t) { playerCrowd(t); mk.rotation.y = t; crowdMesh.visible = true; },
  };
}

// =========================================================
// 4) BALLROOM — susunan banquet (untuk sewa venue)
// =========================================================
export function buildBallroom({ layout = 'banquet' } = {}) {
  const W = 36, D = 26, H = 8;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120d0a);
  scene.fog = new THREE.Fog(0x120d0a, 30, 70);
  scene.add(new THREE.HemisphereLight(0xffe2b8, 0x2a1a12, 0.9));

  const carpetTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#4a1d26'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(214,170,100,0.35)'; x.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(32 + i * 64, 32 + j * 64, 18, 0, Math.PI * 2); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 7); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = D / 2; scene.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb6, roughness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xb8924c, metalness: 0.7, roughness: 0.35 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.3), wallMat); back.position.set(0, H / 2, 0); scene.add(back);
  const rear = back.clone(); rear.position.z = D; scene.add(rear);
  [-1, 1].forEach((s) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.3, H, D), wallMat); w.position.set(s * W / 2, H / 2, D / 2); scene.add(w);
    for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, H, 0.5), trim); p.position.set(s * (W / 2 - 0.25), H / 2, 2 + i * 3.6); scene.add(p); }
  });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0xe9e0d0, roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, D / 2); scene.add(ceil);

  // Panggung + layar
  const stage = new THREE.Mesh(new THREE.BoxGeometry(14, 0.8, 4), new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.5 }));
  stage.position.set(0, 0.4, 2.2); scene.add(stage);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.4), new THREE.MeshBasicMaterial({ map: textTexture('SELAMAT DATANG', { bg: '#1a1410', fg: '#f3dcae', font: '700 96px "Plus Jakarta Sans", serif' }), toneMapped: false }));
  screen.position.set(0, 3.6, 0.2); scene.add(screen);
  const stageTarget = new THREE.Vector3(0, 2.2, 2.2);

  // Lampu kristal
  const crystal = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd58a, emissiveIntensity: 1.3, roughness: 0.2, metalness: 0.3 });
  const chandeliers = [];
  [[-9, 8], [9, 8], [-9, 17], [9, 17], [0, 12.5]].forEach(([x, z]) => {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), crystal); g.add(core);
    for (let i = 0; i < 14; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), crystal); const a = (i / 14) * Math.PI * 2; c.position.set(Math.cos(a) * 1.1, -0.4 - (i % 2) * 0.3, Math.sin(a) * 1.1); g.add(c); }
    g.position.set(x, H - 1.6, z); scene.add(g); chandeliers.push(g);
  });
  [[-9, 12], [9, 12], [0, 20]].forEach(([x, z]) => { const l = new THREE.PointLight(0xffd39a, 90, 28, 1.4); l.position.set(x, H - 2, z); scene.add(l); });

  // Susunan meja
  const cloth = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.85 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 0.5, roughness: 0.4 });
  const tables = [];
  if (layout === 'teater') {
    for (let r = 0; r < 14; r++) for (let c = 0; c < 22; c++) tables.push({ chairOnly: true, x: -13 + c * 1.25 + (c >= 11 ? 1.5 : 0), z: 7 + r * 1.2 });
  } else {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) tables.push({ x: -12.5 + c * 5, z: 7.5 + r * 4.3 });
  }
  const chairs = [];
  tables.forEach((t) => {
    if (t.chairOnly) { chairs.push({ x: t.x, z: t.z, rot: Math.PI }); return; }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.76, 28), cloth); top.position.set(t.x, 0.38, t.z); scene.add(top);
    const flowers = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: 0xd98a9a, roughness: 0.8 })); flowers.position.set(t.x, 0.95, t.z); scene.add(flowers);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; chairs.push({ x: t.x + Math.cos(a) * 1.45, z: t.z + Math.sin(a) * 1.45, rot: -a + Math.PI / 2 }); }
  });
  const chairGeo = new THREE.BoxGeometry(0.45, 0.95, 0.45); chairGeo.translate(0, 0.475, 0);
  const chairMesh = new THREE.InstancedMesh(chairGeo, chairMat, chairs.length);
  const d = new THREE.Object3D();
  chairs.forEach((c, i) => { d.position.set(c.x, 0, c.z); d.rotation.set(0, c.rot, 0); d.updateMatrix(); chairMesh.setMatrixAt(i, d.matrix); });
  scene.add(chairMesh);

  const views = [
    { id: 'pintu', label: 'Pintu masuk', sub: 'Kesan pertama tamu', eye: new THREE.Vector3(0, 1.7, D - 1), look: new THREE.Vector3(0, 2, 2) },
    { id: 'tengah', label: 'Tengah ruangan', sub: 'Meja tamu baris ke-3', eye: new THREE.Vector3(2.5, 1.25, 15.5), look: stageTarget.clone() },
    { id: 'vip', label: 'Meja VIP depan', sub: '±5 m dari panggung', eye: new THREE.Vector3(-2.5, 1.25, 8.6), look: stageTarget.clone() },
    { id: 'panggung', label: 'Dari panggung', sub: 'Sudut pandang MC & pengantin', eye: new THREE.Vector3(0, 2.6, 3.2), look: new THREE.Vector3(0, 1, D) },
    { id: 'sudut', label: 'Sudut belakang', sub: 'Meja paling jauh', eye: new THREE.Vector3(-14, 1.25, 22), look: stageTarget.clone() },
  ];
  return {
    scene, stageTarget, views,
    overview: () => views[0],
    animate(t) { chandeliers.forEach((c, i) => (c.rotation.y = t * 0.05 + i)); },
  };
}

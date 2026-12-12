// Geometri kursi bersama untuk peta kursi 2D (SVG) dan pandangan 3D (three.js).
// Dengan sumber koordinat yang sama, "Lihat dari kursi" benar-benar dihitung dari posisi kursi.
export const SEAT_GAP = 1.55; // jarak antar kursi dalam satuan denah

export function sectionSeats(sec) {
  if (sec.ga) return [];
  const seats = [];
  const rad = ((sec.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const w = (sec.cols - 1) * SEAT_GAP, h = (sec.rows - 1) * SEAT_GAP;
  // Baris 1 = paling dekat panggung (sisi atas section), kecuali tribun bawah panggung lapangan
  for (let r = 0; r < sec.rows; r++) {
    for (let c = 0; c < sec.cols; c++) {
      const lx = c * SEAT_GAP - w / 2, ly = r * SEAT_GAP - h / 2;
      seats.push({
        id: `${sec.id}-${String.fromCharCode(65 + r)}${c + 1}`,
        row: String.fromCharCode(65 + r), rowIndex: r, col: c + 1,
        x: sec.x + lx * cos - ly * sin,
        y: sec.y + lx * sin + ly * cos,
      });
    }
  }
  return seats;
}

// Arah "baris pertama" untuk tribun stadion: baris A selalu paling dekat lapangan.
export function stadiumSeats(sec, stage) {
  const seats = sectionSeats(sec);
  const dir = { x: stage.x - sec.x, y: stage.y - sec.y };
  const horiz = Math.abs(dir.x) > Math.abs(dir.y);
  const w = (sec.cols - 1) * SEAT_GAP, h = (sec.rows - 1) * SEAT_GAP;
  return seats.map((s) => {
    let ri;
    if (horiz) ri = dir.x > 0 ? sec.cols - s.col : s.col - 1;
    else ri = dir.y > 0 ? sec.rows - 1 - s.rowIndex : s.rowIndex;
    const label = String.fromCharCode(65 + ri);
    return { ...s, rowIndex: ri, row: label, id: `${sec.id}-${label}${horiz ? s.rowIndex + 1 : s.col}` , _w: w, _h: h };
  });
}

export function seatsFor(map) {
  const out = [];
  map.sections.forEach((sec) => {
    const list = map.stage.pitch ? stadiumSeats(sec, map.stage) : sectionSeats(sec);
    list.forEach((s) => out.push({ ...s, sec: sec.id, cat: sec.cat }));
  });
  return out;
}

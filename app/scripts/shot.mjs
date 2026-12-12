// Utilitas screenshot cepat: node scripts/shot.mjs <url> <out.png> [width] [height] [fullPage]
import { chromium } from 'playwright';
const [,, u, out, w = '1440', h = '900', full = '0', wait = '2500'] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +w < 500 ? 2 : 1 });
const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(u, { waitUntil: 'networkidle' });
if (full === '1') { await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); }); }
await p.waitForTimeout(+wait);
await p.screenshot({ path: out, fullPage: full === '1' });
console.log(errs.length ? errs.join('\n') : 'no errors');
await b.close();

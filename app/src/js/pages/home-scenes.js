// Adegan gulir beranda: panel pilar saling menindih, foto bergerak lebih lambat dari teks.
// Hanya transform & opacity yang dianimasikan (dikerjakan GPU), mengikuti posisi gulir.
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { lenisReady } from '../core/motion.js';

export async function initScenes() {
  gsap.registerPlugin(ScrollTrigger);
  (await lenisReady)?.on('scroll', ScrollTrigger.update);
  // Pilar pertama: foto terlihat lewat huruf O pada VENOVIA, lalu jendela itu membuka selayar penuh.
  const portal = document.querySelector('.pillar.portal');
  if (portal) {
    const ph = portal.querySelector('.ph'), word = portal.querySelector('.portal-word'), copy = portal.querySelector('.container');
    copy.style.pointerEvents = 'none'; // tombol belum bisa diklik selama belum terlihat
    // Lubang huruf O dalam koordinat viewBox: x 394–482, y 20–80, sudut 15
    const hole = () => {
      const b = word.getBoundingClientRect(), p = portal.getBoundingClientRect(), k = b.width / 792;
      const l = b.left - p.left, t = b.top - p.top;
      return `inset(${t}px ${p.width - l - 504 * k}px ${p.height - t - 100 * k}px ${l + 372 * k}px round ${34 * k}px)`;
    };
    const st = { trigger: portal, start: 'top top', end: () => `+=${innerHeight * 0.9}`, scrub: true, invalidateOnRefresh: true, onUpdate: (s) => { copy.style.pointerEvents = s.progress > 0.8 ? '' : 'none'; }, onRefresh: (s) => { copy.style.pointerEvents = s.progress > 0.8 ? '' : 'none'; } };
    // Pengguna keyboard: fokus ke tautan di panel ini langsung membuka panelnya
    copy.addEventListener('focusin', () => { const y = portal.parentElement.getBoundingClientRect().top + scrollY + innerHeight * 0.92; if (scrollY < y) scrollTo({ top: y, behavior: 'instant' }); });
    gsap.timeline({ scrollTrigger: st, defaults: { ease: 'none' } })
      .fromTo(ph, { clipPath: hole }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', duration: 0.72, ease: 'power2.in' }, 0)
      .fromTo(portal.querySelector('.pw-l'), { x: 0 }, { x: -460, duration: 0.72, ease: 'power2.in' }, 0)
      .fromTo(portal.querySelector('.pw-r'), { x: 0 }, { x: 460, duration: 0.72, ease: 'power2.in' }, 0)
      .fromTo(copy, { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power1.out' }, 0.72);
  }
  const mm = gsap.matchMedia();
  mm.add('(min-height: 541px)', () => {
    const panels = gsap.utils.toArray('.pillar');
    panels.forEach((p, i) => {
      // masuk: tepi atas miring searah huruf V, lalu rata saat panel penuh
      if (i) gsap.fromTo(p, { clipPath: `polygon(0 ${i % 2 ? 26 : 0}%, 100% ${i % 2 ? 0 : 26}%, 100% 100%, 0 100%)` }, { clipPath: 'polygon(0 0%, 100% 0%, 100% 100%, 0 100%)', ease: 'none', scrollTrigger: { trigger: p, start: 'top bottom', end: 'top top', scrub: true } });
      // foto bergeser dari bawah saat panel naik
      if (i) gsap.fromTo(p.querySelector('.ph img'), { yPercent: -14, scale: 1.18 }, { yPercent: 0, scale: 1.02, ease: 'none', scrollTrigger: { trigger: p, start: 'top bottom', end: 'top top', scrub: true } });
      if (i) gsap.from(p.querySelectorAll('.container > *'), { y: 60, ease: 'none', scrollTrigger: { trigger: p, start: 'top 85%', end: 'top 8%', scrub: true } });
      // keluar: panel mundur & meredup saat ditindih panel berikutnya
      const next = panels[i + 1];
      if (next) {
        const st = { trigger: next, start: 'top bottom', end: 'top top', scrub: true };
        gsap.to(p.querySelector('.shade'), { opacity: 0.72, ease: 'none', scrollTrigger: st });
        gsap.to(p.querySelector('.container'), { yPercent: -9, ease: 'none', scrollTrigger: { ...st } });
      }
    });
  });
  // Hero menjauh pelan saat ditinggalkan
  gsap.to('.home-hero .cine-bg', { yPercent: 14, ease: 'none', scrollTrigger: { trigger: '.home-hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.home-hero .cine-in', { opacity: 0, y: -40, ease: 'none', scrollTrigger: { trigger: '.home-hero', start: '35% top', end: '85% top', scrub: true } });
  // Partner: tepi miring foto terbuka
  gsap.fromTo('.pt-media', { clipPath: 'polygon(0 0, 46% 0, 22% 100%, 0 100%)' }, { clipPath: 'polygon(0 0, 100% 0, 76% 100%, 0 100%)', ease: 'none', scrollTrigger: { trigger: '.pt', start: 'top 85%', end: 'top 25%', scrub: true } });
  ScrollTrigger.refresh();
}

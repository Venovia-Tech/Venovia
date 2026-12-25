// Adegan gulir beranda: panel pilar saling menindih, foto bergerak lebih lambat dari teks.
// Hanya transform & opacity yang dianimasikan (dikerjakan GPU), mengikuti posisi gulir.
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { lenisReady } from '../core/motion.js';

export async function initScenes() {
  gsap.registerPlugin(ScrollTrigger);
  (await lenisReady)?.on('scroll', ScrollTrigger.update);
  const mm = gsap.matchMedia();
  mm.add('(min-height: 541px)', () => {
    const panels = gsap.utils.toArray('.pillar');
    panels.forEach((p, i) => {
      // masuk: foto bergeser dari bawah saat panel naik
      gsap.fromTo(p.querySelector('.ph img'), { yPercent: i ? -14 : -8, scale: 1.18 }, { yPercent: 0, scale: 1.02, ease: 'none', scrollTrigger: { trigger: p, start: 'top bottom', end: 'top top', scrub: true } });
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
  gsap.fromTo('.footer-word', { yPercent: 40 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.site-footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });
  ScrollTrigger.refresh();
}

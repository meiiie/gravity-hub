import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { animate, stagger } from 'animejs';

// GSAP owns content/scroll; anime.js v4 owns decorative starlight only.
// The HTML is visible and fully usable when this progressive enhancement fails.
gsap.registerPlugin(ScrollTrigger);
const toggle = document.querySelector<HTMLButtonElement>('#motion-toggle')!;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let paused = false;
let media: gsap.MatchMedia | undefined;
let hasEntered = false;

function configureMotion() {
  media?.revert();
  document.documentElement.toggleAttribute('data-motion-off', paused || reduced.matches);
  toggle.hidden = false;
  toggle.disabled = reduced.matches;
  toggle.setAttribute('aria-pressed', String(paused || reduced.matches));
  toggle.textContent = reduced.matches ? 'Đã giảm chuyển động' : paused ? 'Bật chuyển động' : 'Tắt chuyển động';
  if (paused || reduced.matches) return;

  media = gsap.matchMedia();
  media.add({ desktop: '(min-width: 901px)', all: '(min-width: 0px)' }, (context) => {
    if (!hasEntered) {
      gsap.timeline({ defaults: { ease: 'power2.out' } })
        .from('.nav', { y: -12, opacity: 0, duration: 0.8 })
        .from('.hero-heading > *, .hero-action, .hero-bottom, .hero-meta', {
          y: 22, opacity: 0, duration: 1, stagger: 0.1, clearProps: 'all',
        }, 0.15);
      hasEntered = true;
    }
    if (context.conditions?.desktop) {
      gsap.to('.landscape', {
        yPercent: 7, ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1 },
      });
    }
    // Scroll reveals move only: never dim real content waiting for a callback.
    gsap.utils.toArray<HTMLElement>('.section-head, .feature-grid > article, .feature-small, .install-panel, .faq > div, .closing').forEach((element) => {
      gsap.from(element, {
        y: 24, duration: 0.8, ease: 'power2.out',
        scrollTrigger: { trigger: element, start: 'top 96%', once: true },
      });
    });
    const stars = animate('.starlight i', {
      y: [0, -9, 0], opacity: [0.15, 0.65, 0.15],
      duration: 5200, delay: stagger(700), loop: true, ease: 'inOutSine',
    });
    // Do not animate an offscreen hero or a hidden browser tab.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !document.hidden) stars.resume();
      else stars.pause();
    });
    observer.observe(document.querySelector('.hero')!);
    const onVisibility = () => {
      const hero = document.querySelector('.hero')!.getBoundingClientRect();
      if (document.hidden || hero.bottom <= 0) stars.pause();
      else stars.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stars.revert();
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });
}

toggle.addEventListener('click', () => { paused = !paused; configureMotion(); });
reduced.addEventListener('change', configureMotion);
configureMotion();

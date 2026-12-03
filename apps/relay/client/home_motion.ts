import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { animate, stagger } from 'animejs';

// GSAP owns entrances/scroll depth; anime.js v4 owns the desk's ambient details.
// Content and installer controls do not depend on either library.
gsap.registerPlugin(ScrollTrigger);
const toggle = document.querySelector<HTMLButtonElement>('#motion-toggle')!;
const hero = document.querySelector<HTMLElement>('.hero')!;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let paused = false;
let heroVisible = true;
let media: gsap.MatchMedia | undefined;
let hasEntered = false;

// Keep these outside GSAP contexts: pause holds the frame, resume keeps its phase.
const ambient = [
  animate('.scene-lamp-glow', {
    opacity: [0.45, 0.8, 0.45], duration: 5800,
    loop: true, ease: 'inOutSine', autoplay: false,
  }),
  animate('.scene-signal', {
    opacity: [0.35, 1, 0.35], duration: 3000, delay: stagger(600),
    loop: true, ease: 'inOutSine', autoplay: false,
  }),
  animate('.scene-steam', {
    y: [0, -4, 0], opacity: [0.3, 0.8, 0.3], duration: 4500,
    loop: true, ease: 'inOutSine', autoplay: false,
  }),
];

function updateAmbient() {
  const running = !paused && !reduced.matches && heroVisible && !document.hidden;
  ambient.forEach((animation) => running ? animation.resume() : animation.pause());
}

function configureMotion() {
  media?.revert();
  document.documentElement.toggleAttribute('data-motion-off', paused || reduced.matches);
  toggle.hidden = false;
  toggle.disabled = reduced.matches;
  toggle.setAttribute('aria-pressed', String(paused || reduced.matches));
  toggle.textContent = reduced.matches ? 'Đã giảm chuyển động' : paused ? 'Bật chuyển động' : 'Tắt chuyển động';
  updateAmbient();
  if (paused || reduced.matches) return;

  media = gsap.matchMedia();
  media.add({ desktop: '(min-width: 901px)', all: '(min-width: 0px)' }, (context) => {
    if (!hasEntered) {
      gsap.timeline({ defaults: { ease: 'power2.out' } })
        .from('.nav', { y: -10, opacity: 0, duration: 0.7, clearProps: 'all' })
        .from('.hero-copy > *, .workbench, .hero-foot', {
          y: 18, opacity: 0, duration: 0.9, stagger: 0.08, clearProps: 'all',
        }, 0.12);
      hasEntered = true;
    }
    if (context.conditions?.desktop) {
      gsap.to('.workbench', {
        y: 18, ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 1 },
      });
    }
    // Move only: never hide text while waiting for a scroll callback.
    gsap.utils.toArray<HTMLElement>('.section-head, .feature-local, .feature-small, .install-panel, .faq > div, .closing > .container').forEach((element) => {
      gsap.from(element, {
        y: 20, duration: 0.8, ease: 'power2.out',
        scrollTrigger: { trigger: element, start: 'top 96%', once: true },
      });
    });
  });
}

const observer = new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
  updateAmbient();
});
observer.observe(hero);
document.addEventListener('visibilitychange', updateAmbient);
toggle.addEventListener('click', () => { paused = !paused; configureMotion(); });
reduced.addEventListener('change', configureMotion);
configureMotion();

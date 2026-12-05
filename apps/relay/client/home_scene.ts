import { gsap } from 'gsap';
import { animate, stagger } from 'animejs';
import { createIllustrationDepth } from './home_details';

const hero = document.querySelector<HTMLElement>('.hero')!;
const toggle = document.querySelector<HTMLButtonElement>('#motion-toggle')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(min-width: 901px) and (hover: hover) and (pointer: fine)');
let paused = false;
let heroVisible = true;
let pageActive = true;
let bounds = hero.getBoundingClientRect();
const revealTweens: gsap.core.Tween[] = [];
let intro: gsap.core.Timeline | undefined;

// Only compositor properties change. The galaxy is a separate transparent disc,
// not a rotating photograph: the cat, meadow and mountains never orbit with it.
const galaxy = gsap.to('.galaxy-spin', { rotation: 360, duration: 200, repeat: -1, ease: 'none', paused: true });
const grass = gsap.to('.grass-breath', { skewX: .22, duration: 6, yoyo: true, repeat: -1, ease: 'sine.inOut', paused: true });
// Anime owns the 14 light motes exclusively; GSAP never targets these nodes.
const motes = animate('.fireflies i', {
  y: [0, -18, 0], x: [0, 7, 0], opacity: [.15, .8, .15],
  duration: 7200, delay: stagger(370), loop: true, ease: 'inOutSine', autoplay: false,
});

const layers = [
  { selector: '.scene-depth', depth: 8 },
  { selector: '.galaxy-depth', depth: 24 },
  { selector: '.grass-depth', depth: 18 },
].map(({ selector, depth }) => ({
  depth,
  x: gsap.quickTo(selector, 'x', { duration: 1.2, ease: 'power3.out' }),
  y: gsap.quickTo(selector, 'y', { duration: 1.2, ease: 'power3.out' }),
}));
const lightX = gsap.quickTo('.pointer-light', 'x', { duration: .65, ease: 'power3.out' });
const lightY = gsap.quickTo('.pointer-light', 'y', { duration: .65, ease: 'power3.out' });
const lightOpacity = gsap.quickTo('.pointer-light', 'opacity', { duration: .4 });
const pointerTweens = [...layers.flatMap(layer => [layer.x.tween, layer.y.tween]), lightX.tween, lightY.tween, lightOpacity.tween];
const scrollScene = gsap.quickTo('.scene-scroll', 'y', { duration: .8, ease: 'power2.out' });
const scrollSky = gsap.quickTo('.galaxy-scroll', 'y', { duration: .8, ease: 'power2.out' });
const magneticTweens: gsap.core.Tween[] = [];
const rings = [...document.querySelectorAll<HTMLElement>('.ripple-pool i')];
const ripples: Array<gsap.core.Tween | undefined> = [];
let ringIndex = 0;
const updateIllustrationActivity = createIllustrationDepth(() =>
  enabled() && pageActive && !document.hidden && fine.matches);

function enabled() { return !paused && !reduced.matches; }
function sceneActive() { return enabled() && heroVisible && pageActive && !document.hidden; }
function updateScrollDepth() {
  if (!sceneActive() || !fine.matches) return;
  const progress = Math.max(0, Math.min(1, window.scrollY / bounds.height));
  // Keep the entire scroll + pointer range inside the image's 28px overscan,
  // including a fast jump back to the top before the easing has caught up.
  scrollScene(progress * 18);
  scrollSky(progress * 32);
}

function updateActivity() {
  const active = sceneActive();
  const page = enabled() && pageActive && !document.hidden;
  galaxy.paused(!active);
  grass.paused(!active);
  if (active) motes.resume(); else motes.pause();
  pointerTweens.forEach(tween => tween.paused(!active || !fine.matches));
  scrollScene.tween.paused(!active || !fine.matches);
  scrollSky.tween.paused(!active || !fine.matches);
  ripples.forEach(tween => tween?.paused(!active));
  magneticTweens.forEach(tween => tween.paused(!page || !fine.matches));
  intro?.paused(!page);
  revealTweens.forEach(tween => tween.paused(!page));
  updateIllustrationActivity();
  updateScrollDepth();
}

// Native observers replace a perpetual scroll-plugin RAF. Once finite reveals
// settle offscreen, GSAP's ticker and Anime's engine can both go fully idle.
const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    revealObserver.unobserve(entry.target);
    if (!enabled()) return;
    if (entry.target.matches('.feature-art, .journey-art')) {
      // Arrival belongs to an outer SVG group; CSS hover owns the inner group.
      // Build each illustration once when its artwork (not just its card) enters.
      const pieces = entry.target.querySelectorAll<SVGGElement>('.art-arrival');
      revealTweens.push(gsap.fromTo(pieces, {
        x: (_index: number, piece: SVGGElement) => Number(piece.dataset.arriveX || 0),
        y: (_index: number, piece: SVGGElement) => Number(piece.dataset.arriveY || 18),
        opacity: 0,
      }, {
        x: 0, y: 0, opacity: 1, duration: .85, stagger: .075,
        ease: 'power2.out', clearProps: 'transform,opacity',
        paused: !pageActive || document.hidden,
      }));
      if (entry.target.matches('.journey-art')) {
        revealTweens.push(gsap.fromTo(entry.target.querySelector('.trail-draw'), {
          strokeDashoffset: 1,
        }, {
          // pathLength normalizes the whole connector to 1; pixel rounding
          // would snap its dash offset instead of drawing the fractional range.
          strokeDashoffset: 0, autoRound: false, duration: 1.3, ease: 'power2.out',
          clearProps: 'strokeDashoffset', paused: !pageActive || document.hidden,
        }));
      }
      return;
    }
    revealTweens.push(gsap.fromTo(entry.target, { y: 24 }, {
      y: 0, duration: .9, ease: 'power2.out', clearProps: 'transform',
      paused: !pageActive || document.hidden,
    }));
  });
}, { rootMargin: '0px 0px -4% 0px' });
document.querySelectorAll('.agent-strip > .container, .section-head, .feature-grid article, .feature-art, .journey-art, .install-heading, .install-panel, .faq > div, .closing > .container, .footer-top, .footer-wordmark')
  .forEach(element => revealObserver.observe(element));

function configureMotion() {
  const off = !enabled();
  document.documentElement.toggleAttribute('data-motion-off', off);
  toggle.hidden = false;
  toggle.disabled = reduced.matches;
  toggle.setAttribute('aria-pressed', String(off));
  const label = reduced.matches ? 'Đã giảm chuyển động' : paused ? 'Bật chuyển động' : 'Tắt chuyển động';
  toggle.querySelector('.sr-only')!.textContent = label;
  toggle.querySelector('.motion-symbol')!.textContent = off ? '▷' : 'Ⅱ';
  toggle.title = label;
  // A late opt-out must never leave an entrance-obscured letter or control.
  if (off) { intro?.progress(1); revealTweens.forEach(tween => tween.progress(1)); }
  updateActivity();
}

hero.addEventListener('pointerenter', () => { bounds = hero.getBoundingClientRect(); }, { passive: true });
hero.addEventListener('pointermove', event => {
  if (!sceneActive() || !fine.matches || event.pointerType === 'touch') return;
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  const nx = (x / bounds.width - .5) * 2;
  const ny = (y / bounds.height - .5) * 2;
  // Reuse quickTo tweens and cached bounds, not new tweens/layout reads per event.
  layers.forEach(layer => { layer.x(-nx * layer.depth); layer.y(-ny * layer.depth * .45); });
  lightX(x); lightY(y); lightOpacity(1);
}, { passive: true });
hero.addEventListener('pointerleave', () => {
  if (!sceneActive()) return;
  layers.forEach(layer => { layer.x(0); layer.y(0); });
  lightOpacity(0);
}, { passive: true });
hero.addEventListener('pointerdown', event => {
  if (!sceneActive() || (event.target as Element).closest('a, button')) return;
  bounds = hero.getBoundingClientRect();
  const index = ringIndex++ % rings.length;
  ripples[index]?.kill();
  ripples[index] = gsap.fromTo(rings[index], {
    x: event.clientX - bounds.left, y: event.clientY - bounds.top, scale: .12, opacity: .7,
  }, { scale: 2.8, opacity: 0, duration: 1.8, ease: 'power2.out' });
}, { passive: true });

document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach(button => {
  let rect: DOMRect;
  const x = gsap.quickTo(button, 'x', { duration: .45, ease: 'power3.out' });
  const y = gsap.quickTo(button, 'y', { duration: .45, ease: 'power3.out' });
  magneticTweens.push(x.tween, y.tween);
  button.addEventListener('pointerenter', () => { rect = button.getBoundingClientRect(); }, { passive: true });
  button.addEventListener('pointermove', event => {
    if (!enabled() || !fine.matches || !rect) return;
    x((event.clientX - rect.left - rect.width / 2) * .12);
    y((event.clientY - rect.top - rect.height / 2) * .16);
  }, { passive: true });
  button.addEventListener('pointerleave', () => { if (enabled()) { x(0); y(0); } }, { passive: true });
});

if (!reduced.matches && !document.hidden) {
  intro = gsap.timeline({ defaults: { ease: 'power3.out' } })
    .from('.scene-image', { scale: 1.045, duration: 2.3, clearProps: 'scale' }, 0)
    .from('.galaxy-orbit', { opacity: 0, duration: 1.8, clearProps: 'opacity' }, .15)
    .from('.nav', { y: -12, opacity: 0, duration: .85, clearProps: 'all' }, .1)
    .from('.title-letter', { yPercent: 105, rotation: 4, duration: 1.2, stagger: .045, clearProps: 'all' }, .35)
    .from('.hero-subtitle, .hero-cta, .hero-foot', { y: 16, opacity: 0, duration: 1, stagger: .09, clearProps: 'all' }, .6);
}
new ResizeObserver(() => { bounds = hero.getBoundingClientRect(); updateScrollDepth(); }).observe(hero);
window.addEventListener('scroll', updateScrollDepth, { passive: true });
new IntersectionObserver(([entry]) => { heroVisible = entry.isIntersecting; updateActivity(); }).observe(hero);
document.addEventListener('visibilitychange', updateActivity);
window.addEventListener('pagehide', () => { pageActive = false; updateActivity(); });
window.addEventListener('pageshow', () => { pageActive = true; updateActivity(); });
function listenMedia(query: MediaQueryList, listener: () => void) {
  if (query.addEventListener) query.addEventListener('change', listener);
  else query.addListener(listener);
}
listenMedia(fine, () => {
  bounds = hero.getBoundingClientRect();
  if (!fine.matches) {
    // Finish at neutral BEFORE pausing. Merely retargeting to zero and then
    // pausing would strand desktop offsets (and the hover light) on touch UI.
    const resets = [...layers.flatMap(layer => [layer.x, layer.y]), lightX, lightY, lightOpacity, scrollScene, scrollSky];
    resets.forEach(to => { to(0); to.tween.progress(1).pause(); });
  }
  updateActivity();
});
listenMedia(reduced, configureMotion);
toggle.addEventListener('click', () => { paused = !paused; configureMotion(); });
configureMotion();

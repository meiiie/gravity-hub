import { gsap } from 'gsap';

/** Pointer-only depth for the lower illustrations. No render loop or hero targets. */
export function createIllustrationDepth(allowed: () => boolean) {
  const scenes = [...document.querySelectorAll<HTMLElement>('.feature-art')].map(element => {
    const depth = element.querySelector<HTMLElement>('.art-depth')!;
    const halo = element.querySelector<HTMLElement>('.art-halo')!;
    const x = gsap.quickTo(depth, 'x', { duration: .65, ease: 'power3.out' });
    const y = gsap.quickTo(depth, 'y', { duration: .65, ease: 'power3.out' });
    const haloX = gsap.quickTo(halo, 'x', { duration: .4, ease: 'power2.out' });
    const haloY = gsap.quickTo(halo, 'y', { duration: .4, ease: 'power2.out' });
    const alpha = gsap.quickTo(halo, 'opacity', { duration: .35 });
    const tweens = [x.tween, y.tween, haloX.tween, haloY.tween, alpha.tween];
    const state = { visible: true, engaged: false };
    const reset = (immediate = false) => {
      if (!state.engaged && !tweens.some(tween => tween.isActive())) return;
      state.engaged = false;
      x(0); y(0); alpha(0);
      // Also finish a pointer-leave return that was still settling when hidden.
      if (immediate) tweens.forEach(tween => tween.progress(1).pause());
    };
    element.addEventListener('pointermove', event => {
      if (!allowed() || !state.visible || event.pointerType === 'touch') return;
      // Read the stationary frame before writing compositor-only child tweens.
      // This remains correct while a parent entrance or page scroll is settling.
      const rect = element.getBoundingClientRect();
      const px = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
      const py = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
      state.engaged = true;
      x((px / rect.width - .5) * 12);
      y((py / rect.height - .5) * 8);
      haloX(px - 130); haloY(py - 130); alpha(.75);
    }, { passive: true });
    element.addEventListener('pointerleave', () => reset(), { passive: true });
    element.addEventListener('pointercancel', () => reset(true), { passive: true });
    return { element, state, reset };
  });
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const scene = scenes.find(item => item.element === entry.target)!;
      scene.state.visible = entry.isIntersecting;
      if (!entry.isIntersecting) scene.reset(true);
    });
  });
  scenes.forEach(scene => observer.observe(scene.element));
  const resetAll = () => scenes.forEach(scene => scene.reset(true));
  window.addEventListener('blur', resetAll);
  window.addEventListener('resize', resetAll, { passive: true });
  return () => { if (!allowed()) resetAll(); };
}

// The page is complete without motion. Do not initialize either animation
// engine when its lifecycle observers are unavailable. Esbuild keeps this
// guarded import in the single local bundle; it creates no extra request.
if (
  typeof IntersectionObserver === 'function' &&
  typeof ResizeObserver === 'function' &&
  typeof matchMedia === 'function'
) {
  void import('./home_scene');
}

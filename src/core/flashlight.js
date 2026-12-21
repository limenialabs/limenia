// gradient-border-flashlight: one document-level pointer lights the surface and the nearest rim of every
// nearby card, with unclamped local coordinates so both rims across a gutter catch the same light.
const RADIUS = 255;
export function initFlashlight() {
  if (matchMedia('(hover: none), (forced-colors: active)').matches) return;
  const visible = new Set();
  const io = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target))));
  const watch = () => document.querySelectorAll('.fl').forEach((el) => { if (!el.dataset.flw) { el.dataset.flw = '1'; io.observe(el); if (!el.querySelector('.fl-glow')) el.insertAdjacentHTML('afterbegin', '<span class="fl-glow" aria-hidden="true"></span>'); } });
  watch();
  new MutationObserver(watch).observe(document.body, { childList: true, subtree: true });
  let px = -1e4, py = -1e4, queued = false;
  const frame = () => {
    queued = false;
    const els = [...visible];
    const rects = els.map((el) => el.getBoundingClientRect()); // read all, then write
    els.forEach((el, i) => {
      const r = rects[i];
      const x = px - r.left, y = py - r.top;
      const dx = Math.max(0, -x, x - r.width), dy = Math.max(0, -y, y - r.height);
      const lit = Math.hypot(dx, dy) < RADIUS;
      el.classList.toggle('lit', lit);
      if (lit) { el.style.setProperty('--fx', x + 'px'); el.style.setProperty('--fy', y + 'px'); }
    });
  };
  const q = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { px = e.clientX; py = e.clientY; q(); } }, { passive: true });
  addEventListener('scroll', q, { passive: true });
  addEventListener('resize', q);
  const clear = () => { px = py = -1e4; q(); };
  document.addEventListener('pointerleave', clear); addEventListener('blur', clear); document.addEventListener('pointercancel', clear);
}

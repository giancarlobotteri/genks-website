/**
 * The loading screen is only the GENKS symbol (index.html, #boot): it stays until the studio has its
 * picture (at least ~1.3 s from the start of the page, so it never flashes), then the symbol grows and
 * fades while the studio appears underneath.
 */
let asked = false, gone = false;
const subs = new Set<() => void>();

export function bootReady() {
  if (asked) return;
  asked = true;
  const wait = Math.max(0, 1300 - performance.now());
  window.setTimeout(() => {
    gone = true;
    const el = document.getElementById("boot");
    if (el) { el.classList.add("out"); window.setTimeout(() => el.remove(), 900); }
    subs.forEach(f => f());
    subs.clear();
  }, wait);
}

/** Runs `f` when the loading screen starts to give way (at once if it already has). */
export function onBootDone(f: () => void) {
  if (gone) { f(); return () => {}; }
  subs.add(f);
  return () => { subs.delete(f); };
}

/**
 * The tour from the DAW to the Beat Store is made of real shots (Seedance, public/film/scenes):
 * at every stop a shot that never stops moving (a seamless loop: it ends on the frame it starts on),
 * and between two stops a camera move that starts on the frame of one and ends on the frame of the
 * next (played backwards when the visitor scrolls back). Every cut is therefore invisible: a move hands
 * over to the loop of its stop on the very same frame.
 *
 * Where the generated footage loses detail at rest (the faders under the hands, the meters, the whole
 * console), the stop is a sharp still at full resolution instead, with a slow camera drift (CSS): the
 * picture never stops moving and stays crisp; the moves between stops stay real footage.
 *
 * Stops without their own shots (the DAW, the Beat Store vault) are the living photograph underneath:
 * the moves into them end on that photograph, and the shots fade away.
 */
const BASE = `${import.meta.env.BASE_URL}film/scenes/`;
const url = (n: string) => `${BASE}${n}.mp4`;

/** what shows while resting on a stop: a seamless loop (.mp4) or a sharp still with a camera drift (.webp) */
// the DAW rests on the very frame of the film it shows (and the move to the console starts on it): from
// there to the Beat Store the picture is always one of these shots, never the photograph scrubbing underneath
const still = (n: string) => `${BASE}${n}.webp`;
// the console stops are the film itself (one console from start to end); the last stop is the turntable beside it
export const LOOPS: Record<number, string> = { 6: still("still-turntable") };

type Media = HTMLVideoElement | HTMLImageElement;
const isVideo = (el: Media): el is HTMLVideoElement => el instanceof HTMLVideoElement;
const ready = (el: Media, n = 2) => (isVideo(el) ? el.readyState >= n : el.complete && el.naturalWidth > 0);
/** the move from stop k to k+1 (and the same move backwards) */
// no camera moves between stops any more: the console is the film's own take, the turntable is reached by a dissolve
export const MOVES: Record<number, { fwd: string; rev: string }> = {};
/** clicking the turntable: the record lifts off, faces the camera, the zoom through its label opens the vault */
const ENTER = url("to-store");
const FIRST = 6, LAST = 6;
/** the moves play a little faster than the shot was filmed, slow enough to be seen as one camera move */
const MOVE_RATE = 1.4;
/** a move that has not downloaded after this long is skipped (the picture cuts to the next stop) */
const WAIT_MAX = 6;

/** shift: how far the picture should slide sideways (px), away from a card covering part of the screen */
type Inputs = { pos: number; target: number; active: boolean; portrait: boolean; px: number; py: number; dt: number; shift?: number };

export class SceneTour {
  private vids = new Map<string, Media>();
  private shown: Media | null = null;
  /** the stop whose picture is on screen (fractional stops are never shown) */
  private at = -1;
  private moving: { el: HTMLVideoElement; to: number } | null = null;
  /** the next move is still downloading: the picture holds on the current stop (and the cards wait) */
  private pending: { to: number; t: number } | null = null;
  private urls: string[] = [];
  private z = 1;
  private cam = { x: 0, y: 0 };

  // the still of the last stop is decoded in advance: it dissolves in, never pops
  constructor(private root: HTMLElement) { window.setTimeout(() => Object.values(LOOPS).forEach(l => this.media(l)), 1500); }

  /** a camera move is playing (or about to): the buttons and the card of the stop wait for it to land */
  get busy() { return this.moving != null || this.pending != null || this.entering; }
  private entering = false;

  /** the visitor clicked the turntable: play the way into the Beat Store, then hand over to the store */
  enter(done: () => void) {
    if (this.entering) return;
    const el = this.vid(ENTER);
    this.entering = true;
    let waited = 0;
    const go = () => {
      if (el.readyState < 3 && waited < 4000) { waited += 100; window.setTimeout(go, 100); return; }
      if (el.readyState < 2) { this.entering = false; done(); return; }
      el.playbackRate = 1.15;
      this.show(el, 0);
      const end = () => { el.removeEventListener("ended", end); done(); window.setTimeout(() => { this.entering = false; }, 1200); };
      el.addEventListener("ended", end);
    };
    go();
  }

  /** a still for the stops that rest on one */
  private media(src: string): Media {
    if (!src.endsWith(".webp")) return this.vid(src, true);
    let m = this.vids.get(src);
    if (!m) {
      const img = document.createElement("img");
      img.decoding = "async"; img.alt = ""; img.src = src; img.dataset.still = "1";
      this.root.appendChild(img);
      this.vids.set(src, img);
      m = img;
    }
    return m;
  }

  private vid(src: string, loop = false): HTMLVideoElement {
    let v = this.vids.get(src) as HTMLVideoElement | undefined;
    if (!v) {
      v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.loop = loop;
      v.setAttribute("aria-hidden", "true"); v.tabIndex = -1;
      // the whole file is downloaded before it can play: a move never starts half-buffered and stalls
      const el = v;
      if (loop) el.src = src;
      else fetch(src).then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(b => {
        const u = URL.createObjectURL(b); this.urls.push(u); el.src = u; el.load();
      }).catch(() => { el.src = src; });
      this.root.appendChild(v);
      this.vids.set(src, v);
    }
    return v;
  }

  /** download only what the next move needs: the loop here, the moves to both neighbours, their loops */
  private preload(stop: number) {
    const loop = this.loopOf(stop);
    if (loop) this.media(loop);
    if (MOVES[stop]) this.vid(MOVES[stop].fwd);
    if (stop === LAST) this.vid(ENTER);
    if (MOVES[stop - 1]) this.vid(MOVES[stop - 1].rev);
    for (const k of [stop + 1, stop - 1]) { const l = this.loopOf(k); if (l && k >= FIRST && k <= LAST) this.media(l); }
  }

  private show(el: Media | null, from = 0) {
    if (el === this.shown) return;
    const old = this.shown;
    this.shown = el;
    if (el) {
      if (isVideo(el)) { try { el.currentTime = from; } catch { /* not seekable yet */ } }
      el.style.zIndex = String(++this.z);
      el.dataset.on = "1";
      if (isVideo(el)) el.play().catch(() => {});
    }
    if (old) {
      // the new shot starts on the old one's frame: let it cover, then let go of the old one
      window.setTimeout(() => { if (old !== this.shown) { delete old.dataset.on; if (isVideo(old)) old.pause(); } }, el ? 260 : 0);
      if (!el) delete old.dataset.on;
    }
    this.root.toggleAttribute("data-on", Boolean(el));
  }

  /** what sits on a stop: its loop, or nothing (the photograph) */
  private rest(stop: number) {
    this.at = stop;
    this.moving = null;
    const src = this.loopOf(stop);
    const el = src ? this.media(src) : null;
    this.show(el && ready(el) ? el : null);
  }

  private loopOf(stop: number) { return LOOPS[stop]; }

  tick({ pos, target, active, px, py, dt, shift = 0 }: Inputs) {
    // the camera moves with the pointer too, slowly, like a hand-held camera
    const k = 1 - Math.exp(-dt * 1.4);
    this.cam.x += (px - this.cam.x) * k; this.cam.y += (py - this.cam.y) * k;
    // sliding the picture needs a margin: it grows just enough to never show an edge
    const w = this.root.clientWidth || 1, sc = 1.06 + (2 * Math.abs(shift)) / w;
    this.root.style.transform = `translate3d(${(shift - this.cam.x * 18).toFixed(2)}px, ${(-this.cam.y * 12).toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;

    // the way into the store plays to its end, whatever the stepper does meanwhile
    if (this.entering) return;
    const goal = Math.round(target);
    if (!active || pos < FIRST - 0.6 || pos > LAST + 0.6) {
      if (this.shown) this.show(null);
      this.moving = null; this.pending = null; this.at = -1;
      return;
    }
    this.preload(goal);
    // arriving from far away (menu, rail, a jump): straight to the loop of the stop
    if (this.at < 0 || (!this.moving && Math.abs(goal - this.at) > 1)) {
      if (Math.abs(pos - goal) < 0.5) this.rest(goal); else if (this.shown) this.show(null);
      return;
    }

    if (this.moving) {
      const m = this.moving;
      // the visitor turned back mid-move: hand over to the same move backwards, from the mirrored moment
      const fwd = m.to > this.at;
      if (fwd ? goal <= this.at : goal >= this.at) {
        const seg = Math.min(this.at, m.to);
        const back = this.vid(fwd ? MOVES[seg].rev : MOVES[seg].fwd);
        if (back.readyState >= 2 && m.el.duration) {
          const t = Math.max(0, m.el.duration - m.el.currentTime);
          const origin = this.at;
          this.at = m.to;
          this.moving = { el: back, to: origin };
          back.playbackRate = MOVE_RATE;
          this.show(back, t);
          return;
        }
      }
      if (m.el.ended || (m.el.duration && m.el.currentTime >= m.el.duration - 0.05)) this.rest(m.to);
      return;
    }

    if (goal === this.at) {
      this.pending = null;
      // resting: make sure the loop is up once it has loaded
      const src = this.loopOf(this.at);
      if (src && !this.shown) { const el = this.media(src); if (ready(el)) this.show(el); }
      return;
    }
    // one step towards the goal (several steps are chained, one move after the other)
    const dir = Math.sign(goal - this.at), seg = dir > 0 ? this.at : this.at - 1, to = this.at + dir;
    const mv = MOVES[seg];
    const el = mv ? this.vid(dir > 0 ? mv.fwd : mv.rev) : null;
    if (!el) { this.pending = null; this.rest(to); return; }
    if (el.readyState < 3) {
      // hold the picture until the move can play from its first frame to its last
      if (!this.pending || this.pending.to !== to) this.pending = { to, t: 0 };
      this.pending.t += dt;
      if (this.pending.t > WAIT_MAX) { this.pending = null; this.rest(to); }
      return;
    }
    this.pending = null;
    el.playbackRate = MOVE_RATE;
    this.moving = { el, to };
    this.show(el, 0);
  }

  dispose() {
    this.vids.forEach(v => { if (isVideo(v)) { v.pause(); v.removeAttribute("src"); v.load(); } v.remove(); });
    this.vids.clear();
    this.urls.forEach(u => URL.revokeObjectURL(u)); this.urls = [];
  }
}

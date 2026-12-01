/**
 * From the DAW to the turntable the picture is made of shots cut from the film's own take (one console from
 * start to end, the -14 LUFS meter in its screen): at every stop the exact frame of the take, between two
 * stops the take itself played as a video (backwards when the visitor scrolls back). A move starts on the
 * frame of its stop and ends on the frame of the next: every handover is the same picture.
 * The shots are framed exactly like the photograph underneath (same scale, offset and crop), so the
 * dissolve between the two never shows.
 * The last stop is the turntable beside the console; a click on it plays the record lifting off into the vault.
 */
const BASE = `${import.meta.env.BASE_URL}film/scenes/`;
const url = (n: string) => `${BASE}${n}.mp4`;

/** what shows while resting on a stop: a seamless loop (.mp4) or a sharp still with a camera drift (.webp) */
// the DAW rests on the very frame of the film it shows (and the move to the console starts on it): from
// there to the Beat Store the picture is always one of these shots, never the photograph scrubbing underneath
const still = (n: string) => `${BASE}${n}.webp`;
/** what shows while resting on a stop */
export const LOOPS: Record<number, string> = { 2: still("still-daw"), 3: still("still-mix"), 4: still("still-master"), 5: still("still-mixmaster"), 6: still("still-turntable") };

type Media = HTMLVideoElement | HTMLImageElement;
const isVideo = (el: Media): el is HTMLVideoElement => el instanceof HTMLVideoElement;
const ready = (el: Media, n = 2) => (isVideo(el) ? el.readyState >= n : el.complete && el.naturalWidth > 0);
/** the move from stop k to k+1 (and the same move backwards) */
/** the move from stop k to k+1 (and the same move backwards) */
export const MOVES: Record<number, { fwd: string; rev: string }> = {
  2: { fwd: url("daw-mix"), rev: url("daw-mix-rev") },
  3: { fwd: url("mix-master"), rev: url("mix-master-rev") },
  4: { fwd: url("master-mixmaster"), rev: url("master-mixmaster-rev") },
  5: { fwd: url("mixmaster-turntable"), rev: url("mixmaster-turntable-rev") },
};
/** clicking the turntable: the record lifts off, faces the camera, the zoom through its label opens the vault */
const ENTER = url("to-store");
const FIRST = 2, LAST = 6;
/** the moves play a little faster than the shot was filmed, slow enough to be seen as one camera move */
const MOVE_RATE = 1.4;
/** a move that has not downloaded after this long is skipped (the picture cuts to the next stop) */
const WAIT_MAX = 6;

/** shift: how far the picture should slide sideways (px), away from a card covering part of the screen */
/** frame: how the photograph underneath is laid out (scale, offset in px, horizontal crop 0..1): the shots follow it */
type Inputs = { pos: number; target: number; active: boolean; dt: number; frame: { k: number; tx: number; ty: number; ox: number } };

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
  private op = "";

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
    let finished = false;
    const finish = () => { if (finished) return; finished = true; done(); window.setTimeout(() => { this.entering = false; }, 1200); };
    const start = () => {
      el.playbackRate = 1.15;
      this.show(el, 0);
      el.addEventListener("ended", finish, { once: true });
      // a stalled video never keeps the visitor out of the store
      window.setTimeout(finish, 9000);
    };
    if (el.readyState >= 3) { start(); return; }
    // not ready yet: start it now and show it as soon as it really plays
    el.currentTime = 0;
    el.addEventListener("playing", () => { if (!finished && el !== this.shown) start(); }, { once: true });
    el.play().catch(() => finish());
    window.setTimeout(() => { if (el !== this.shown) finish(); }, 5000);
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
        // some phones (Safari) decode nothing until a video has played: a muted instant of play warms it up
        el.play().then(() => { if (el !== this.shown) { el.pause(); el.currentTime = 0; } }).catch(() => {});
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

  tick({ pos, target, active, dt, frame }: Inputs) {
    this.root.style.transform = `translate3d(${frame.tx.toFixed(2)}px, ${frame.ty.toFixed(2)}px, 0) scale(${frame.k.toFixed(4)})`;
    const op = `${(frame.ox * 100).toFixed(2)}% 50%`;
    if (op !== this.op) { this.op = op; this.root.style.setProperty("--op", op); }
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

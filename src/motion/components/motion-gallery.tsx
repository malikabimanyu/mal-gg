"use client";

import Image from "next/image";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { Clip } from "@/motion/lib/clips";
import { useMediaQuery, useReducedMotion } from "@/motion/lib/hooks";

/**
 * The /motion wall. The reference's gallery column (firmanjp-portfolio.vercel.app), centred
 * and without its bio column: two columns of cards from 768px (and on landscape phones), one
 * below.
 *
 * Moving (default): each column is an endless vertical loop (the cards rendered twice, the
 * track translated modulo one set's height), the first column drifting up and the second
 * down. A column eases to a stop under the mouse, under a resting finger, or while one of its
 * cards has keyboard focus (Tab walks the cards and brings each into view), so a clip can be
 * watched whole. The wheel, arrow keys / PageUp / PageDown / Space and a finger drag (with
 * fling) push the wall, mirrored in the downward column. The Pause pill stops the drift and
 * the videos (WCAG 2.2.2); it lives above the keyed wall, so turning a phone keeps it. Cards
 * load their poster and video, and play, only on or near the screen; the video is dropped
 * again once it scrolls well away, so memory stays flat however long the wall runs.
 *
 * Still: the server renders this (and keeps it without JavaScript), and it stays for
 * prefers-reduced-motion: the same layout, normal page scroll, posters only; a card plays when
 * clicked (Enter / Space).
 */

/** Drift speed of every column, CSS px per second. */
const SPEED = 26;
/** Time constant (s) of a column easing to a stop (hover, focus, pause, finger down) and back. */
const EASE_S = 0.35;
/** Time constant (s) of a push (wheel, keys, flick) dying out; distance = velocity × this. */
const COAST_S = 0.45;
/** Cap on push speed, px/s, so a hard flick doesn't smear the whole wall. */
const MAX_FLING = 5000;
/** Cards load their poster and video, and start playing, this far outside the screen. */
const LOAD_MARGIN = "35% 0px";
/** Two columns from 768px, and on landscape phones from 576px (a full-width 4:3 card would
 *  be taller than the screen). Must match the `mo-two` variant in globals.css. */
const TWO_COLUMNS = "(min-width: 48rem), (orientation: landscape) and (min-width: 36rem)";
/** Rows per column whose posters load with the page (a phone screen shows ~3, a laptop ~2.5);
 *  the rest load as they approach. */
const EAGER_ROWS = 3;
/** A keyboard-focused card is kept clear of the top fade and of the Pause pill. */
const CLEAR_TOP = 72;
const CLEAR_BOTTOM = 84;

/**
 * The reference's gallery panel: 1076px wide, 24px padding, 18px gaps → 505px cards. With two
 * columns on a short screen (a landscape phone) the frame narrows so a 4:3 card still fits
 * between the 56px fades: card width ≤ (100svh − 112px) × 4/3, two of them + gap + padding.
 */
const FRAME =
  "mx-auto w-full max-w-[1076px] px-4 mo-two:max-w-[min(1076px,calc((100svh_-_112px)*8/3_+_66px))] mo-two:px-6";

const label = (index: number) => `Motion study ${index + 1}`;

export function MotionGallery({ clips }: { clips: Clip[] }) {
  const reduced = useReducedMotion();
  const two = useMediaQuery(TWO_COLUMNS, true);
  // Above the keyed wall: crossing the breakpoint remounts the wall, never the user's Pause.
  const [paused, setPaused] = useState(false);

  if (reduced) {
    return (
      <>
        <StillGallery clips={clips} />
        <Edge side="bottom" />
      </>
    );
  }
  return (
    <>
      {/* First in the DOM: the first Tab lands on it, the next ones walk the cards. */}
      <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} />
      <MovingGallery key={two ? 2 : 1} clips={clips} columns={two ? 2 : 1} paused={paused} />
      <Edge side="top" />
      <Edge side="bottom" />
    </>
  );
}

/* ---------------------------------------------------------------- moving ---- */

type Motion = {
  /** Distance each column has travelled, px (unbounded; wrapped when drawn). */
  offset: number[];
  /** Current drift speed per column, eased toward SPEED or 0. */
  speed: number[];
  /** Height of one set of cards including the gap after it: the loop length. */
  period: number[];
  hover: boolean[];
  /** A card in the column has keyboard focus. */
  focus: boolean[];
  /** Shared push velocity from wheel / keys / flick, px/s, in the first column's direction. */
  push: number;
  dragging: boolean;
  paused: boolean;
};

function addPush(m: Motion, distance: number) {
  m.push = Math.max(-MAX_FLING, Math.min(MAX_FLING, m.push + distance / COAST_S));
}

/** Focus from the keyboard (not a click or tap); browsers without :focus-visible count all. */
function isKeyboardFocus(el: Element) {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

function MovingGallery({ clips, columns, paused }: { clips: Clip[]; columns: 1 | 2; paused: boolean }) {
  const lanes = useMemo(
    () =>
      Array.from({ length: columns }, (_, lane) =>
        clips.map((clip, index) => ({ clip, index })).filter(({ index }) => index % columns === lane),
      ),
    [clips, columns],
  );
  /** Odd columns run downward, so neighbours slide past each other. */
  const dirs = useMemo(() => lanes.map((_, lane) => (lane % 2 === 0 ? 1 : -1)), [lanes]);

  const viewport = useRef<HTMLDivElement>(null);
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const motion = useRef<Motion>({
    offset: dirs.map(() => 0),
    speed: dirs.map(() => 0),
    period: dirs.map(() => 0),
    hover: dirs.map(() => false),
    focus: dirs.map(() => false),
    push: 0,
    dragging: false,
    paused,
  });
  const drag = useRef<{ id: number; y: number; t: number; v: number } | null>(null);
  const lastPointer = useRef("mouse");
  const videos = useRef<{ play: () => void; pause: () => void } | null>(null);

  // The loop: ease each column's speed, advance, wrap, draw (snapped to device pixels so a
  // stopped column is pixel-sharp).
  useEffect(() => {
    const m = motion.current;
    const measure = () => {
      tracks.current.forEach((track, lane) => {
        const first = track?.firstElementChild;
        const copy = first?.nextElementSibling;
        if (first && copy) m.period[lane] = copy.getBoundingClientRect().top - first.getBoundingClientRect().top;
      });
    };
    const resize = new ResizeObserver(measure);
    tracks.current.forEach((track) => track && resize.observe(track));
    measure();

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      m.push *= Math.exp(-dt / COAST_S);
      if (Math.abs(m.push) < 1) m.push = 0;
      const ease = 1 - Math.exp(-dt / EASE_S);
      const dpr = window.devicePixelRatio || 1;
      for (let lane = 0; lane < dirs.length; lane++) {
        const target = m.paused || m.dragging || m.hover[lane] || m.focus[lane] ? 0 : SPEED;
        m.speed[lane] += (target - m.speed[lane]) * ease;
        if (!m.dragging) m.offset[lane] += dirs[lane] * (m.speed[lane] + m.push) * dt;
        const period = m.period[lane];
        const pos = period > 0 ? ((m.offset[lane] % period) + period) % period : 0;
        const track = tracks.current[lane];
        if (track) track.style.transform = `translate3d(0, ${-Math.round(pos * dpr) / dpr}px, 0)`;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
    };
  }, [dirs]);

  // Posters and videos: load and play near the screen, drop the video once it's well away.
  useEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const m = motion.current;
    const near = new Set<HTMLVideoElement>();
    const play = (video: HTMLVideoElement) => {
      if (m.paused || document.hidden) return;
      video.muted = true;
      video.play().catch(() => {
        // Autoplay refused (e.g. iOS Low Power Mode): the poster stays.
      });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target as HTMLElement;
          const poster = card.querySelector("img");
          const video = card.querySelector("video");
          if (!video) continue;
          if (entry.isIntersecting) {
            if (poster && !poster.getAttribute("src") && poster.dataset.src) poster.src = poster.dataset.src;
            if (!video.getAttribute("src") && video.dataset.src) video.src = video.dataset.src;
            near.add(video);
            play(video);
          } else if (near.delete(video)) {
            video.pause();
            video.removeAttribute("src");
            video.load(); // frees the buffer; "emptied" hides the video over its poster again
          }
        }
      },
      { root, rootMargin: LOAD_MARGIN },
    );
    root.querySelectorAll<HTMLElement>("[data-card]").forEach((card) => observer.observe(card));
    const onVisibility = () => near.forEach((video) => (document.hidden ? video.pause() : play(video)));
    document.addEventListener("visibilitychange", onVisibility);
    videos.current = {
      play: () => near.forEach(play),
      pause: () => near.forEach((video) => video.pause()),
    };
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      videos.current = null;
    };
  }, []);

  useEffect(() => {
    motion.current.paused = paused;
    if (paused) videos.current?.pause();
    else videos.current?.play();
  }, [paused]);

  // Keyboard push, like scrolling a page: arrows, PageUp/PageDown, Space / Shift+Space. Text
  // fields keep every key; buttons and links keep only the Space/Enter they act on.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as Element | null;
      if (target?.closest?.("input, textarea, select, [contenteditable]")) return;
      if ((event.key === " " || event.key === "Enter") && target?.closest?.("button, a")) return;
      const page = window.innerHeight * 0.8;
      let distance = 0;
      if (event.key === "ArrowDown") distance = 160;
      else if (event.key === "ArrowUp") distance = -160;
      else if (event.key === "PageDown" || (event.key === " " && !event.shiftKey)) distance = page;
      else if (event.key === "PageUp" || (event.key === " " && event.shiftKey)) distance = -page;
      if (!distance) return;
      event.preventDefault();
      addPush(motion.current, distance);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onWheel = (event: ReactWheelEvent) => {
    if (event.ctrlKey) return; // Ctrl+wheel and trackpad pinch zoom the page; leave the wall be.
    const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? window.innerHeight : 1;
    addPush(motion.current, event.deltaY * unit);
  };

  // Finger / pen drag moves the wall 1:1 (mirrored in the downward column), then flings. A
  // finger at rest holds the wall, like hovering.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    lastPointer.current = event.pointerType;
    if (event.pointerType === "mouse" || drag.current) return;
    drag.current = { id: event.pointerId, y: event.clientY, t: event.timeStamp, v: 0 };
    motion.current.dragging = true;
    motion.current.push = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    const dy = event.clientY - d.y;
    const dt = (event.timeStamp - d.t) / 1000;
    const m = motion.current;
    for (let lane = 0; lane < dirs.length; lane++) m.offset[lane] -= dirs[lane] * dy;
    if (dt > 0) d.v = 0.75 * (-dy / dt) + 0.25 * d.v;
    d.y = event.clientY;
    d.t = event.timeStamp;
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    drag.current = null;
    const m = motion.current;
    m.dragging = false;
    // A finger that came to rest before lifting doesn't fling.
    m.push = event.timeStamp - d.t > 80 ? 0 : Math.max(-MAX_FLING, Math.min(MAX_FLING, d.v));
  };

  return (
    <div
      ref={viewport}
      data-motion-gallery
      role="region"
      aria-label="Motion work"
      className="fixed inset-0 touch-pinch-zoom select-none"
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      // Holding a finger on a card stops the wall to watch it; no image menu over it.
      onContextMenu={(event) => {
        if (lastPointer.current !== "mouse") event.preventDefault();
      }}
      // Clipped, not scrolled (overflow: clip in globals.css); older engines that only know
      // `hidden` could still scroll it programmatically (find-in-page, assistive tech).
      onScroll={(event) => {
        if (event.currentTarget.scrollTop) event.currentTarget.scrollTop = 0;
      }}
    >
      <div className={`${FRAME} flex h-full gap-[18px]`}>
        {lanes.map((cards, lane) => (
          <div
            key={lane}
            className="min-w-0 flex-1"
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") motion.current.hover[lane] = true;
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") motion.current.hover[lane] = false;
            }}
            onFocus={(event) => {
              const card = (event.target as Element).closest("[data-card]");
              if (!card || !isKeyboardFocus(card)) return;
              const m = motion.current;
              m.focus[lane] = true;
              m.speed[lane] = 0; // stop where it's put, rather than easing a few px past
              const period = m.period[lane];
              const rect = card.getBoundingClientRect();
              const bottom = window.innerHeight - CLEAR_BOTTOM;
              if (!period || (rect.top >= CLEAR_TOP && rect.bottom <= bottom)) return;
              // Bring the focused card itself (not its look-alike in the loop copy) into view.
              // Its place on the track is its screen top plus the current shift; aim for the
              // smallest shift that shows it whole, within one lap: a first-row card can't sit
              // lower than at shift 0, where it starts, or the wrap would show the copy.
              const pos = ((m.offset[lane] % period) + period) % period;
              const onTrack = rect.top + pos;
              const target = rect.top < CLEAR_TOP ? onTrack - CLEAR_TOP : onTrack + rect.height - bottom;
              m.offset[lane] += Math.max(0, Math.min(period - 1, target)) - pos;
            }}
            onBlur={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              motion.current.focus[lane] = false;
            }}
          >
            <div
              ref={(el) => {
                tracks.current[lane] = el;
              }}
              className="flex flex-col gap-[18px] pt-6 will-change-transform"
            >
              <div className="flex flex-col gap-[18px]">
                {cards.map(({ clip, index }, row) => (
                  <MovingCard key={clip.id} clip={clip} index={index} eager={row <= EAGER_ROWS} focusable />
                ))}
              </div>
              {/* The loop's second copy: seen, never read or focused. A downward column shows
                  this copy's first rows from its very first frame, so they load eagerly too
                  (same URLs, already in cache from the server-rendered still gallery). */}
              <div className="flex flex-col gap-[18px]" aria-hidden>
                {cards.map(({ clip, index }, row) => (
                  <MovingCard key={clip.id} clip={clip} index={index} eager={row <= EAGER_ROWS} focusable={false} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MovingCard({ clip, index, eager, focusable }: { clip: Clip; index: number; eager: boolean; focusable: boolean }) {
  return (
    <figure
      data-card
      tabIndex={focusable ? 0 : undefined}
      className="m-0 rounded-mo-card outline-mo-ink focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <Media clip={clip}>
        {/* eslint-disable-next-line @next/next/no-img-element -- already a 960px WebP; the wall's IntersectionObserver swaps src in just before the card shows */}
        <img
          src={eager ? clip.poster : undefined}
          data-src={clip.poster}
          alt=""
          // Eager posters are cached by the time this renders: decode before painting so the
          // swap from the still gallery doesn't flash the bare card colour.
          decoding={eager ? "sync" : "async"}
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
        <ClipVideo clip={clip} />
      </Media>
      <figcaption className="sr-only">{label(index)}</figcaption>
    </figure>
  );
}

function PauseButton({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="fixed bottom-5 left-1/2 z-20 inline-flex h-9 -translate-x-1/2 items-center gap-2 rounded-full bg-mo-ink/90 pr-4 pl-3 text-[13px] leading-none font-medium tracking-[-0.01em] text-white shadow-mo-pill backdrop-blur-md transition-colors hover:bg-mo-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mo-ink"
    >
      <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
        {paused ? (
          <path d="M4 2.6v8.8c0 .5.5.8.9.5l6.8-4.4c.4-.2.4-.8 0-1L4.9 2.1c-.4-.3-.9 0-.9.5Z" />
        ) : (
          <>
            <rect x="3" y="2.25" width="2.75" height="9.5" rx="0.75" />
            <rect x="8.25" y="2.25" width="2.75" height="9.5" rx="0.75" />
          </>
        )}
      </svg>
      <span>{paused ? "Play" : "Pause"}</span>
    </button>
  );
}

/* ----------------------------------------------------------------- still ---- */

function StillGallery({ clips }: { clips: Clip[] }) {
  return (
    // The same two layouts as the moving wall, so hydration swaps one for the other without a
    // jump. Each is in reading order in the DOM; the one not shown is display:none.
    <div className={`${FRAME} pt-6 pb-24`}>
      <div className="flex flex-col gap-[18px] mo-two:hidden">
        {clips.map((clip, index) => (
          <StillCard key={clip.id} clip={clip} index={index} eager={index <= EAGER_ROWS} />
        ))}
      </div>
      <div className="hidden gap-[18px] mo-two:flex">
        {[0, 1].map((column) => (
          <div key={column} className="flex min-w-0 flex-1 flex-col gap-[18px]">
            {clips.map((clip, index) =>
              index % 2 === column ? (
                <StillCard key={clip.id} clip={clip} index={index} eager={index < (EAGER_ROWS + 1) * 2} />
              ) : null,
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StillCard({ clip, index, eager }: { clip: Clip; index: number; eager: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const play = () => {
    const el = video.current;
    if (!el) return;
    if (!el.getAttribute("src") && el.dataset.src) el.src = el.dataset.src;
    el.muted = true;
    el.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    );
  };
  const stop = () => {
    video.current?.pause();
    setPlaying(false);
  };

  // Plays only on request (click, Enter, Space): this view is for people who asked for less
  // motion, so nothing starts on hover.
  return (
    <figure className="m-0">
      <button
        type="button"
        aria-pressed={playing}
        aria-label={label(index)}
        onClick={() => (playing ? stop() : play())}
        className="block w-full cursor-pointer rounded-mo-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mo-ink"
      >
        <Media clip={clip}>
          <Image
            src={clip.poster}
            alt=""
            fill
            unoptimized
            sizes="(min-width: 768px) 505px, 100vw"
            loading={eager ? "eager" : "lazy"}
            draggable={false}
            className="object-cover"
          />
          <ClipVideo clip={clip} ref={video} />
          {!playing && (
            <span
              aria-hidden
              className="absolute right-3 bottom-3 grid size-8 place-items-center rounded-full bg-mo-ink/70 text-white backdrop-blur-sm"
            >
              <svg width="12" height="12" viewBox="0 0 14 14" fill="currentColor">
                <path d="M4 2.6v8.8c0 .5.5.8.9.5l6.8-4.4c.4-.2.4-.8 0-1L4.9 2.1c-.4-.3-.9 0-.9.5Z" />
              </svg>
            </span>
          )}
        </Media>
      </button>
    </figure>
  );
}

/* ---------------------------------------------------------------- shared ---- */

/** The card: clip's own aspect ratio, filled with its average colour until the poster lands. */
function Media({ clip, children }: { clip: Clip; children: ReactNode }) {
  return (
    <div
      className="relative overflow-hidden rounded-mo-card shadow-mo-card transition-shadow duration-300 hover:shadow-mo-card-hover"
      style={{ aspectRatio: `${clip.width} / ${clip.height}`, backgroundColor: clip.color }}
    >
      {children}
    </div>
  );
}

/**
 * Muted, looping, inline. Its source is set by whoever decides it should play; it stays
 * invisible until it is actually playing, then fades in over its poster (frame 0 of the same
 * encode, so the fade itself is invisible).
 */
function ClipVideo({ clip, ref }: { clip: Clip; ref?: Ref<HTMLVideoElement> }) {
  return (
    <video
      ref={ref}
      data-src={clip.video}
      muted
      loop
      playsInline
      preload="none"
      aria-hidden
      tabIndex={-1}
      onPlaying={(event) => {
        event.currentTarget.dataset.ready = "";
      }}
      onEmptied={(event) => {
        delete event.currentTarget.dataset.ready;
      }}
      className="pointer-events-none absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-300 data-ready:opacity-100"
    />
  );
}

function Edge({ side }: { side: "top" | "bottom" }) {
  return (
    <div aria-hidden className={side === "top" ? "mo-edge mo-edge-top" : "mo-edge mo-edge-bottom"}>
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

/**
 * Multi-select on the calendar with the mouse: ⌘-click (Ctrl elsewhere) adds / removes a card, ⌘-drag
 * draws a rectangle and adds every card it touches. A plain click ends the selection.
 *
 * The listeners are native and capturing, so a ⌘-press never reaches dnd-kit, the resize handles, the
 * peek or the composer (React listens above the calendar).
 */
import { useEffect, type RefObject } from 'react';
import { useStore } from '@/store/store';
import { clearSelection, setSelection } from '@/store/actions';
import { autoScrollCalendar, getDndState, resetAutoScroll } from '@/dnd';
import { platform } from '@/lib/platform';

const DRAG_THRESHOLD = 4;
const CARD = '[data-occ-key]';

const withMod = (e: MouseEvent): boolean => (platform.isMac ? e.metaKey : e.ctrlKey);

function keyAt(target: EventTarget | null): string | null {
  return target instanceof Element ? (target.closest<HTMLElement>(CARD)?.dataset.occKey ?? null) : null;
}

export function useCardSelection(bodyRef: RefObject<HTMLElement | null>, marqueeRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const body = bodyRef.current;
    const marquee = marqueeRef.current;
    if (!body || !marquee) return;
    let cancel: (() => void) | null = null;
    let swallowClickUntil = 0;

    /** A ⌘-press this hook owns: on the grid, not on a button or a field. */
    const ours = (e: MouseEvent): boolean =>
      e.button === 0 &&
      withMod(e) &&
      e.target instanceof Element &&
      e.target.closest('[data-testid="day-cell"], [data-testid="bar"]') !== null &&
      e.target.closest('button, input, textarea, a') === null;

    const begin = (e: PointerEvent) => {
      cancel?.();
      const base = useStore.getState().ui.selection;
      const pressed = keyAt(e.target);
      const pointerId = e.pointerId;
      const start = { x: e.clientX, y: e.clientY };
      let x = start.x;
      let y = start.y;
      let moved = false;
      let raf = 0;
      let last = 0;
      // The start corner sticks to the day it was pressed on, so scrolling (also when weeks are added
      // above) stretches the rectangle instead of dragging it along.
      const anchor = document.elementsFromPoint(x, y).find((el) => el.matches('[data-testid="day-cell"]'));
      const a0 = anchor?.getBoundingClientRect();
      const origin = { ...start };

      const update = () => {
        if (anchor?.isConnected && a0) {
          const r = anchor.getBoundingClientRect();
          origin.x = start.x + r.left - a0.left;
          origin.y = start.y + r.top - a0.top;
        }
        const left = Math.min(origin.x, x);
        const right = Math.max(origin.x, x);
        const top = Math.min(origin.y, y);
        const bottom = Math.max(origin.y, y);
        const b = body.getBoundingClientRect();
        marquee.hidden = false;
        Object.assign(marquee.style, {
          left: `${left - b.left}px`,
          top: `${top - b.top}px`,
          width: `${right - left}px`,
          height: `${bottom - top}px`,
        });
        const next = new Set(base);
        for (const el of body.querySelectorAll<HTMLElement>(CARD)) {
          const key = el.dataset.occKey;
          if (!key || next.has(key) || el.closest('[inert]')) continue;
          const r = el.getBoundingClientRect();
          if (r.left < right && r.right > left && r.top < bottom && r.bottom > top) next.add(key);
        }
        setSelection(next);
      };

      const frame = (now: number) => {
        autoScrollCalendar(x, y, last ? now - last : 16);
        last = now;
        update();
        raf = requestAnimationFrame(frame);
      };

      const end = () => {
        cancelAnimationFrame(raf);
        marquee.hidden = true;
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('blur', onCancel);
        swallowClickUntil = performance.now() + 250;
        cancel = null;
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        x = ev.clientX;
        y = ev.clientY;
        if (moved || Math.hypot(x - start.x, y - start.y) < DRAG_THRESHOLD) return;
        moved = true;
        resetAutoScroll();
        raf = requestAnimationFrame(frame);
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        x = ev.clientX;
        y = ev.clientY;
        if (moved) update();
        end();
        if (moved || pressed === null) return;
        const next = new Set(base);
        if (!next.delete(pressed)) next.add(pressed);
        setSelection(next);
      };
      const onCancel = () => {
        end();
        setSelection(base);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        onCancel();
      };
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', onCancel);
      cancel = end;
    };

    const onPointerDown = (e: PointerEvent) => {
      swallowClickUntil = 0; // a new press: its click is a real one, however soon it comes
      if (!ours(e) || getDndState().active) return;
      e.stopPropagation();
      begin(e);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!ours(e)) return;
      e.stopPropagation();
      e.preventDefault(); // no text selection, no focus change…
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused !== document.body) focused.blur(); // …but an open composer saves
    };
    const onClick = (e: MouseEvent) => {
      if (performance.now() < swallowClickUntil || ours(e)) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (e.target instanceof Element && e.target.closest('[data-testid="day-cell"], [data-testid="bar"]')) clearSelection();
    };
    const onDoubleClick = (e: MouseEvent) => {
      if (ours(e)) e.stopPropagation();
    };

    body.addEventListener('pointerdown', onPointerDown, true);
    body.addEventListener('mousedown', onMouseDown, true);
    body.addEventListener('click', onClick, true);
    body.addEventListener('dblclick', onDoubleClick, true);
    return () => {
      cancel?.();
      body.removeEventListener('pointerdown', onPointerDown, true);
      body.removeEventListener('mousedown', onMouseDown, true);
      body.removeEventListener('click', onClick, true);
      body.removeEventListener('dblclick', onDoubleClick, true);
    };
  }, [bodyRef, marqueeRef]);
}

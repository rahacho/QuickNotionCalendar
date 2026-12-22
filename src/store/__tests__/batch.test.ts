/** Batch edits of a calendar multi-selection: one undo step, repeats changed per occurrence. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  batchDelete,
  batchDone,
  batchMoveTo,
  batchSetTime,
  batchShift,
  batchToInbox,
  createTask,
  selectedOccurrences,
  setSelection,
  undo,
} from '@/store/actions';
import { useStore } from '@/store/store';
import { undoDepth } from '@/store/undo';
import { setup, task, tasks, teardownAll } from './helpers';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-19T15:00:00Z'));
  await setup();
});
afterEach(() => {
  teardownAll();
  vi.useRealTimers();
});

function seed() {
  const a = createTask({ title: 'A', date: '2026-11-20' });
  const trip = createTask({ title: 'Trip', date: '2026-11-23', endDate: '2026-11-25' });
  const gym = createTask({ title: 'Gym', date: '2026-11-19', time: '18:00', recurrence: { freq: 'daily', interval: 1 } });
  return { a, trip, gym, keys: [a, trip, `${gym}@2026-11-21`, `${gym}@2026-11-22`] };
}

describe('batch edits', () => {
  it('shifts everything by the same days, in one undo step', () => {
    const { a, trip, gym, keys } = seed();
    const before = structuredClone(tasks());
    const depth = undoDepth();
    batchShift(keys, 7);
    expect(undoDepth()).toBe(depth + 1);
    expect(task(a).date).toBe('2026-11-27');
    expect([task(trip).date, task(trip).endDate]).toEqual(['2026-11-30', '2026-12-02']);
    expect(task(gym).date).toBe('2026-11-19');
    expect(task(gym).overrides['2026-11-21']?.date).toBe('2026-11-28');
    expect(task(gym).overrides['2026-11-22']?.date).toBe('2026-11-29');
    undo();
    expect(task(a).date).toBe(before[a]?.date);
    expect(task(trip).endDate).toBe('2026-11-25');
    expect(task(gym).overrides).toEqual({});
  });

  it('moves everything onto one day after the cards there, keeping calendar order', () => {
    const { a, trip } = seed();
    const there = createTask({ title: 'There', date: '2026-12-10' });
    batchMoveTo([trip, a, there], '2026-12-10');
    expect(task(trip).endDate).toBe('2026-12-12');
    expect(task(there).order < task(a).order && task(a).order < task(trip).order).toBe(true);
  });

  it('sets and removes times (a repeat only on the selected occurrences)', () => {
    const { a, gym, keys } = seed();
    batchSetTime(keys, '09:00');
    expect(task(a).time).toBe('09:00');
    expect(task(gym).time).toBe('18:00');
    expect(task(gym).overrides['2026-11-21']?.time).toBe('09:00');
    batchSetTime(keys, null);
    expect(task(a).time).toBeNull();
    expect(task(gym).overrides['2026-11-21']?.time).toBeNull();
  });

  it('completes and deletes only the selected occurrences of a repeat', () => {
    const { a, trip, gym, keys } = seed();
    batchDone([a, `${gym}@2026-11-21`]);
    expect(task(a).done).toBe(true);
    expect(task(gym).overrides['2026-11-21']?.done).toBe(true);
    undo();
    setSelection(new Set(keys));
    batchDelete(keys);
    expect(Object.keys(tasks())).toEqual([gym]);
    expect(task(gym).overrides['2026-11-22']?.skipped).toBe(true);
    expect(useStore.getState().ui.selection.size).toBe(0);
    undo();
    expect(Object.keys(tasks()).sort()).toEqual([a, trip, gym].sort());
  });

  it('sends one-time tasks to the Inbox and leaves repeats, saying so', () => {
    const { a, trip, gym, keys } = seed();
    batchToInbox(keys);
    expect(task(a).date).toBeNull();
    expect(task(trip).endDate).toBeNull();
    expect(task(a).order < task(trip).order).toBe(true);
    expect(task(gym).overrides).toEqual({});
    expect(useStore.getState().toasts.at(-1)?.message).toBe('Moved 2 tasks to the Inbox. Repeating tasks stayed');
  });

  it('ignores keys that are gone, completed or unscheduled', () => {
    const { a, keys } = seed();
    const inbox = createTask({ title: 'Inbox' });
    batchDone([a]);
    expect(selectedOccurrences(tasks(), [...keys, inbox, 'nope']).map((o) => o.title)).toEqual(['Gym', 'Gym', 'Trip']);
  });
});

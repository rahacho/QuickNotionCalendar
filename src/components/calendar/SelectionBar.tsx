import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Check, Clock, Inbox, Trash2, X } from 'lucide-react';
import { startOfMonth } from '@shared/dates';
import { useStore } from '@/store/store';
import {
  batchDelete,
  batchDone,
  batchMoveTo,
  batchSetTime,
  batchShift,
  batchToInbox,
  clearSelection,
  selectedOccurrences,
  setSelection,
} from '@/store/actions';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Popover } from '@/components/ui/Popover';
import { MiniCalendar } from '@/components/pickers/MiniCalendar';
import { TimeInput } from '@/components/pickers/TimeInput';
import { DUR, EASE } from '@/lib/motion';
import styles from './Calendar.module.css';

const SHIFTS: Array<[label: string, days: number]> = [
  ['1 day earlier', -1],
  ['1 day later', 1],
  ['1 week earlier', -7],
  ['1 week later', 7],
];

/** Floating toolbar while calendar cards are selected: edit or delete them all in one (undoable) step. */
export function SelectionBar() {
  const selection = useStore((s) => s.ui.selection);
  const tasks = useStore((s) => s.tasks);
  const occs = useMemo(() => (selection.size === 0 ? [] : selectedOccurrences(tasks, selection)), [tasks, selection]);

  // Cards that left the calendar (completed, deleted, sent to the Inbox, here or on another device).
  useEffect(() => {
    if (occs.length !== selection.size) setSelection(new Set(occs.map((o) => o.key)));
  }, [occs, selection]);

  return (
    <div className={styles.selectionHost}>
      <AnimatePresence>
        {occs.length > 0 && (
          <motion.div
            key="bar"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: DUR.fast, ease: EASE }}
          >
            <Bar keys={selection} count={occs.length} firstDate={occs[0]?.date ?? null} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Bar({ keys, count, firstDate }: { keys: ReadonlySet<string>; count: number; firstDate: string | null }) {
  const today = useStore((s) => s.today);
  const weekStart = useStore((s) => s.settings.weekStart);
  const [open, setOpen] = useState<'date' | 'time' | null>(null);
  const [month, setMonth] = useState(today);
  const dateRef = useRef<HTMLButtonElement>(null);
  const timeRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(null);

  return (
    <div className={styles.selectionBar} role="toolbar" aria-label="Selected tasks" data-testid="selection-bar">
      <span className={styles.selectionCount} role="status">
        {count} selected
      </span>
      <span className={styles.selectionSep} />
      <Button
        ref={dateRef}
        icon={CalendarDays}
        active={open === 'date'}
        data-testid="batch-date"
        onClick={() => {
          setMonth(startOfMonth(firstDate ?? today));
          setOpen(open === 'date' ? null : 'date');
        }}
      >
        Move
      </Button>
      <Button ref={timeRef} icon={Clock} active={open === 'time'} data-testid="batch-time" onClick={() => setOpen(open === 'time' ? null : 'time')}>
        Time
      </Button>
      <Button icon={Inbox} data-testid="batch-inbox" onClick={() => batchToInbox(keys)}>
        To Inbox
      </Button>
      <Button icon={Check} data-testid="batch-done" onClick={() => batchDone(keys)}>
        Done
      </Button>
      <Button icon={Trash2} variant="danger" data-testid="batch-delete" onClick={() => batchDelete(keys)}>
        Delete
      </Button>
      <span className={styles.selectionSep} />
      <IconButton label="Clear selection" icon={X} size={28} data-testid="batch-clear" onClick={clearSelection} />

      <Popover open={open === 'date'} onOpenChange={(o) => !o && close()} anchor={dateRef} placement="top-start" offset={8} className={styles.selectionPanel} aria-label="Move selected tasks" data-testid="batch-date-panel">
        <div className={styles.selectionShift}>
          {SHIFTS.map(([label, days]) => (
            <Button key={days} variant="secondary" onClick={() => batchShift(keys, days)}>
              {label}
            </Button>
          ))}
        </div>
        <MiniCalendar
          month={month}
          onMonthChange={setMonth}
          selected={null}
          today={today}
          weekStart={weekStart}
          onSelect={(d) => {
            close();
            batchMoveTo(keys, d);
          }}
        />
      </Popover>
      <Popover open={open === 'time'} onOpenChange={(o) => !o && close()} anchor={timeRef} placement="top-start" offset={8} width={200} className={styles.selectionPanel} aria-label="Time of selected tasks" data-testid="batch-time-panel">
        <div className={styles.selectionTime}>
          <TimeInput
            value={null}
            data-testid="batch-time-input"
            onChange={(t) => {
              close();
              batchSetTime(keys, t);
            }}
          />
          <Button
            onClick={() => {
              close();
              batchSetTime(keys, null);
            }}
          >
            Remove time
          </Button>
        </div>
      </Popover>
    </div>
  );
}

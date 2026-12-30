import { MinusIcon, PlusIcon } from './icons';
import styles from './NumberField.module.css';

type Props = {
  value: number;
  min: number;
  max: number;
  step?: number;
  'aria-label': string;
  onChange: (value: number) => void;
};

export function NumberField({
  value,
  min,
  max,
  step = 1,
  'aria-label': ariaLabel,
  onChange,
}: Props) {
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  const nudge = (delta: number) => onChange(clamp(value + delta));

  return (
    <div className={styles.field}>
      <button
        type="button"
        className={styles.stepper}
        aria-label={`Decrease ${ariaLabel}`}
        disabled={value <= min}
        onClick={() => nudge(-step)}
      >
        <MinusIcon width={14} height={14} />
      </button>
      <input
        type="number"
        className={styles.input}
        value={value}
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isNaN(parsed)) return;
          onChange(clamp(parsed));
        }}
      />
      <button
        type="button"
        className={styles.stepper}
        aria-label={`Increase ${ariaLabel}`}
        disabled={value >= max}
        onClick={() => nudge(step)}
      >
        <PlusIcon width={14} height={14} />
      </button>
    </div>
  );
}

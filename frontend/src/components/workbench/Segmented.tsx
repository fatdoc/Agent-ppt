import { cn } from '@/utils';

interface SegmentedProps<T extends string> {
  label: string;
  options: Array<{ value: T; label: string; hint?: string }>;
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  stretch?: boolean;
}

/** 分段切换按钮组。 */
export function Segmented<T extends string>({ label, options, value, onChange, className, stretch }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-0.5 rounded-lg bg-background-hover p-0.5', className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={cn(
              'no-min-touch-target h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors',
              stretch && 'flex-1',
              active
                ? 'bg-[#121212] text-white dark:bg-banana dark:text-[#121212]'
                : 'text-foreground-secondary hover:text-foreground-primary',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

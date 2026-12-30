import { useGameStore } from '../store/gameStore';

interface SoundButtonProps {
  className: string;
  iconClassName: string;
}

/** Everything that can be heard. */
export function MuteButton({ className, iconClassName }: SoundButtonProps) {
  const muted = useGameStore((s) => s.muted);
  const toggleMuted = useGameStore((s) => s.toggleMuted);

  return (
    <button
      type="button"
      aria-pressed={!muted}
      aria-label="Zvuk"
      title={muted ? 'Zapnout zvuk' : 'Vypnout zvuk'}
      onClick={toggleMuted}
      className={className}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={iconClassName}>
        <path d="M3 9v6h4l6 5V4L7 9Z" fill="currentColor" />
        <path
          d={
            muted
              ? 'M16 9l6 6M22 9l-6 6'
              : 'M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12'
          }
          fill="none"
          stroke="currentColor"
          strokeWidth={2.3}
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

/** Only the tunes; the toys go on rattling. */
export function MusicButton({ className, iconClassName }: SoundButtonProps) {
  const isMusicOff = useGameStore((s) => s.isMusicOff);
  const toggleMusic = useGameStore((s) => s.toggleMusic);

  return (
    <button
      type="button"
      aria-pressed={!isMusicOff}
      aria-label="Hudba"
      title={isMusicOff ? 'Zapnout hudbu' : 'Vypnout hudbu'}
      onClick={toggleMusic}
      className={className}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={iconClassName}>
        <g fill="currentColor">
          <ellipse cx={7} cy={18} rx={3.4} ry={2.7} />
          <ellipse cx={17} cy={16} rx={3.4} ry={2.7} />
          <path d="M8.2 6 20.4 3.4V16H18.2V8L10.4 9.7V18H8.2Z" />
        </g>
        {isMusicOff && (
          <path
            d="M3 3 21 21"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.3}
            strokeLinecap="round"
          />
        )}
      </svg>
    </button>
  );
}

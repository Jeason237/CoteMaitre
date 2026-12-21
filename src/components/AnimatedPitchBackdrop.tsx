import { useEffect, useState } from 'react';

const CINEMA_FRAMES = [
  {
    src: '/src/assets/images/football_player_night_action_1797694601499.jpg',
    animClass: 'animate-cinema-0',
  },
  {
    src: '/src/assets/images/football_match_cinematic_bg_1797694601369.jpg',
    animClass: 'animate-cinema-1',
  },
  {
    src: '/src/assets/images/football_striker_celebration_pro_1797694603455.jpg',
    animClass: 'animate-cinema-2',
  },
  {
    src: '/src/assets/images/hero_stadium_pitch_1797692139087.jpg',
    animClass: 'animate-cinema-3',
  },
];

export function AnimatedPitchBackdrop() {
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});
  // Only load the first backdrop image immediately; mount the remaining slides after initial paint
  const [loadRest, setLoadRest] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setLoadRest(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const visibleFrames = loadRest ? CINEMA_FRAMES : [CINEMA_FRAMES[0]];

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#050810]"
    >
      {/* Lightweight stadium radial base */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_55%_at_50%_0%,rgba(16,185,129,0.16),transparent_70%)]" />

      {visibleFrames.map((frame, idx) =>
        failedIndices[idx] ? null : (
          <img
            key={frame.src}
            src={frame.src}
            alt=""
            decoding="async"
            fetchPriority={idx === 0 ? 'high' : 'low'}
            referrerPolicy="no-referrer"
            onError={() => setFailedIndices((prev) => ({ ...prev, [idx]: true }))}
            className={`absolute inset-0 w-full h-full object-cover object-center opacity-0 select-none ${frame.animClass}`}
          />
        ),
      )}

      {/* Static subtle floodlight aura (avoids extra GPU repaint layer) */}
      <div className="absolute -top-32 inset-x-0 h-[380px] opacity-60 bg-[radial-gradient(ellipse_55%_60%_at_50%_15%,rgba(16,185,129,0.14),rgba(245,158,11,0.06)_45%,transparent_75%)]" />

      {/* Contrast scrim keeping card typography crisp */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#050810]/42 via-[#050810]/52 to-[#050810]/78" />
    </div>
  );
}

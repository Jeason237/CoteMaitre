import { useEffect, useState } from 'react';

interface ClubShieldProps {
  code: string;
  color: string;
  crestUrl?: string;
  teamName?: string;
  size?: 'sm' | 'md';
}

export function ClubShield({
  code,
  color,
  crestUrl,
  teamName,
  size = 'md',
}: ClubShieldProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [crestUrl]);

  const boxSize = size === 'sm' ? 'w-8 h-9' : 'w-11 h-12';
  const crestBox = size === 'sm' ? 'w-8 h-8' : 'w-11 h-11';
  const textSize = size === 'sm' ? 'text-[9px]' : 'text-[11px]';

  if (crestUrl && !imgFailed) {
    return (
      <div className={`relative inline-flex items-center justify-center shrink-0 ${crestBox}`}>
        <img
          src={crestUrl}
          alt={teamName ? `Logo ${teamName}` : code}
          width={size === 'sm' ? 32 : 44}
          height={size === 'sm' ? 32 : 44}
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${boxSize}`}>
      <svg
        viewBox="0 0 44 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path
          d="M22 2L40 8.5V22.5C40 33.8 32.1 42.4 22 46C11.9 42.4 4 33.8 4 22.5V8.5L22 2Z"
          fill="#0B1220"
          stroke="#334155"
          strokeWidth="1.5"
        />
        <path
          d="M22 4.5L37.5 10.1V14.5H6.5V10.1L22 4.5Z"
          fill={color}
          fillOpacity="0.88"
        />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center pt-1.5 font-mono font-semibold tracking-tight text-white ${textSize}`}
      >
        {code.slice(0, 3)}
      </span>
    </div>
  );
}

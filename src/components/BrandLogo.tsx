import { useId } from 'react';

export function BrandLogo({
  size = 26,
  showWordmark = true,
  compact = false,
}: {
  size?: number;
  showWordmark?: boolean;
  compact?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const ringGradId = `m365-ring-${uid}`;
  const badgeGradId = `m365-badge-${uid}`;

  return (
    <span className={`m365-brand-lockup ${compact ? 'compact' : ''}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="m365-svg-mark"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={ringGradId} x1="4" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f6cc7b" />
            <stop offset="52%" stopColor="#c8b4f4" />
            <stop offset="100%" stopColor="#f3a87d" />
          </linearGradient>
          <linearGradient id={badgeGradId} x1="16" y1="22" x2="38" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f5ca74" />
            <stop offset="100%" stopColor="#e29954" />
          </linearGradient>
        </defs>

        <rect x="2" y="2" width="36" height="36" rx="11" fill="#181523" stroke={`url(#${ringGradId})`} strokeWidth="1.5" />
        <ellipse
          cx="19.5"
          cy="19"
          rx="13.5"
          ry="7.8"
          transform="rotate(-24 19.5 19)"
          stroke={`url(#${ringGradId})`}
          strokeWidth="1.6"
        />
        <circle cx="19.5" cy="19" r="6.2" fill="#231d33" stroke="#d9c6f7" strokeWidth="1.25" />
        <path
          d="M19.5 13.8L20.7 17.8L24.7 19L20.7 20.2L19.5 24.2L18.3 20.2L14.3 19L18.3 17.8L19.5 13.8Z"
          fill="#f8e3b4"
        />
        <circle cx="10.2" cy="13.2" r="1.6" fill="#c8b4f4" />

        <rect x="17.5" y="25.5" width="20.5" height="12" rx="6" fill={`url(#${badgeGradId})`} />
        <text
          x="27.75"
          y="34"
          textAnchor="middle"
          fill="#17131e"
          fontSize="7.6"
          fontWeight="800"
          fontFamily="Manrope, sans-serif"
          letterSpacing="-0.3"
        >
          365
        </text>
      </svg>
      {showWordmark && (
        <span className="m365-wordmark">
          Moments<em>365</em>days
        </span>
      )}
    </span>
  );
}

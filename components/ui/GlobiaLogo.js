import { useId } from 'react';

/**
 * Custom colourful Globia Earth + Orbit + Beacon Pin emblem.
 * Unique per-instance gradient/clip IDs avoid SVG <defs> collisions when mounted
 * in multiple chrome surfaces simultaneously.
 */
export default function GlobiaLogo({ size = 30, className = '', title }) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const clipId = `gb-clip-${uid}`;
  const oceanId = `gb-ocean-${uid}`;
  const landAId = `gb-landA-${uid}`;
  const landBId = `gb-landB-${uid}`;
  const sunId = `gb-sun-${uid}`;
  const orbitId = `gb-orbit-${uid}`;
  const pinId = `gb-pin-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <defs>
        <clipPath id={clipId}>
          <circle cx="58" cy="62" r="44" />
        </clipPath>
        <radialGradient id={oceanId} cx="36%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="42%" stopColor="#2563EB" />
          <stop offset="78%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#081433" />
        </radialGradient>
        <linearGradient id={landAId} x1="18" y1="26" x2="72" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id={landBId} x1="50" y1="24" x2="104" y2="94" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2DD4BF" />
          <stop offset="52%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id={sunId} x1="52" y1="36" x2="86" y2="66" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id={orbitId} x1="12" y1="84" x2="106" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.25" />
          <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FBBF24" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={pinId} x1="88" y1="12" x2="104" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="50%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>

      {/* Atmospheric Outer Glow */}
      <circle cx="58" cy="62" r="47.5" fill="none" stroke="#60A5FA" strokeOpacity="0.35" strokeWidth="3" />

      {/* Ocean Sphere */}
      <circle cx="58" cy="62" r="44" fill={`url(#${oceanId})`} />

      {/* Clipped Continents & Coordinate Grid */}
      <g clipPath={`url(#${clipId})`}>
        {/* Subtle Longitude / Latitude Lines */}
        <ellipse cx="58" cy="62" rx="22" ry="44" stroke="#DBEAFE" strokeOpacity="0.22" strokeWidth="1.3" />
        <ellipse cx="58" cy="62" rx="44" ry="18" stroke="#DBEAFE" strokeOpacity="0.2" strokeWidth="1.3" />

        {/* Americas */}
        <path
          d="M21 31 C30 25, 42 28, 46 35 C49 41, 41 47, 36 53 C33 57, 38 62, 44 67 C51 73, 49 86, 42 96 C38 102, 34 100, 34 92 C34 83, 29 76, 25 69 C21 62, 16 42, 21 31 Z"
          fill={`url(#${landAId})`}
        />

        {/* Greenland / Arctic Crest */}
        <path
          d="M48 20 C55 18, 63 20, 65 25 C60 28, 51 27, 48 20 Z"
          fill="#6EE7B7"
          opacity="0.92"
        />

        {/* Europe + Africa + Eurasia */}
        <path
          d="M60 30 C70 25, 86 27, 96 36 C103 44, 102 58, 95 66 C89 72, 83 68, 78 64 C73 61, 74 71, 71 80 C68 89, 61 92, 58 83 C55 74, 57 63, 52 57 C48 51, 51 35, 60 30 Z"
          fill={`url(#${landBId})`}
        />

        {/* Warm Sunlit Desert/Mountain Accent */}
        <path
          d="M58 46 C66 44, 76 47, 79 54 C74 59, 62 59, 57 53 C55 50, 56 47, 58 46 Z"
          fill={`url(#${sunId})`}
          opacity="0.92"
        />

        {/* Oceania Island Accent */}
        <path
          d="M84 79 C91 77, 98 81, 96 88 C93 93, 84 91, 82 85 C81 82, 82 80, 84 79 Z"
          fill="#34D399"
        />

        {/* Specular Horizon Highlight */}
        <circle cx="42" cy="44" r="26" fill="#FFFFFF" opacity="0.12" />
      </g>

      {/* Crisp Rim Border */}
      <circle cx="58" cy="62" r="44" stroke="#E0F2FE" strokeOpacity="0.65" strokeWidth="1.6" />

      {/* Sweeping Orbital Trajectory Ring */}
      <path
        d="M11 79 C26 93, 66 87, 98 56 C107 47, 111 37, 106 31"
        stroke={`url(#${orbitId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Coral-Gold Geography Pin Beacon */}
      <g>
        <path
          d="M95 10 C86 10, 79 17, 79 26 C79 36.5, 95 49, 95 49 C95 49, 111 36.5, 111 26 C111 17, 104 10, 95 10 Z"
          fill={`url(#${pinId})`}
          stroke="#FFFFFF"
          strokeWidth="2.2"
        />
        <circle cx="95" cy="25.5" r="5.6" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

export default function GlobeLoader() {
  return (
    <div className="gb-earth-only" role="status" aria-label="Loading">
      <div className="gb-earth" aria-hidden="true">
        <div className="gb-earth__track">
          <svg
            className="gb-earth__svg"
            viewBox="0 0 480 120"
            preserveAspectRatio="none"
          >
            {/* Tile 1 (0..240) */}
            <g>
              {/* North America */}
              <path d="M18,22 L38,16 L60,18 L72,26 L68,36 L58,40 L52,48 L48,58 L44,58 L41,50 L32,46 L24,38 L16,32 Z" />
              {/* Greenland */}
              <path d="M74,10 L90,8 L96,16 L84,22 L76,18 Z" />
              {/* South America */}
              <path d="M52,61 L64,61 L74,70 L72,84 L64,98 L58,107 L54,104 L56,88 L50,74 Z" />
              {/* Europe */}
              <path d="M108,18 L126,16 L138,22 L134,32 L124,36 L112,35 L106,29 Z" />
              {/* UK */}
              <path d="M103,21 L107,20 L108,26 L104,27 Z" />
              {/* Africa */}
              <path d="M106,40 L128,39 L142,48 L140,64 L132,80 L124,93 L116,90 L114,72 L106,60 L102,48 Z" />
              {/* Madagascar */}
              <path d="M142,76 L146,76 L145,86 L141,85 Z" />
              {/* Asia */}
              <path d="M136,16 L168,14 L204,19 L222,28 L216,42 L202,52 L188,56 L176,62 L166,58 L156,52 L144,44 L134,34 Z" />
              {/* India */}
              <path d="M164,52 L175,54 L172,68 L166,64 Z" />
              {/* Japan */}
              <path d="M214,34 L219,32 L220,44 L215,46 Z" />
              {/* SE Asia / Indonesia */}
              <path d="M184,65 L198,64 L204,70 L188,71 Z" />
              {/* Australia */}
              <path d="M192,80 L214,78 L224,88 L218,98 L198,97 L189,89 Z" />
              {/* New Zealand */}
              <path d="M229,96 L234,94 L233,103 L228,104 Z" />
            </g>
            {/* Tile 2 (240..480) for seamless 360deg rotation */}
            <g transform="translate(240, 0)">
              <path d="M18,22 L38,16 L60,18 L72,26 L68,36 L58,40 L52,48 L48,58 L44,58 L41,50 L32,46 L24,38 L16,32 Z" />
              <path d="M74,10 L90,8 L96,16 L84,22 L76,18 Z" />
              <path d="M52,61 L64,61 L74,70 L72,84 L64,98 L58,107 L54,104 L56,88 L50,74 Z" />
              <path d="M108,18 L126,16 L138,22 L134,32 L124,36 L112,35 L106,29 Z" />
              <path d="M103,21 L107,20 L108,26 L104,27 Z" />
              <path d="M106,40 L128,39 L142,48 L140,64 L132,80 L124,93 L116,90 L114,72 L106,60 L102,48 Z" />
              <path d="M142,76 L146,76 L145,86 L141,85 Z" />
              <path d="M136,16 L168,14 L204,19 L222,28 L216,42 L202,52 L188,56 L176,62 L166,58 L156,52 L144,44 L134,34 Z" />
              <path d="M164,52 L175,54 L172,68 L166,64 Z" />
              <path d="M214,34 L219,32 L220,44 L215,46 Z" />
              <path d="M184,65 L198,64 L204,70 L188,71 Z" />
              <path d="M192,80 L214,78 L224,88 L218,98 L198,97 L189,89 Z" />
              <path d="M229,96 L234,94 L233,103 L228,104 Z" />
            </g>
          </svg>
        </div>
        <div className="gb-earth__shade" />
        <div className="gb-earth__spec" />
      </div>
    </div>
  );
}

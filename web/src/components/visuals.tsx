/**
 * Brand illustrations drawn in SVG/HTML so they stay crisp, theme with tokens and carry real numbers.
 * All are decorative (aria-hidden) unless they show a value the surrounding UI does not.
 */

const AGUAYO = {
  magenta: "#E0337A",
  orange: "#F26B1D",
  gold: "#F2B705",
  green: "#19A974",
  blue: "#3B7BFF",
  noche: "#16133B",
  white: "#F3F5F4",
};

/** Andean aguayo woven band: color stripes, a zigzag row and a diamond row. Tiles horizontally. */
export function AguayoBand({
  className = "",
  height = 56,
  id = "aguayo",
}: {
  className?: string;
  height?: number;
  id?: string;
}) {
  const h = 56;
  return (
    <svg
      aria-hidden
      className={className}
      width="100%"
      height={height}
      viewBox={`0 0 112 ${h}`}
      preserveAspectRatio="none"
    >
      <defs>
        <pattern id={`${id}-p`} width="28" height={h} patternUnits="userSpaceOnUse">
          <rect width="28" height="6" y="0" fill={AGUAYO.magenta} />
          <rect width="28" height="3" y="6" fill={AGUAYO.gold} />
          <rect width="28" height="4" y="9" fill={AGUAYO.green} />
          <rect width="28" height="14" y="13" fill={AGUAYO.noche} />
          <polyline
            points="0,24 7,16 14,24 21,16 28,24"
            fill="none"
            stroke={AGUAYO.orange}
            strokeWidth="2.5"
          />
          <rect width="28" height="3" y="27" fill={AGUAYO.gold} />
          <rect width="28" height="12" y="30" fill={AGUAYO.magenta} />
          <path d="M14 31 L19 36 L14 41 L9 36 Z" fill={AGUAYO.white} />
          <path d="M14 34 L16 36 L14 38 L12 36 Z" fill={AGUAYO.blue} />
          <path d="M0 31 L5 36 L0 41 Z M28 31 L23 36 L28 41 Z" fill={AGUAYO.gold} />
          <rect width="28" height="4" y="42" fill={AGUAYO.blue} />
          <rect width="28" height="3" y="46" fill={AGUAYO.white} />
          <rect width="28" height="7" y="49" fill={AGUAYO.green} />
        </pattern>
      </defs>
      <rect width="112" height={h} fill={`url(#${id}-p)`} />
    </svg>
  );
}

/** Gold tUSD8 coin with milled rim. */
export function Tusd8Coin({ size = 120, className = "" }: { size?: number; className?: string }) {
  const ticks = Array.from({ length: 48 }, (_, i) => i);
  return (
    <svg aria-hidden className={className} width={size} height={size} viewBox="0 0 120 120">
      <defs>
        <radialGradient id="coin-face" cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#FFE79A" />
          <stop offset="55%" stopColor="#F2B705" />
          <stop offset="100%" stopColor="#B98300" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="62" r="56" fill="#8A6100" />
      <circle cx="60" cy="58" r="56" fill="url(#coin-face)" />
      {ticks.map((i) => {
        const a = (i / ticks.length) * Math.PI * 2;
        const x1 = 60 + Math.cos(a) * 52;
        const y1 = 58 + Math.sin(a) * 52;
        const x2 = 60 + Math.cos(a) * 55;
        const y2 = 58 + Math.sin(a) * 55;
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#B98300" strokeWidth="1.4" />;
      })}
      <circle cx="60" cy="58" r="42" fill="none" stroke="#FFF3C4" strokeOpacity="0.7" strokeWidth="1.5" />
      <text
        x="60"
        y="54"
        textAnchor="middle"
        fontFamily="var(--font-display), sans-serif"
        fontWeight="700"
        fontSize="22"
        fill="#16133B"
      >
        $
      </text>
      <text
        x="60"
        y="76"
        textAnchor="middle"
        fontFamily="var(--font-display), sans-serif"
        fontWeight="600"
        fontSize="13"
        fill="#16133B"
      >
        tUSD8
      </text>
    </svg>
  );
}

/** Generic Boliviano note (not a replica of any real banknote). */
export function BsNote({
  amount = "139,20",
  className = "",
  width = 240,
}: {
  amount?: string;
  className?: string;
  width?: number;
}) {
  return (
    <svg aria-hidden className={className} width={width} height={width * 0.5} viewBox="0 0 240 120">
      <rect x="0" y="0" width="240" height="120" rx="10" fill="#7A2E8E" />
      <rect x="6" y="6" width="228" height="108" rx="6" fill="none" stroke="#F3D9FF" strokeOpacity="0.5" />
      {Array.from({ length: 9 }, (_, i) => (
        <ellipse
          key={i}
          cx="178"
          cy="60"
          rx={14 + i * 5}
          ry={10 + i * 3.5}
          fill="none"
          stroke="#F3D9FF"
          strokeOpacity={0.18}
        />
      ))}
      <text
        x="20"
        y="46"
        fontFamily="var(--font-display), sans-serif"
        fontWeight="700"
        fontSize="30"
        fill="#FFFFFF"
      >
        Bs
      </text>
      <text
        x="20"
        y="92"
        fontFamily="var(--font-display), sans-serif"
        fontWeight="600"
        fontSize="22"
        fill="#FFE7FF"
      >
        {amount}
      </text>
      <rect x="0" y="104" width="240" height="4" fill="#F2B705" />
      <rect x="0" y="108" width="240" height="4" fill="#19A974" />
      <rect x="0" y="112" width="240" height="8" rx="0" fill="#E0337A" />
    </svg>
  );
}

/** Deterministic QR-looking glyph (decorative, not scannable). */
export function QrGlyph({ size = 140, seed = 7, className = "" }: { size?: number; seed?: number; className?: string }) {
  const n = 25;
  const cells: { x: number; y: number }[] = [];
  let s = seed;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  const inFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!inFinder(x, y) && rand() > 0.52) cells.push({ x, y });
    }
  }
  const finder = (fx: number, fy: number) => (
    <g key={`${fx}-${fy}`}>
      <rect x={fx} y={fy} width="7" height="7" fill="#16133B" />
      <rect x={fx + 1} y={fy + 1} width="5" height="5" fill="#FFFFFF" />
      <rect x={fx + 2} y={fy + 2} width="3" height="3" fill="#16133B" />
    </g>
  );
  return (
    <svg aria-hidden className={className} width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} shapeRendering="crispEdges">
      <rect x="-1" y="-1" width={n + 2} height={n + 2} fill="#FFFFFF" />
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width="1" height="1" fill="#16133B" />
      ))}
      {finder(0, 0)}
      {finder(n - 7, 0)}
      {finder(0, n - 7)}
      <rect x="10" y="10" width="5" height="5" fill="#F2B705" />
    </svg>
  );
}

/** Phone showing a QR Simple charge in Bs that settles in tUSD8. */
export function PhoneCheckout({
  merchant = "Café Illimani",
  bs = "139,20",
  tusd8 = "20,00",
  className = "",
  animate = false,
}: {
  merchant?: string;
  bs?: string;
  tusd8?: string;
  className?: string;
  animate?: boolean;
}) {
  return (
    <div
      aria-hidden
      className={`relative w-[260px] rounded-[38px] border-[10px] border-[#16133B] bg-white shadow-[0_30px_60px_-20px_rgba(22,19,59,0.45)] ${className}`}
    >
      <div className="absolute left-1/2 top-2 h-4 w-20 -translate-x-1/2 rounded-full bg-[#16133B]" />
      <div className="overflow-hidden rounded-[28px]">
        <AguayoBand height={18} id="phone-band" />
        <div className="px-5 pb-6 pt-5 text-center">
          <div className="text-sm font-semibold text-[#16133B]">{merchant}</div>
          <div className="mx-auto mt-4 w-fit rounded-2xl border border-[#16133B]/10 p-2">
            <QrGlyph size={150} />
          </div>
          <div className="font-display mt-4 text-3xl font-semibold text-[#16133B]">Bs {bs}</div>
          <div className="tabular mt-1 text-sm text-[#16133B]/60">≈ {tusd8} tUSD8</div>
          <div
            className={`mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full bg-[#19A974] px-3.5 py-1.5 text-xs font-semibold text-white ${
              animate ? "anim-paid-pop" : ""
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
              <path d="M2 6.5 L5 9 L10 3" stroke="white" strokeWidth="2" fill="none" strokeLinecap="round" />
            </svg>
            Pagado
          </div>
        </div>
      </div>
    </div>
  );
}

/** Small lock-in-vault glyph for "funds held in escrow". */
export function VaultGlyph({ size = 96 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 96 96">
      <rect x="10" y="22" width="76" height="62" rx="14" fill="#16133B" />
      <rect x="18" y="30" width="60" height="46" rx="9" fill="#2A2563" />
      <circle cx="48" cy="53" r="14" fill="none" stroke="#F2B705" strokeWidth="4" />
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <line
          key={deg}
          x1="48"
          y1="53"
          x2={48 + Math.cos((deg * Math.PI) / 180) * 10}
          y2={53 + Math.sin((deg * Math.PI) / 180) * 10}
          stroke="#F2B705"
          strokeWidth="3"
          strokeLinecap="round"
        />
      ))}
      <circle cx="48" cy="22" r="13" fill="#F2B705" />
      <text x="48" y="27" textAnchor="middle" fontSize="13" fontWeight="700" fill="#16133B" fontFamily="var(--font-display), sans-serif">
        $
      </text>
    </svg>
  );
}

/** Split glyph: one input, two outcomes (settle to merchant / refund to payer). */
export function SplitGlyph({ size = 96 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 96 96">
      <circle cx="16" cy="48" r="12" fill="#F2B705" />
      <path d="M28 48 C 48 48, 50 22, 70 22" stroke="#16133B" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M28 48 C 48 48, 50 74, 70 74" stroke="#16133B" strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray="2 7" />
      <circle cx="80" cy="22" r="11" fill="#19A974" />
      <path d="M75 22 L79 26 L86 18" stroke="white" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <circle cx="80" cy="74" r="11" fill="#E0337A" />
      <path d="M85 74 H75 M78 70 L74 74 L78 78" stroke="white" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** QoriPay mark: a gold coin carrying the aguayo diamond. */
export function QoriMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden className={className} width={size} height={size} viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="15" fill="#F2B705" />
      <circle cx="16" cy="16" r="11.5" fill="none" stroke="#16133B" strokeOpacity="0.18" strokeWidth="1.2" />
      <path d="M16 6.5 L25.5 16 L16 25.5 L6.5 16 Z" fill="#16133B" />
      <path d="M16 11 L21 16 L16 21 L11 16 Z" fill="#E0337A" />
      <path d="M16 14 L18 16 L16 18 L14 16 Z" fill="#F3F5F4" />
    </svg>
  );
}

/** Payout agent: a small bot holding a gold coin, with a limit dial. */
export function AgentGlyph({ size = 96 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 96 96">
      <line x1="48" y1="10" x2="48" y2="22" stroke="#16133B" strokeWidth="3" strokeLinecap="round" />
      <circle cx="48" cy="9" r="4" fill="#E0337A" />
      <rect x="18" y="22" width="60" height="44" rx="14" fill="#16133B" />
      <rect x="26" y="32" width="44" height="22" rx="8" fill="#2A2563" />
      <circle cx="39" cy="43" r="4" fill="#FFD25E" />
      <circle cx="57" cy="43" r="4" fill="#FFD25E" />
      <path d="M22 74 Q48 62 74 74 L70 88 H26 Z" fill="#2A2563" />
      <circle cx="72" cy="72" r="13" fill="#F2B705" stroke="#16133B" strokeWidth="2" />
      <text x="72" y="77" textAnchor="middle" fontSize="13" fontWeight="700" fill="#16133B" fontFamily="var(--font-display), sans-serif">
        $
      </text>
    </svg>
  );
}

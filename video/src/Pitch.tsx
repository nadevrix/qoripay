import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import durations from "./durations.json";
import timings from "../public/audio/timings.json";
import { AgentGlyph, AguayoBand, BsNote, QoriMark, QrGlyph, Tusd8Coin, VaultGlyph } from "../../web/src/components/visuals";
import { C, display, sans } from "./theme";

const FPS = 30;
const LEAD = 8; // frames before the voice starts in each scene
const TAIL = 14; // frames after the voice ends
const OUTRO_HOLD = 75;

type SceneKey = keyof typeof durations.durations;
const ORDER = durations.order as SceneKey[];
const sceneFrames = (k: SceneKey) =>
  Math.ceil(durations.durations[k] * FPS) + LEAD + TAIL + (k === "cta" ? OUTRO_HOLD : 0);

const STARTS: Record<string, number> = {};
let acc = 0;
for (const k of ORDER) {
  STARTS[k] = acc;
  acc += sceneFrames(k);
}
export const TOTAL_FRAMES = acc;

// ---------------------------------------------------------------------------
// Motion helpers
// ---------------------------------------------------------------------------

const useSpring = (delay = 0, damping = 14, stiffness = 120) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness } });
};

const Pop: React.FC<{ delay?: number; from?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({
  delay = 0,
  from = 40,
  children,
  style,
}) => {
  const s = useSpring(delay);
  return (
    <div style={{ opacity: s, transform: `translateY(${(1 - s) * from}px) scale(${0.92 + s * 0.08})`, ...style }}>{children}</div>
  );
};

/** Fade the whole scene in and out so cuts feel like a single motion. */
const SceneFade: React.FC<{ frames: number; bg: string; children: React.ReactNode }> = ({ frames, bg, children }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 8, frames - 8, frames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ backgroundColor: bg, opacity: o, fontFamily: sans }}>{children}</AbsoluteFill>;
};

const Headline: React.FC<{ children: React.ReactNode; color?: string; size?: number; delay?: number }> = ({
  children,
  color = "white",
  size = 96,
  delay = 0,
}) => (
  <Pop delay={delay}>
    <div style={{ fontFamily: display, fontWeight: 700, fontSize: size, lineHeight: 1.05, letterSpacing: "-0.02em", color }}>{children}</div>
  </Pop>
);

// ---------------------------------------------------------------------------
// TikTok-style captions: short word groups, active word highlighted in gold
// ---------------------------------------------------------------------------

type Word = { text: string; start: number; end: number };
const DISPLAY: Record<string, string> = { "t-U-S-D-8": "tUSD8", "A-P-I": "API", "E-V-M": "EVM", "twenty-two": "22" };

const groupWords = (words: Word[]) => {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    const gap = i > 0 ? w.start - words[i - 1].end : 0;
    if (cur.length && (cur.length >= 4 || gap > 0.22)) {
      groups.push(cur);
      cur = [];
    }
    cur.push({ ...w, text: DISPLAY[w.text] ?? w.text });
  });
  if (cur.length) {
    // Avoid a dangling 1-2 word group at the end of a sentence.
    if (cur.length <= 2 && groups.length && groups[groups.length - 1].length <= 4) groups[groups.length - 1].push(...cur);
    else groups.push(cur);
  }
  return groups;
};

const Captions: React.FC<{ scene: SceneKey; light?: boolean }> = ({ scene, light = false }) => {
  const frame = useCurrentFrame();
  const t = (frame - LEAD) / FPS;
  const groups = React.useMemo(() => groupWords((timings as Record<string, Word[]>)[scene]), [scene]);
  const g = groups.find((grp, i) => t >= grp[0].start - 0.05 && (t < (groups[i + 1]?.[0].start ?? Infinity) - 0.05));
  if (!g || t > g[g.length - 1].end + 0.6) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 70, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          display: "flex",
          gap: 14,
          padding: "14px 26px",
          borderRadius: 22,
          background: light ? "rgba(22,19,59,0.92)" : "rgba(12,10,36,0.78)",
          fontFamily: display,
          fontWeight: 700,
          fontSize: 50,
          color: "white",
          letterSpacing: "-0.01em",
        }}
      >
        {g.map((w, i) => {
          const active = t >= w.start - 0.02 && t < w.end + 0.08;
          const said = t >= w.start;
          return (
            <span
              key={i}
              style={{
                padding: "2px 10px",
                borderRadius: 12,
                background: active ? C.qori : "transparent",
                color: active ? C.noche : said ? "white" : "rgba(255,255,255,0.45)",
                transform: active ? "scale(1.08)" : "scale(1)",
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Shared visuals
// ---------------------------------------------------------------------------

const Phone: React.FC<{ paid: number; amount: string; scale?: number }> = ({ paid, amount, scale = 1 }) => (
  <div
    style={{
      width: 360 * scale,
      borderRadius: 52 * scale,
      border: `${14 * scale}px solid ${C.noche}`,
      background: "white",
      overflow: "hidden",
      boxShadow: "0 40px 80px -30px rgba(22,19,59,0.55)",
    }}
  >
    <AguayoBand height={26 * scale} id="phone" />
    <div style={{ padding: 28 * scale, textAlign: "center", color: C.noche }}>
      <div style={{ fontWeight: 600, fontSize: 24 * scale }}>Café Illimani</div>
      <div style={{ margin: `${20 * scale}px auto`, width: "fit-content", padding: 10 * scale, border: "1px solid rgba(22,19,59,0.12)", borderRadius: 20 * scale }}>
        <QrGlyph size={210 * scale} seed={7} />
      </div>
      <div style={{ fontFamily: display, fontWeight: 700, fontSize: 44 * scale }}>Bs {amount}</div>
      <div style={{ fontSize: 20 * scale, opacity: 0.6, marginTop: 4 }}>≈ 20,00 tUSD8</div>
      <div
        style={{
          margin: `${18 * scale}px auto 0`,
          width: "fit-content",
          padding: `${8 * scale}px ${18 * scale}px`,
          borderRadius: 999,
          background: C.green,
          color: "white",
          fontWeight: 700,
          fontSize: 20 * scale,
          opacity: paid,
          transform: `scale(${0.6 + paid * 0.4})`,
        }}
      >
        ✓ Paid
      </div>
    </div>
  </div>
);

const Meter: React.FC<{ label: string; value: number; max: number; color: string }> = ({ label, value, max, color }) => (
  <div style={{ marginTop: 26 }}>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "rgba(255,255,255,0.65)" }}>
      <span>{label}</span>
      <span style={{ color: "white", fontVariantNumeric: "tabular-nums" }}>
        {value.toFixed(2)} <span style={{ opacity: 0.5 }}>/ {max.toFixed(2)}</span>
      </span>
    </div>
    <div style={{ marginTop: 10, height: 14, borderRadius: 99, background: "rgba(255,255,255,0.1)" }}>
      <div style={{ width: `${(value / max) * 100}%`, height: "100%", borderRadius: 99, background: color }} />
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const notes = [0, 1, 2, 3, 4];
  const coin = useSpring(70, 9);
  return (
    <AbsoluteFill style={{ padding: 140, justifyContent: "center" }}>
      {notes.map((i) => {
        const s = spring({ frame: frame - i * 5, fps: FPS, config: { damping: 12 } });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              right: 90 + (i % 2) * 260 + i * 40,
              top: interpolate(s, [0, 1], [-400, 110 + i * 150]),
              transform: `rotate(${-16 + i * 9}deg)`,
            }}
          >
            <BsNote width={340} amount={["50,00", "100,00", "20,00", "200,00", "10,00"][i]} />
          </div>
        );
      })}
      <Headline>
        Priced in
        <br />
        bolivianos.
      </Headline>
      <div style={{ height: 40 }} />
      <Pop delay={70}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <div style={{ transform: `rotate(${interpolate(coin, [0, 1], [-40, 0])}deg)`, opacity: 0.85 }}>
            <Tusd8Coin size={120} />
          </div>
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 72, color: C.qoriSoft }}>Dollars? Scarce.</div>
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const Problem: React.FC = () => {
  const items = [
    { t: "Trust an OTC desk", s: "with your money" },
    { t: "Teach customers", s: "wallets and gas" },
  ];
  return (
    <AbsoluteFill style={{ padding: 140, justifyContent: "center", gap: 50 }}>
      <Headline size={80}>Accepting stablecoins today:</Headline>
      <div style={{ display: "flex", gap: 40 }}>
        {items.map((it, i) => (
          <Pop key={it.t} delay={14 + i * 22}>
            <div style={{ width: 640, padding: 44, borderRadius: 36, background: C.card, display: "flex", alignItems: "center", gap: 30 }}>
              <div
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 28,
                  background: "rgba(224,51,122,0.18)",
                  display: "grid",
                  placeItems: "center",
                  fontFamily: display,
                  fontSize: 56,
                  color: C.magenta,
                }}
              >
                ✕
              </div>
              <div>
                <div style={{ fontFamily: display, fontWeight: 700, fontSize: 44, color: "white" }}>{it.t}</div>
                <div style={{ fontSize: 32, color: "rgba(255,255,255,0.6)", marginTop: 6 }}>{it.s}</div>
              </div>
            </div>
          </Pop>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const band = interpolate(frame, [0, 22], [-2200, 0], { extrapolateRight: "clamp" });
  const mark = useSpring(14, 10);
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <div style={{ position: "absolute", top: 0, left: band, width: 1920 }}>
        <AguayoBand height={70} id="rev-top" />
      </div>
      <div style={{ position: "absolute", bottom: 0, right: band, width: 1920 }}>
        <AguayoBand height={70} id="rev-bottom" />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 34, transform: `scale(${mark})` }}>
        <QoriMark size={170} />
        <div style={{ fontFamily: display, fontWeight: 700, fontSize: 150, color: C.noche, letterSpacing: "-0.03em" }}>qoripay</div>
      </div>
      <div style={{ marginTop: 50, textAlign: "center" }}>
        <Headline color={C.noche} size={64} delay={38}>
          Charge in bolivianos.
        </Headline>
        <Headline color={C.noche} size={64} delay={62}>
          Settle in <span style={{ background: C.qori, padding: "0 16px", borderRadius: 16 }}>tUSD8</span>.
        </Headline>
        <Pop delay={110}>
          <div style={{ marginTop: 30, fontSize: 34, color: "rgba(22,19,59,0.6)" }}>on QDay Aevum</div>
        </Pop>
      </div>
    </AbsoluteFill>
  );
};

const PaymentLink: React.FC = () => {
  const frame = useCurrentFrame();
  const typed = "POST /api/v1/orders";
  const chars = Math.floor(interpolate(frame, [10, 40], [0, typed.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const amount = interpolate(frame, [40, 80], [0, 139.2], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const coinDrop = spring({ frame: frame - 120, fps: FPS, config: { damping: 9 } });
  const paid = spring({ frame: frame - 140, fps: FPS, config: { damping: 12 } });
  const split = spring({ frame: frame - 165, fps: FPS, config: { damping: 18 } });
  return (
    <AbsoluteFill style={{ padding: "110px 140px", flexDirection: "row", alignItems: "center", gap: 90 }}>
      <div style={{ flex: 1 }}>
        <Headline color={C.noche} size={78}>
          One call.
          <br />
          One link.
        </Headline>
        <Pop delay={8}>
          <div
            style={{
              marginTop: 50,
              padding: 34,
              borderRadius: 28,
              background: C.noche,
              color: "white",
              fontFamily: "monospace",
              fontSize: 34,
              minHeight: 50,
            }}
          >
            <span style={{ color: C.qoriSoft }}>{typed.slice(0, Math.min(chars, 4))}</span>
            {typed.slice(4, chars)}
            <span style={{ opacity: frame % 30 < 15 ? 1 : 0 }}>▍</span>
          </div>
        </Pop>
        <div style={{ marginTop: 40, opacity: split }}>
          {[
            { k: "Merchant", v: "99.5%", c: C.green, w: 99.5 },
            { k: "Fee", v: "0.5%", c: C.qori, w: 6 },
          ].map((r) => (
            <div key={r.k} style={{ marginTop: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: C.noche }}>
                <span>{r.k}</span>
                <b>{r.v}</b>
              </div>
              <div style={{ marginTop: 8, height: 16, borderRadius: 99, background: "rgba(22,19,59,0.08)" }}>
                <div style={{ width: `${r.w * split}%`, height: "100%", borderRadius: 99, background: r.c }} />
              </div>
            </div>
          ))}
          <div style={{ marginTop: 18, fontSize: 26, color: "rgba(22,19,59,0.55)" }}>Split atomically, in the same transaction.</div>
        </div>
      </div>
      <div style={{ position: "relative" }}>
        <Pop delay={30} from={80}>
          <Phone paid={paid} amount={amount.toFixed(2).replace(".", ",")} />
        </Pop>
        <div
          style={{
            position: "absolute",
            right: -120,
            bottom: interpolate(coinDrop, [0, 1], [900, -40]),
            transform: `rotate(${interpolate(coinDrop, [0, 1], [-50, 0])}deg)`,
            opacity: frame > 118 ? 1 : 0,
          }}
        >
          <Tusd8Coin size={150} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Escrow: React.FC = () => {
  const frame = useCurrentFrame();
  const steps = ["Locked", "Bs receipt", "Settled"];
  const fill = (i: number) => interpolate(frame, [30 + i * 40, 60 + i * 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const refund = spring({ frame: frame - 200, fps: FPS, config: { damping: 14 } });
  const coinIn = interpolate(frame, [10, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ padding: "110px 140px", gap: 50 }}>
      <Headline size={78}>Reversible escrow.</Headline>
      <div style={{ display: "flex", alignItems: "center", gap: 60 }}>
        <div style={{ position: "relative", width: 260, height: 260 }}>
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "white", borderRadius: 48 }}>
            <VaultGlyph size={200} />
          </div>
          <div style={{ position: "absolute", left: interpolate(coinIn, [0, 1], [-500, 70]), top: -40, opacity: coinIn }}>
            <Tusd8Coin size={120} />
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 22 }}>
            {steps.map((s, i) => (
              <div key={s}>
                <div style={{ height: 18, borderRadius: 99, background: "rgba(255,255,255,0.12)" }}>
                  <div style={{ width: `${fill(i) * 100}%`, height: "100%", borderRadius: 99, background: i === 2 ? C.green : C.qori }} />
                </div>
                <div style={{ marginTop: 16, fontSize: 36, fontWeight: 600, color: fill(i) > 0.5 ? "white" : "rgba(255,255,255,0.4)" }}>
                  {i + 1} · {s}
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 40, fontSize: 32, color: "rgba(255,255,255,0.65)" }}>Funds sit in the contract. Never with us.</div>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 30,
          padding: "30px 40px",
          borderRadius: 32,
          background: "rgba(224,51,122,0.14)",
          opacity: refund,
          transform: `translateY(${(1 - refund) * 40}px)`,
        }}
      >
        <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke={C.magenta} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 12a9 9 0 1 0 3-6.7" />
          <path d="M3 3v6h6" />
        </svg>
        <div>
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 46, color: "white" }}>Expired? 100% back. 0% fee.</div>
          <div style={{ fontSize: 30, color: "rgba(255,255,255,0.65)", marginTop: 6 }}>Refunds work even while the contract is paused.</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Agents: React.FC = () => {
  const frame = useCurrentFrame();
  const rows = [
    { at: 70, ok: true, who: "Molinos Andinos", amt: 15, why: "" },
    { at: 105, ok: true, who: "Lácteos Illimani", amt: 15, why: "" },
    { at: 150, ok: false, who: "Molinos Andinos", amt: 25, why: "Above per-payment cap" },
    { at: 190, ok: false, who: "Unknown account", amt: 5, why: "Not on the allowlist" },
  ];
  const revokeAt = 262;
  const revoked = frame >= revokeAt;
  const spent = rows.filter((r) => r.ok && frame >= r.at).reduce((a, r) => a + r.amt, 0);
  const budget = revoked ? 0 : 120 - spent;
  const press = spring({ frame: frame - (revokeAt - 8), fps: FPS, config: { damping: 10 } });
  return (
    <AbsoluteFill style={{ padding: "100px 140px", flexDirection: "row", gap: 80 }}>
      <div style={{ width: 640 }}>
        <Pop>
          <div style={{ width: 170, height: 170, borderRadius: 40, background: "white", display: "grid", placeItems: "center" }}>
            <AgentGlyph size={140} />
          </div>
        </Pop>
        <div style={{ height: 40 }} />
        <Headline size={60}>
          Agents that pay
          <br />
          within your limits.
        </Headline>
        <Pop delay={30}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 40 }}>
            {["20 per payment", "50 per day", "2 suppliers", "7-day expiry"].map((c) => (
              <span key={c} style={{ padding: "12px 22px", borderRadius: 99, border: "2px solid rgba(255,255,255,0.2)", color: "white", fontSize: 28 }}>
                {c}
              </span>
            ))}
          </div>
        </Pop>
      </div>
      <Pop delay={20} style={{ flex: 1 }}>
        <div style={{ padding: 44, borderRadius: 40, background: C.card }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontFamily: display, fontWeight: 700, fontSize: 38, color: "white" }}>Supplier bot</div>
            <span
              style={{
                padding: "8px 18px",
                borderRadius: 99,
                fontWeight: 700,
                fontSize: 24,
                background: revoked ? "rgba(224,51,122,0.2)" : "rgba(25,169,116,0.2)",
                color: revoked ? "#FF9CC2" : C.greenSoft,
              }}
            >
              {revoked ? "Revoked" : "Active"}
            </span>
          </div>
          <Meter label="Spent today" value={revoked ? spent : spent} max={50} color={C.qori} />
          <Meter label="Budget left" value={budget} max={120} color={C.green} />
          <div style={{ marginTop: 30, display: "grid", gap: 14 }}>
            {rows.map((r) => {
              const s = spring({ frame: frame - r.at, fps: FPS, config: { damping: 14 } });
              if (frame < r.at) return null;
              return (
                <div
                  key={r.at}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "18px 24px",
                    borderRadius: 20,
                    fontSize: 28,
                    background: r.ok ? "rgba(25,169,116,0.14)" : "rgba(224,51,122,0.16)",
                    color: r.ok ? "#BDF3DA" : "#FFC4DA",
                    opacity: s,
                    transform: `translateX(${(1 - s) * 60}px)`,
                  }}
                >
                  <span>
                    {r.ok ? "✓" : "⛔"} {r.who}
                    {!r.ok && <span style={{ opacity: 0.75 }}> · {r.why}</span>}
                  </span>
                  <b style={{ fontVariantNumeric: "tabular-nums" }}>{r.amt.toFixed(2)}</b>
                </div>
              );
            })}
          </div>
          <div
            style={{
              marginTop: 30,
              textAlign: "center",
              padding: "20px 0",
              borderRadius: 20,
              border: "3px solid rgba(224,51,122,0.6)",
              color: "#FFC4DA",
              fontWeight: 700,
              fontSize: 30,
              transform: `scale(${frame > revokeAt - 8 && frame < revokeAt + 6 ? 0.94 : 1})`,
              background: revoked ? "rgba(224,51,122,0.25)" : "transparent",
              opacity: interpolate(press, [0, 1], [0.6, 1]),
            }}
          >
            {revoked ? "Revoked · 90.00 tUSD8 returned" : "Revoke now"}
          </div>
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const Tech: React.FC = () => {
  const frame = useCurrentFrame();
  const tiles = [
    { big: "Shanghai EVM", small: "Built for Aevum, opcode-checked" },
    { big: "EIP-3009", small: "Gasless, intent-bound nonces" },
    { big: "22 tests", small: "Every limit + 2 attack cases" },
    { big: "Open source", small: "MIT · CI on every push" },
  ];
  const lines = [
    "[PASS] test_AgentPay_RevertsAbovePerPaymentCap()",
    "[PASS] test_Revoke_RefundsUnspent_EvenWhenPaused()",
    "[PASS] test_InstantCheckoutGasless_RelayerCannotRedirect()",
    "Suite result: ok. 22 passed; 0 failed",
  ];
  return (
    <AbsoluteFill style={{ padding: "100px 140px", gap: 50 }}>
      <Headline size={76}>Under the hood.</Headline>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 24, alignItems: "stretch" }}>
        {tiles.map((t, i) => (
          <Pop key={t.big} delay={12 + i * 12} style={{ height: "100%" }}>
            <div style={{ padding: 34, borderRadius: 30, background: C.card, height: "100%", boxSizing: "border-box" }}>
              <div style={{ fontFamily: display, fontWeight: 700, fontSize: 40, color: C.qoriSoft }}>{t.big}</div>
              <div style={{ fontSize: 26, color: "rgba(255,255,255,0.65)", marginTop: 14 }}>{t.small}</div>
            </div>
          </Pop>
        ))}
      </div>
      <Pop delay={60}>
        <div style={{ padding: 36, borderRadius: 28, background: C.deep, fontFamily: "monospace", fontSize: 28, lineHeight: 1.7 }}>
          {lines.map((l, i) => (
            <div key={l} style={{ opacity: frame > 80 + i * 22 ? 1 : 0, color: i === 3 ? C.greenSoft : "rgba(255,255,255,0.85)" }}>
              <span style={{ color: i === 3 ? C.greenSoft : C.green }}>{l.slice(0, 6)}</span>
              {l.slice(6)}
            </div>
          ))}
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const Cta: React.FC = () => {
  const frame = useCurrentFrame();
  const shots = ["landing", "agents", "escrow-room", "checkout"];
  const logo = useSpring(40, 11);
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", overflow: "hidden" }}>
      {shots.map((s, i) => {
        const sp = spring({ frame: frame - i * 6, fps: FPS, config: { damping: 15 } });
        const angle = (i - 1.5) * 9;
        return (
          <Img
            key={s}
            src={staticFile(`shots/${s}.png`)}
            style={{
              position: "absolute",
              width: 760,
              borderRadius: 22,
              boxShadow: "0 40px 90px -30px rgba(0,0,0,0.6)",
              opacity: 0.38 * sp,
              transform: `translate(${(i - 1.5) * 420}px, ${interpolate(sp, [0, 1], [500, 40 + Math.abs(i - 1.5) * 60])}px) rotate(${angle}deg)`,
            }}
          />
        );
      })}
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, rgba(22,19,59,0.4), rgba(22,19,59,0.95) 60%)" }} />
      <div style={{ position: "relative", textAlign: "center", transform: `scale(${logo})` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 28 }}>
          <QoriMark size={140} />
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 130, color: "white", letterSpacing: "-0.03em" }}>qoripay</div>
        </div>
        <div style={{ marginTop: 26, fontFamily: display, fontWeight: 600, fontSize: 48, color: C.qoriSoft }}>
          Payments for Bolivia, ready for agents.
        </div>
      </div>
      <Pop delay={90} style={{ position: "relative", marginTop: 60 }}>
        <div style={{ display: "flex", gap: 24 }}>
          {["qoripay-ten.vercel.app", "github.com/nadevrix/qoripay"].map((u, i) => (
            <div
              key={u}
              style={{
                padding: "20px 34px",
                borderRadius: 99,
                fontSize: 34,
                fontWeight: 700,
                background: i === 0 ? C.qori : "rgba(255,255,255,0.1)",
                color: i === 0 ? C.noche : "white",
              }}
            >
              {u}
            </div>
          ))}
        </div>
      </Pop>
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}>
        <AguayoBand height={36} id="cta-band" />
      </div>
    </AbsoluteFill>
  );
};

const SCENES: Record<SceneKey, { Comp: React.FC; bg: string; light: boolean }> = {
  hook: { Comp: Hook, bg: C.noche, light: false },
  problem: { Comp: Problem, bg: C.noche, light: false },
  reveal: { Comp: Reveal, bg: C.salar, light: true },
  link: { Comp: PaymentLink, bg: C.salar, light: true },
  escrow: { Comp: Escrow, bg: C.noche, light: false },
  agents: { Comp: Agents, bg: C.noche, light: false },
  tech: { Comp: Tech, bg: C.noche, light: false },
  cta: { Comp: Cta, bg: C.noche, light: false },
};

export const Pitch: React.FC = () => {
  const frame = useCurrentFrame();
  const musicVolume = interpolate(frame, [0, 30, TOTAL_FRAMES - 60, TOTAL_FRAMES], [0, 0.16, 0.16, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ backgroundColor: C.noche }}>
      <Audio src={staticFile("audio/music.wav")} volume={musicVolume} />
      {ORDER.map((k) => {
        const { Comp, bg, light } = SCENES[k];
        const frames = sceneFrames(k);
        return (
          <Sequence key={k} from={STARTS[k]} durationInFrames={frames} name={k}>
            <SceneFade frames={frames} bg={bg}>
              <Comp />
              <Captions scene={k} light={light} />
            </SceneFade>
            <Sequence from={LEAD} name={`${k}-voice`}>
              <Audio src={staticFile(`audio/${k}.mp3`)} />
            </Sequence>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

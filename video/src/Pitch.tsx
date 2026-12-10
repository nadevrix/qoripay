import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import durations from "./durations.json";
import timings from "../public/audio/timings.json";
import { AguayoBand, BsNote, QoriMark, Tusd8Coin } from "../../web/src/components/visuals";
import { C, display, sans } from "./theme";

const FPS = 30;
const LEAD = 8; // frames before the voice starts in each scene
const TAIL = 14; // frames after the voice ends
const OUTRO_HOLD = 75;

type SceneKey = keyof typeof durations.durations;
const ORDER = durations.order as SceneKey[];
// Real screen recordings of the live app (video/record/record.js), synced to the narration.
const CLIPS: Partial<Record<SceneKey, { file: string; seconds: number; url: string; origin: string; zoom: number }>> = {
  demoLink: { file: "rec/checkout.mp4", seconds: 12.4, url: "qoripay-ten.vercel.app/checkout", origin: "62% 28%", zoom: 1.28 },
  demoEscrow: { file: "rec/escrow.mp4", seconds: 14.26, url: "qoripay-ten.vercel.app/orders", origin: "50% 22%", zoom: 1.3 },
  demoAgents: { file: "rec/agents.mp4", seconds: 13.9, url: "qoripay-ten.vercel.app/agents", origin: "52% 30%", zoom: 1.32 },
};

const sceneFrames = (k: SceneKey) => {
  const voice = Math.ceil(durations.durations[k] * FPS) + LEAD + TAIL + (k === "cta" ? OUTRO_HOLD : 0);
  const clip = CLIPS[k] ? Math.floor(CLIPS[k]!.seconds * FPS) : 0;
  return Math.max(voice, clip);
};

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

/** A real recording of the live app inside a browser frame, with a slow push-in toward the action. */
const DemoClip: React.FC<{ k: SceneKey }> = ({ k }) => {
  const frame = useCurrentFrame();
  const clip = CLIPS[k]!;
  const total = Math.floor(clip.seconds * FPS);
  const zoom = interpolate(frame, [12, total * 0.55], [1, clip.zoom], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: (t) => 1 - Math.pow(1 - t, 3),
  });
  const enter = useSpring(0, 16);
  return (
    <AbsoluteFill style={{ alignItems: "center", paddingTop: 54 }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
        <AguayoBand height={14} id={`band-${k}`} />
      </div>
      <div
        style={{
          width: 1640,
          borderRadius: 26,
          overflow: "hidden",
          background: C.deep,
          boxShadow: "0 50px 100px -40px rgba(0,0,0,0.8)",
          border: "2px solid rgba(255,255,255,0.08)",
          opacity: enter,
          transform: `translateY(${(1 - enter) * 60}px)`,
        }}
      >
        <div style={{ height: 50, display: "flex", alignItems: "center", gap: 10, padding: "0 20px", background: "#1B1745" }}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
            <span key={c} style={{ width: 13, height: 13, borderRadius: 99, background: c }} />
          ))}
          <div
            style={{
              marginLeft: 18,
              flex: 1,
              height: 30,
              borderRadius: 10,
              background: "rgba(255,255,255,0.07)",
              color: "rgba(255,255,255,0.75)",
              fontSize: 17,
              display: "flex",
              alignItems: "center",
              paddingLeft: 14,
            }}
          >
            🔒 {clip.url}
          </div>
          <span
            style={{
              marginLeft: 12,
              padding: "5px 12px",
              borderRadius: 99,
              fontSize: 15,
              fontWeight: 700,
              background: "rgba(224,51,122,0.9)",
              color: "white",
            }}
          >
            ● Live demo
          </span>
        </div>
        <div style={{ width: 1640, height: 922, overflow: "hidden" }}>
          <OffthreadVideo
            src={staticFile(clip.file)}
            muted
            style={{ width: 1640, height: 922, transform: `scale(${zoom})`, transformOrigin: clip.origin }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const wordAt = (scene: string, word: string) =>
  ((timings as Record<string, Word[]>)[scene].find((w) => w.text === word)?.start ?? 0) * FPS + LEAD;

/** Real outputs captured from the Aevum testnet fork (chain 440050) with the official tUSD8 contract. */
const OnChain: React.FC = () => {
  const frame = useCurrentFrame();
  const tGas = wordAt("onchain", "gasless");
  const tRej = wordAt("onchain", "rejects");
  const tTests = wordAt("onchain", "twenty-two");
  type L = { at: number; text: string; tone?: "cmd" | "ok" | "err" | "dim" };
  const lines: L[] = [
    { at: tGas - 30, text: "$ node sdk/examples/e2e-fork-checkout.mjs", tone: "cmd" },
    { at: tGas - 18, text: "  POST /api/v1/orders  → orderId 0xaa84…819e · 10.000000 tUSD8", tone: "dim" },
    { at: tGas - 6, text: "  buyer signs EIP-3009 off-chain (0 gas) → /api/relay", tone: "dim" },
    { at: tGas + 6, text: "  tx 0xb40cb9d1…f9e4 · block 5327101 · status 1 (success)", tone: "ok" },
    { at: tGas + 18, text: "  PASS settled on-chain · merchant 9.95 · fee 0.05 tUSD8", tone: "ok" },
    { at: tRej - 12, text: "$ cast send agentPay(mandate, supplier, 15 tUSD8)", tone: "cmd" },
    { at: tRej - 2, text: "  status 1 (success) · tx 0xa68d298a…698f", tone: "ok" },
    { at: tRej + 10, text: "$ cast call agentPay(mandate, supplier, 25 tUSD8)", tone: "cmd" },
    { at: tRej + 20, text: "  revert ExceedsPerPaymentLimit(25000000, 20000000)", tone: "err" },
    { at: tRej + 32, text: "$ cast call agentPay(mandate, unknown, 5 tUSD8)", tone: "cmd" },
    { at: tRej + 42, text: "  revert PayeeNotAllowed(0x9aC5…AeF6)", tone: "err" },
    { at: tTests - 10, text: "$ make test", tone: "cmd" },
    { at: tTests + 4, text: "  22 tests passed, 0 failed", tone: "ok" },
  ];
  const color = { cmd: "white", ok: C.greenSoft, err: "#FF9CC2", dim: "rgba(255,255,255,0.6)" };
  const visible = lines.filter((l) => frame >= l.at);
  return (
    <AbsoluteFill style={{ padding: "70px 140px 0", gap: 30 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <Headline size={68}>And it is real.</Headline>
        <Pop delay={10}>
          <div style={{ padding: "10px 20px", borderRadius: 99, background: "rgba(242,183,5,0.15)", color: C.qoriSoft, fontSize: 24, fontWeight: 600 }}>
            Aevum testnet fork · official tUSD8
          </div>
        </Pop>
      </div>
      <Pop delay={6}>
        <div
          style={{
            height: 700,
            padding: "30px 36px",
            borderRadius: 26,
            background: C.deep,
            border: "2px solid rgba(255,255,255,0.08)",
            fontFamily: "monospace",
            fontSize: 27,
            lineHeight: 1.62,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
          }}
        >
          {visible.map((l) => (
            <div key={l.text} style={{ color: color[l.tone ?? "dim"], whiteSpace: "pre" }}>
              {l.text}
            </div>
          ))}
          <div style={{ color: "white", opacity: frame % 30 < 15 ? 1 : 0 }}>▍</div>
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

const Demo = (k: SceneKey): React.FC => () => <DemoClip k={k} />;

const SCENES: Record<SceneKey, { Comp: React.FC; bg: string; light: boolean }> = {
  hook: { Comp: Hook, bg: C.noche, light: false },
  problem: { Comp: Problem, bg: C.noche, light: false },
  reveal: { Comp: Reveal, bg: C.salar, light: true },
  demoLink: { Comp: Demo("demoLink"), bg: C.noche, light: false },
  demoEscrow: { Comp: Demo("demoEscrow"), bg: C.noche, light: false },
  demoAgents: { Comp: Demo("demoAgents"), bg: C.noche, light: false },
  onchain: { Comp: OnChain, bg: C.noche, light: false },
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

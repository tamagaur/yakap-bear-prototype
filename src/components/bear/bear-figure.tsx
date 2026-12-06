import clsx from "clsx";
import { useId } from "react";

export type BearExpression = "happy" | "puzzled" | "sleepy" | "proud";
/** Chest heart: honey patch by default, or a status light on the simulated device. */
export type HeartLight = "honey" | "green" | "blue" | "amber" | "gray";
/** Zip-off plush covers sharing the same Yakap electronics pod (Roadmap Table 2A). */
export type CompanionSpecies = "bear" | "dog" | "cat";

/** Earlier simulator vocabulary, kept so the device logic reads naturally. */
export type BearMood = "idle" | "reminder" | "happy" | "ignored" | "sleepy";
export type LedColor = "green" | "blue" | "amber" | "gray";

const PALETTE: Record<
  CompanionSpecies,
  {
    headLight: string;
    headDark: string;
    bodyLight: string;
    bodyDark: string;
    limb: string;
    stroke: string;
    earOuter: string;
    earInner: string;
    muzzle: string;
    muzzleStroke: string;
    nose: string;
  }
> = {
  bear: {
    headLight: "#c9946c",
    headDark: "#a86f49",
    bodyLight: "#bc835c",
    bodyDark: "#955f40",
    limb: "#a86f49",
    stroke: "#7f5138",
    earOuter: "#c58f68",
    earInner: "#9d6845",
    muzzle: "#e1b58e",
    muzzleStroke: "#946346",
    nose: "#4a2d24",
  },
  dog: {
    headLight: "#dcb482",
    headDark: "#b88754",
    bodyLight: "#d2a672",
    bodyDark: "#a97748",
    limb: "#bd8d5b",
    stroke: "#825a37",
    earOuter: "#946039",
    earInner: "#754829",
    muzzle: "#f2dec3",
    muzzleStroke: "#a47a52",
    nose: "#3e261f",
  },
  cat: {
    headLight: "#e7bf9f",
    headDark: "#c79470",
    bodyLight: "#dfb290",
    bodyDark: "#b98462",
    limb: "#cb9975",
    stroke: "#8d5e43",
    earOuter: "#d9a782",
    earInner: "#ebb8bd",
    muzzle: "#f7eadf",
    muzzleStroke: "#aa7c60",
    nose: "#c96d77",
  },
};

const HEART: Record<HeartLight, { fill: string; className?: string }> = {
  honey: { fill: "#e7af37" },
  green: { fill: "#4cc27a" },
  blue: { fill: "#4a9be0", className: "animate-led-pulse" },
  amber: { fill: "#f2a33a", className: "animate-led-blink" },
  gray: { fill: "#a39a93" },
};

const INK = "#32211b";
const MOUTH = "#4a2d24";

/**
 * The Yakap Bear mascot: one SVG, four expressions, shared geometry
 * (280×330 reference canvas).
 * Decorative by default; pass `label` when the bear itself carries meaning.
 */
export function Bear({
  species = "bear",
  expression = "happy",
  heart = "honey",
  motion = "none",
  hearts = false,
  shakeKey = 0,
  blink = true,
  label,
  className,
}: {
  species?: CompanionSpecies;
  expression?: BearExpression;
  heart?: HeartLight;
  motion?: "none" | "breathe" | "wiggle";
  /** Two small hearts float up (dose recorded). */
  hearts?: boolean;
  /** Change to re-trigger the gentle head shake. */
  shakeKey?: number;
  /** Mascot blinks; the simulated device (a plush toy with fixed safety eyes) does not. */
  blink?: boolean;
  label?: string;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (n: string) => `${n}-${uid}`;
  const light = HEART[heart];
  const p = PALETTE[species];
  const box = { transformBox: "fill-box" } as const;

  return (
    <svg
      viewBox="0 0 280 350"
      className={clsx("h-auto overflow-visible drop-shadow-[0_22px_14px_rgba(77,51,31,0.17)]", className ?? "w-full")}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <radialGradient id={id("head")} cx="40%" cy="30%" r="70%">
          <stop offset="0%" stopColor={p.headLight} />
          <stop offset="100%" stopColor={p.headDark} />
        </radialGradient>
        <radialGradient id={id("body")} cx="40%" cy="20%" r="80%">
          <stop offset="0%" stopColor={p.bodyLight} />
          <stop offset="100%" stopColor={p.bodyDark} />
        </radialGradient>
        <pattern id={id("plush")} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="0.75" fill="#fff" />
        </pattern>
        <filter id={id("glow")} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>

      <g
        className={clsx(motion === "wiggle" && "animate-wiggle", motion === "breathe" && "animate-breathe")}
        style={{ ...box, transformOrigin: "50% 100%" }}
      >
        {/* ears, behind the head */}
        {species === "bear" &&
          [67, 213].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="53" r="39" fill={p.earOuter} />
              <circle cx={cx} cy="53" r="25" fill="#8e5d3f" />
              <circle cx={cx} cy="53" r="21" fill={p.earInner} />
            </g>
          ))}
        {species === "cat" && (
          <g>
            <path d="M52 104 L48 16 Q72 22 108 54 Z" fill={p.earOuter} stroke={p.stroke} strokeWidth="3" strokeLinejoin="round" />
            <path d="M60 92 L58 32 Q74 37 96 58 Z" fill={p.earInner} />
            <path d="M228 104 L232 16 Q208 22 172 54 Z" fill={p.earOuter} stroke={p.stroke} strokeWidth="3" strokeLinejoin="round" />
            <path d="M220 92 L222 32 Q206 37 184 58 Z" fill={p.earInner} />
          </g>
        )}
        {species === "dog" && (
          <g>
            <ellipse cx="42" cy="112" rx="28" ry="56" transform="rotate(18 42 112)" fill={p.earOuter} stroke={p.stroke} strokeWidth="3" />
            <ellipse cx="238" cy="112" rx="28" ry="56" transform="rotate(-18 238 112)" fill={p.earOuter} stroke={p.stroke} strokeWidth="3" />
          </g>
        )}

        {/* body (shared zip-off torso around the electronics pod) */}
        <ellipse cx="140" cy="255.5" rx="85" ry="67.5" fill={`url(#${id("body")})`} stroke={p.stroke} strokeWidth="3" />
        <ellipse cx="140" cy="255.5" rx="76" ry="59" fill={`url(#${id("plush")})`} opacity="0.2" />

        {/* heart patch / status light */}
        {heart !== "honey" && heart !== "gray" && (
          <path
            d="M140 262 l-13 -13 a7.6 7.6 0 0 1 13 -9.6 a7.6 7.6 0 0 1 13 9.6 z"
            fill={light.fill}
            filter={`url(#${id("glow")})`}
            opacity="0.85"
            className={light.className}
            style={{ color: light.fill }}
          />
        )}
        <path d="M140 264 l-13 -13 a7.6 7.6 0 0 1 13 -9.6 a7.6 7.6 0 0 1 13 9.6 z" fill="#704d35" />
        <path
          d="M140 262 l-13 -13 a7.6 7.6 0 0 1 13 -9.6 a7.6 7.6 0 0 1 13 9.6 z"
          fill={light.fill}
          className={light.className}
        />

        {/* dotted seam */}
        <g fill="#6f4934">
          {[118, 129, 140, 151, 162].map((x) => (
            <circle key={x} cx={x} cy="304" r="1.5" />
          ))}
        </g>

        {/* arms, rotated outward 24° */}
        <ellipse cx="53" cy="264" rx="36" ry="69" transform="rotate(24 53 264)" fill={p.limb} stroke={p.stroke} strokeWidth="3" />
        <ellipse cx="227" cy="264" rx="36" ry="69" transform="rotate(-24 227 264)" fill={p.limb} stroke={p.stroke} strokeWidth="3" />

        {/* legs */}
        <ellipse cx="85.5" cy="303.5" rx="46.5" ry="42.5" transform="rotate(-8 85.5 303.5)" fill={p.limb} stroke={p.stroke} strokeWidth="3" />
        <ellipse cx="194.5" cy="303.5" rx="46.5" ry="42.5" transform="rotate(8 194.5 303.5)" fill={p.limb} stroke={p.stroke} strokeWidth="3" />

        {/* head */}
        <g key={shakeKey} className={clsx(shakeKey > 0 && "animate-shake")} style={{ ...box, transformOrigin: "50% 80%" }}>
          <ellipse cx="140" cy="126" rx="106" ry="95" fill={`url(#${id("head")})`} stroke={p.stroke} strokeWidth="3" />
          <ellipse cx="140" cy="126" rx="97" ry="86" fill={`url(#${id("plush")})`} opacity="0.2" />

          {/* species accent markings */}
          {species === "dog" && <ellipse cx="97" cy="112" rx="25" ry="22" fill="#9a643d" opacity="0.48" />}
          {species === "cat" && (
            <g stroke="#a87253" strokeWidth="4" strokeLinecap="round" opacity="0.65">
              <path d="M140 42 V58" />
              <path d="M124 46 L128 60" />
              <path d="M156 46 L152 60" />
            </g>
          )}

          {/* stitched × */}
          <g stroke="#72462e" strokeWidth="1.8" strokeLinecap="round" transform="rotate(12 211 63)">
            <path d="M207 59 l8 8M215 59 l-8 8" />
          </g>

          {/* eyes */}
          {expression === "sleepy" ? (
            <g fill="none" stroke={MOUTH} strokeWidth="4" strokeLinecap="round">
              <path d="M84 113 Q97 124 110 113" />
              <path d="M170 113 Q183 124 196 113" />
            </g>
          ) : expression === "proud" ? (
            <g fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round">
              <path d="M87 117 Q97.5 103 108 117" />
              <path d="M172 117 Q182.5 103 193 117" />
            </g>
          ) : (
            <g className={clsx(blink && "animate-blink")} style={{ ...box, transformOrigin: "50% 50%" }}>
              <ellipse cx="97.5" cy="113" rx="8.5" ry="10" fill={INK} />
              <ellipse cx="182.5" cy="113" rx="8.5" ry="10" fill={INK} />
              <circle cx="94.5" cy="108.5" r="2.5" fill="#fff" />
              <circle cx="179.5" cy="108.5" r="2.5" fill="#fff" />
            </g>
          )}
          {expression === "puzzled" && (
            // asymmetric brows: curious, never cross
            <g fill="none" stroke={MOUTH} strokeWidth="3.5" strokeLinecap="round">
              <path d="M84 91 Q96 82 108 88" />
              <path d="M172 92 Q183 89 194 92" />
            </g>
          )}

          {/* muzzle, nose, mouth */}
          <ellipse cx="140" cy="162" rx="44" ry="35" fill={p.muzzle} stroke={p.muzzleStroke} strokeWidth="2" />
          {species === "cat" ? (
            <path d="M131 146 H149 L140 156 Z" fill={p.nose} strokeLinejoin="round" />
          ) : species === "dog" ? (
            <path d="M128 145 Q140 140 152 145 Q150 157 140 158 Q130 157 128 145 Z" fill={p.nose} />
          ) : (
            <ellipse cx="140" cy="148.5" rx="12" ry="8.5" fill={p.nose} />
          )}

          {species === "cat" && (
            <g stroke="#7a513d" strokeWidth="2" strokeLinecap="round" opacity="0.7">
              <path d="M64 146 L94 152" />
              <path d="M62 162 L92 161" />
              <path d="M216 146 L186 152" />
              <path d="M218 162 L188 161" />
            </g>
          )}

          {expression === "puzzled" ? (
            <circle cx="140" cy="171" r="7.5" fill="none" stroke={MOUTH} strokeWidth="3" />
          ) : expression === "sleepy" ? (
            <path d="M131 168 Q140 173 149 168" fill="none" stroke={MOUTH} strokeWidth="3" strokeLinecap="round" />
          ) : expression === "proud" ? (
            <path d="M124 165 Q140 182 156 165" fill="none" stroke={MOUTH} strokeWidth="3.2" strokeLinecap="round" />
          ) : (
            <path d="M128 166 Q140 177 152 166" fill="none" stroke={MOUTH} strokeWidth="3" strokeLinecap="round" />
          )}
        </g>

        {hearts && (
          <g fill="#e58a96">
            {[
              { x: 26, y: 70, delay: "0s" },
              { x: 256, y: 84, delay: "0.4s" },
            ].map((h) => (
              <path
                key={h.x}
                d={`M${h.x} ${h.y} l-9 -9 a5.5 5.5 0 0 1 9 -7 a5.5 5.5 0 0 1 9 7 z`}
                className="animate-float-up"
                style={{ ...box, animationDelay: h.delay, transformOrigin: "50% 50%" }}
              />
            ))}
          </g>
        )}
        {expression === "sleepy" && (
          <text x="232" y="34" fontSize="22" fontWeight="800" fill="#b3a69d">
            z<tspan dy="-10" fontSize="16">z</tspan>
          </text>
        )}
      </g>
    </svg>
  );
}

/**
 * The simulated device (2D fallback for the 3D bear): a stuffed toy, not a creature — one fixed
 * face, no blinking or breathing. Only the electronics react: the heart status light, and the
 * vibration motor during a reminder.
 */
export function BearFigure({
  species = "bear",
  mood,
  led,
  className,
}: {
  species?: CompanionSpecies;
  mood: BearMood;
  led: LedColor;
  /** Kept for callers; the design shows sound bars in the speech bubble instead of on the chest. */
  speaking?: boolean;
  className?: string;
  /** Kept for callers; the plush itself never shakes. */
  shakeKey?: number;
}) {
  return (
    <Bear
      species={species}
      expression="happy"
      heart={mood === "happy" ? "green" : led}
      motion={mood === "reminder" ? "wiggle" : "none"}
      blink={false}
      className={className}
    />
  );
}

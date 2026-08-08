"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Fragment, useSyncExternalStore } from "react";

const players = [
  { id: "GK", x: 150, y: 360, dx: 10, dy: -8 },
  { id: "L1", x: 300, y: 175, dx: -12, dy: 14 },
  { id: "L2", x: 300, y: 300, dx: 15, dy: -10 },
  { id: "L3", x: 300, y: 440, dx: -10, dy: -14 },
  { id: "L4", x: 300, y: 565, dx: 12, dy: 9 },
  { id: "M1", x: 510, y: 225, dx: 18, dy: 12 },
  { id: "M2", x: 500, y: 370, dx: -14, dy: -12 },
  { id: "M3", x: 520, y: 520, dx: 16, dy: -10 },
  { id: "F1", x: 735, y: 205, dx: -18, dy: 15 },
  { id: "F2", x: 780, y: 370, dx: 12, dy: -14 },
  { id: "F3", x: 730, y: 535, dx: 16, dy: 12 },
];

const mobilePlayerIndexes = [0, 1, 4, 6, 9];

const passes = [
  { d: "M150 360 Q220 268 300 175", delay: 0 },
  { d: "M300 175 Q395 170 510 225", delay: 1.1 },
  { d: "M510 225 Q615 176 735 205", delay: 2.2 },
  { d: "M300 440 Q404 410 500 370", delay: 3.3 },
  { d: "M500 370 Q650 420 780 370", delay: 4.4 },
  { d: "M520 520 Q620 550 730 535", delay: 5.5 },
  { d: "M300 565 Q400 600 520 520", delay: 6.6 },
];

const particles = [
  [8, 18], [14, 64], [22, 35], [31, 82], [39, 13], [47, 56],
  [56, 28], [64, 76], [72, 17], [79, 49], [86, 71], [93, 31],
] as const;

const trajectoryData = [
  { label: "ODDS", value: "1.84", x: 310, y: 326, delay: 2.5 },
  { label: "WIN PROBABILITY", value: "68.4%", x: 570, y: 280, delay: 7.5 },
  { label: "AI RATING", value: "A+", x: 760, y: 430, delay: 12.5 },
];

function subscribeToMobile(callback: () => void) {
  const media = window.matchMedia("(max-width: 639px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getMobileSnapshot() {
  return window.matchMedia("(max-width: 639px)").matches;
}

export function FootballAITacticalBackground() {
  const reduceMotion = useReducedMotion();
  const isMobile = useSyncExternalStore(subscribeToMobile, getMobileSnapshot, () => true);
  const visiblePlayers = isMobile ? mobilePlayerIndexes.map((index) => players[index]) : players;
  const visiblePasses = isMobile ? passes.slice(0, 2) : passes;
  const ballDuration = isMobile ? 24 : 18;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#040a13]" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_28%_44%,rgba(30,64,175,0.14),transparent_42%),radial-gradient(circle_at_78%_55%,rgba(8,145,178,0.07),transparent_36%)]" />

      <svg
        className="absolute left-[5%] top-[34%] h-[35%] w-[90%] opacity-[0.075] sm:left-[21%] sm:top-[31%] sm:h-[41%] sm:w-[35%] sm:opacity-[0.2]"
        viewBox="0 0 1100 720"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id="field-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0d3156" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#06192e" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="field-edge" x1="0" x2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.3" />
            <stop offset="52%" stopColor="#7dd3fc" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id="pass-line" x1="0" x2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0" />
            <stop offset="50%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#67e8f9" stopOpacity="0" />
          </linearGradient>
          <filter id="field-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="football-glow" x="-250%" y="-250%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        <polygon points="135,55 900,55 1070,665 25,665" fill="url(#field-fill)" stroke="url(#field-edge)" strokeWidth="2.5" filter="url(#field-glow)" />
        <path d="M518 55 L535 665" stroke="#60a5fa" strokeOpacity="0.55" strokeWidth="1.5" />
        <ellipse cx="525" cy="360" rx="110" ry="94" fill="none" stroke="#60a5fa" strokeOpacity="0.55" strokeWidth="1.5" />
        <circle cx="525" cy="360" r="4" fill="#bae6fd" fillOpacity="0.8" />
        <path d="M135 55 L325 55 L341 186 L99 186 M900 55 L710 55 L694 186 L936 186" fill="none" stroke="#60a5fa" strokeOpacity="0.44" strokeWidth="1.5" />
        <path d="M25 665 L286 665 L303 525 L64 525 M1070 665 L810 665 L793 525 L1031 525" fill="none" stroke="#60a5fa" strokeOpacity="0.44" strokeWidth="1.5" />

        <motion.rect
          x="72"
          width="925"
          height="22"
          rx="11"
          fill="#38bdf8"
          fillOpacity="0.035"
          filter="url(#field-glow)"
          initial={{ y: 76 }}
          animate={reduceMotion ? undefined : { y: [76, 620, 76], opacity: [0, 0.55, 0] }}
          transition={{ duration: isMobile ? 20 : 15, repeat: Infinity, ease: "linear" }}
        />
        <motion.line
          x1="82"
          x2="988"
          stroke="#7dd3fc"
          strokeWidth="1.2"
          initial={{ y1: 82, y2: 82 }}
          animate={reduceMotion ? undefined : { y1: [82, 630, 82], y2: [82, 630, 82], opacity: [0, 0.42, 0] }}
          transition={{ duration: isMobile ? 20 : 15, repeat: Infinity, ease: "linear" }}
        />

        <motion.ellipse
          cx="525"
          cy="360"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2"
          initial={{ rx: 18, ry: 15, opacity: 0.7 }}
          animate={reduceMotion ? undefined : { rx: [18, 132], ry: [15, 112], opacity: [0.75, 0] }}
          transition={{ duration: 7, repeat: Infinity, ease: "easeOut" }}
        />
        <motion.path
          d="M525 266 A110 94 0 0 1 635 360"
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="3"
          strokeLinecap="round"
          filter="url(#field-glow)"
          animate={reduceMotion ? undefined : { rotate: 360 }}
          style={{ transformOrigin: "525px 360px" }}
          transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
        />

        {visiblePasses.map((pass) => (
          <Fragment key={pass.d}>
            <motion.path
              d={pass.d}
              fill="none"
              stroke="url(#pass-line)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeDasharray="7 8"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={reduceMotion ? { pathLength: 1, opacity: 0.25 } : {
                pathLength: [0, 1, 1],
                opacity: [0, 0.9, 0],
                strokeDashoffset: [0, -55],
              }}
              transition={{ duration: 7, delay: pass.delay * 1.4, repeat: Infinity, repeatDelay: 6, ease: "easeInOut" }}
            />
            <motion.path
              d={pass.d}
              fill="none"
              stroke="#bae6fd"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="1 24"
              initial={{ opacity: 0 }}
              animate={reduceMotion ? undefined : { strokeDashoffset: [0, -100], opacity: [0, 0.7, 0] }}
              transition={{ duration: 8.5, delay: pass.delay * 1.4 + 0.6, repeat: Infinity, repeatDelay: 5, ease: "linear" }}
            />
          </Fragment>
        ))}

        {visiblePlayers.map((player, index) => (
          <motion.g
            key={player.id}
            initial={{ x: player.x, y: player.y }}
            animate={reduceMotion ? undefined : {
              x: [player.x, player.x + player.dx, player.x - player.dx * 0.45, player.x],
              y: [player.y, player.y + player.dy, player.y - player.dy * 0.5, player.y],
            }}
            transition={{ duration: 14 + (index % 4) * 1.5, delay: index * 0.35, repeat: Infinity, ease: "easeInOut" }}
          >
            <motion.circle
              r="19"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1"
              animate={reduceMotion ? undefined : { r: [14, 22, 14], opacity: [0.5, 0.08, 0.5] }}
              transition={{ duration: 6, delay: index * 0.3, repeat: Infinity, ease: "easeInOut" }}
            />
            <motion.circle
              r="28"
              fill="none"
              stroke="#60a5fa"
              strokeWidth="0.7"
              animate={reduceMotion ? undefined : { r: [20, 34, 20], opacity: [0.22, 0, 0.22] }}
              transition={{ duration: 8, delay: index * 0.35, repeat: Infinity, ease: "easeInOut" }}
            />
            <circle r="9" fill="#0c4a6e" fillOpacity="0.9" stroke="#7dd3fc" strokeWidth="1.5" filter="url(#field-glow)" />
            <circle r="2.5" fill="#e0f2fe" />
            <text x="14" y="-12" fill="#bae6fd" fontSize="10" fontFamily="monospace" fontWeight="600">{player.id}</text>
          </motion.g>
        ))}

        <motion.path
          d="M150 360 C250 300 355 402 500 370 S680 210 780 370 S690 548 520 520"
          fill="none"
          stroke="#22d3ee"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.24"
          filter="url(#football-glow)"
          strokeDasharray="20 36"
          animate={reduceMotion ? undefined : { strokeDashoffset: [0, -224], opacity: [0.1, 0.36, 0.1] }}
          transition={{ duration: ballDuration, repeat: Infinity, ease: "linear" }}
        />

        {trajectoryData.slice(0, isMobile ? 1 : trajectoryData.length).map((item) => (
          <motion.g
            key={item.label}
            initial={{ opacity: 0.35 }}
            animate={reduceMotion ? { opacity: 0.55 } : { opacity: [0.15, 0.15, 0.9, 0.9, 0.15] }}
            transition={{ duration: ballDuration, delay: item.delay, repeat: Infinity, ease: "easeInOut", times: [0, 0.12, 0.2, 0.42, 0.56] }}
          >
            <motion.circle
              cx={item.x}
              cy={item.y}
              r="10"
              fill="#082f49"
              stroke="#7dd3fc"
              strokeWidth="1.5"
              animate={reduceMotion ? undefined : { r: [9, 15, 9], opacity: [0.65, 0.2, 0.65] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
            />
            <path d={`M${item.x + 13} ${item.y - 8} H${item.x + 48}`} stroke="#60a5fa" strokeOpacity="0.8" strokeWidth="1.5" />
            <text x={item.x + 54} y={item.y - 12} fill="#7dd3fc" fontSize="20" fontFamily="sans-serif" fontWeight="600">{item.label}</text>
            <text x={item.x + 54} y={item.y + 15} fill="#dbeafe" fontSize="26" fontFamily="monospace" fontWeight="700">{item.value}</text>
          </motion.g>
        ))}
        <motion.path
          d="M150 360 C250 300 355 402 500 370 S680 210 780 370 S690 548 520 520"
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeDasharray="4 12"
          animate={reduceMotion ? undefined : { strokeDashoffset: [0, -160] }}
          transition={{ duration: ballDuration, repeat: Infinity, ease: "linear" }}
        />

        <motion.g
          initial={{ x: 150, y: 360 }}
          animate={reduceMotion ? undefined : {
            x: [150, 250, 365, 500, 640, 780, 690, 520, 150],
            y: [360, 315, 395, 370, 275, 370, 500, 520, 360],
          }}
          transition={{ duration: ballDuration, repeat: Infinity, ease: "linear", times: [0, 0.11, 0.24, 0.37, 0.52, 0.65, 0.78, 0.9, 1] }}
        >
          <circle r="22" fill="#38bdf8" fillOpacity="0.12" filter="url(#football-glow)" />
          <circle r="9" fill="#eff6ff" stroke="#60a5fa" strokeWidth="1.5" />
          <path d="M0 -4 L4 -1 L2.5 4 L-2.5 4 L-4 -1 Z" fill="#1d4ed8" />
        </motion.g>
      </svg>

      <div className="absolute inset-0 opacity-65">
        {particles.slice(0, isMobile ? 5 : particles.length).map(([left, top], index) => (
          <motion.span
            key={`${left}-${top}`}
            className="absolute h-1 w-1 rounded-full bg-sky-300/50 shadow-[0_0_9px_rgba(56,189,248,0.6)]"
            style={{ left: `${left}%`, top: `${top}%` }}
            animate={reduceMotion ? undefined : { y: [0, -18, 0], opacity: [0.12, 0.7, 0.12] }}
            transition={{ duration: 11 + (index % 4), delay: index * 0.8, repeat: Infinity, ease: "easeInOut" }}
          />
        ))}
      </div>

      <div className="absolute inset-0 bg-gradient-to-r from-[#040a13]/5 via-[#040a13]/18 to-[#040a13]/72 sm:to-[#040a13]/52" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#040a13]/5 via-transparent to-[#040a13]/62" />
    </div>
  );
}

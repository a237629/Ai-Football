const nodes = [
  [8, 16], [22, 31], [38, 12], [55, 27], [73, 14], [90, 34],
  [13, 66], [31, 78], [49, 58], [68, 73], [84, 61], [95, 82],
];

export function TerminalBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      <div className="terminal-aurora absolute inset-0" />
      <div className="terminal-grid absolute -inset-[80px] opacity-50" />
      <svg className="absolute inset-0 h-full w-full opacity-[0.12]" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M8 16 L22 31 L38 12 L55 27 L73 14 L90 34 M13 66 L31 78 L49 58 L68 73 L84 61 L95 82 M22 31 L31 78 M55 27 L49 58 M90 34 L84 61" fill="none" stroke="url(#network)" strokeWidth="0.12" strokeDasharray="1.2 1.8" />
        <defs><linearGradient id="network"><stop stopColor="#38bdf8" /><stop offset="1" stopColor="#2dd4bf" /></linearGradient></defs>
        {nodes.map(([x, y], index) => <circle key={index} cx={x} cy={y} r="0.28" fill={index % 3 ? "#38bdf8" : "#2dd4bf"} className="terminal-node" style={{ animationDelay: `${index * 0.4}s` }} />)}
      </svg>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_25%,rgba(2,6,23,0.55)_100%)]" />
    </div>
  );
}

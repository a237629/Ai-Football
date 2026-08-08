"use client";

import { useEffect, useState } from "react";
import { animate, useMotionValue, useMotionValueEvent } from "framer-motion";

type AnimatedMetricProps = {
  value: number | "AI";
  suffix?: string;
};

export function AnimatedMetric({ value, suffix = "" }: AnimatedMetricProps) {
  const progress = useMotionValue(0);
  const [displayValue, setDisplayValue] = useState(0);

  useMotionValueEvent(progress, "change", (latest) => {
    setDisplayValue(Math.round(latest));
  });

  useEffect(() => {
    if (typeof value !== "number") return;

    const controls = animate(progress, value, {
      duration: 1.35,
      delay: 0.35,
      ease: [0.22, 1, 0.36, 1],
    });
    const finalValueFallback = window.setTimeout(() => setDisplayValue(value), 1_750);

    return () => {
      controls.stop();
      window.clearTimeout(finalValueFallback);
    };
  }, [progress, value]);

  if (value === "AI") {
    return <span>AI</span>;
  }

  return <span>{displayValue}{suffix}</span>;
}

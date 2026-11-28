import { useState, useEffect, useRef } from "react";
import gsap from "gsap";

/**
 * Hook đếm số tăng dần siêu mượt bằng GSAP Tween (mặc định 0.8s, ease: "power2.out").
 * Tự động cập nhật mượt mà khi target thay đổi; tôn trọng prefers-reduced-motion.
 */
export const useCountUp = (target: number, durationSec = 0.8): number => {
  const [animatedValue, setAnimatedValue] = useState(target);
  const valRef = useRef({ val: 0 });
  const isFirstRun = useRef(true);

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shouldSkip = prefersReducedMotion || !Number.isFinite(target) || target <= 0;

  useEffect(() => {
    if (shouldSkip) {
      valRef.current.val = target;
      return;
    }

    const startVal = isFirstRun.current ? 0 : valRef.current.val;
    isFirstRun.current = false;
    valRef.current.val = startVal;

    const tween = gsap.to(valRef.current, {
      val: target,
      duration: durationSec,
      ease: "power2.out",
      onUpdate: () => {
        setAnimatedValue(Math.round(valRef.current.val));
      },
      onComplete: () => {
        setAnimatedValue(target);
      },
    });

    return () => {
      tween.kill();
    };
  }, [target, durationSec, shouldSkip]);

  return shouldSkip ? target : animatedValue;
};

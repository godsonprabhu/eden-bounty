"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type RevealProps = React.HTMLAttributes<HTMLDivElement> & {
  delay?: number;
};

type RevealState = "idle" | "hidden" | "visible";

/**
 * Progressive-enhancement viewport reveal:
 * - Renders visible by default (SSR, no-JS, failed hydration, reduced motion).
 * - Only hides and animates below-the-fold elements once client-side
 *   IntersectionObserver is ready.
 */
export function Reveal({ delay = 0, className, children, style, ...rest }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<RevealState>("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) {
      return;
    }

    // Keep elements already in or above the viewport visible without a hide/reveal flash.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      return;
    }

    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            setState("visible");
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.01 }
    );

    const onMotionChange = () => {
      if (motionQuery.matches) {
        cancelled = true;
        setState("visible");
        observer.disconnect();
      }
    };

    motionQuery.addEventListener("change", onMotionChange);
    const rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      setState("hidden");
      observer.observe(el);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      motionQuery.removeEventListener("change", onMotionChange);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        state === "visible" && "transition-[opacity,transform] duration-700 ease-[var(--ease-tide)]",
        state === "hidden" ? "translate-y-5 opacity-0" : "translate-y-0 opacity-100",
        className
      )}
      style={{
        ...(state === "visible" && delay ? { transitionDelay: `${Math.round(delay * 1000)}ms` } : undefined),
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

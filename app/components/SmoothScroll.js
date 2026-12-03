"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

// Scroll suave en todo el sitio. `anchors` hace que los enlaces "#Seccion" también se deslicen.
export default function SmoothScroll() {
  useEffect(() => {
    const lenis = new Lenis({ anchors: true });
    let frame;

    const raf = (time) => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, []);

  return null;
}

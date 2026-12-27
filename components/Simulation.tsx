"use client";

import { useEffect, useRef } from "react";
import { useOffice } from "@/lib/store";

/** Lance la boucle de simulation des agents (respecte la vitesse ×1/×2/×4) */
export default function Simulation() {
  const speed = useOffice((s) => s.speed);
  const idRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const start = () => {
      if (idRef.current) clearInterval(idRef.current);
      idRef.current = setInterval(() => {
        useOffice.getState().tick();
      }, 1000 / speed);
    };
    start();
    return () => {
      if (idRef.current) clearInterval(idRef.current);
    };
  }, [speed]);

  return null;
}

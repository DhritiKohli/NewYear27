"use client";

import { useEffect, useState, type CSSProperties } from "react";

type StarStyle = CSSProperties & {
  "--start-x": string;
  "--start-y": string;
  "--end-x": string;
  "--end-y": string;
  "--rest-x": string;
  "--rest-y": string;
  "--size": string;
  "--duration": string;
  "--delay": string;
  "--brightness": string;
  "--dim-brightness": string;
  "--star-color": string;
};

type ShootingStyle = CSSProperties & {
  "--start-x": string;
  "--start-y": string;
  "--end-x": string;
  "--end-y": string;
  "--angle": string;
  "--duration": string;
};

function createStars() {
  let seed = 20270101;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  return Array.from({ length: 32 }, (_, index) => {
    const restX = random() * 100;
    const restY = random() * 100;
    const horizontalDrift = (8 + random() * 22) * (random() < 0.5 ? -1 : 1);
    const verticalDrift = (8 + random() * 18) * (random() < 0.5 ? -1 : 1);
    let startX: number;
    let startY: number;
    let endX: number;
    let endY: number;

    switch (index % 8) {
      case 0:
        [startX, startY, endX, endY] = [-7, restY, 107, restY];
        break;
      case 1:
        [startX, startY, endX, endY] = [107, restY, -7, restY];
        break;
      case 2:
        [startX, startY, endX, endY] = [restX, -7, restX, 107];
        break;
      case 3:
        [startX, startY, endX, endY] = [restX, 107, restX, -7];
        break;
      case 4:
        [startX, startY, endX, endY] = [
          -7,
          -7,
          107 + Math.abs(horizontalDrift),
          107 + verticalDrift,
        ];
        break;
      case 5:
        [startX, startY, endX, endY] = [
          107,
          107,
          -7 - Math.abs(horizontalDrift),
          -7 + verticalDrift,
        ];
        break;
      case 6:
        [startX, startY, endX, endY] = [
          -7,
          107,
          107 + Math.abs(horizontalDrift),
          -7 + verticalDrift,
        ];
        break;
      default:
        [startX, startY, endX, endY] = [
          107,
          -7,
          -7 - Math.abs(horizontalDrift),
          107 + verticalDrift,
        ];
    }

    const accent = index % 9 === 0;
    const brightness = 0.45 + random() * 0.45;
    const duration = accent
      ? 145 + random() * 55
      : [125 + random() * 60, 78 + random() * 48, 45 + random() * 38][index % 3];
    const style: StarStyle = {
      "--start-x": `${startX}vw`,
      "--start-y": `${startY}vh`,
      "--end-x": `${endX}vw`,
      "--end-y": `${endY}vh`,
      "--rest-x": `${restX}vw`,
      "--rest-y": `${restY}vh`,
      "--size": `${accent ? 9 + random() * 4 : 1.5 + random() * 2}px`,
      "--duration": `${duration}s`,
      "--delay": `-${random() * duration}s`,
      "--brightness": `${brightness}`,
      "--dim-brightness": `${brightness * (index % 3 === 0 ? 0.55 : 0.82)}`,
      "--star-color": random() < 0.72 ? "#D8B879" : "#F7F1E7",
    };

    return {
      id: index,
      accent,
      style,
    };
  });
}

const stars = createStars();

export function Starfield() {
  const [shootingStar, setShootingStar] = useState<{
    id: number;
    style: ShootingStyle;
  } | null>(null);

  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let scheduleTimer: number | undefined;
    let finishTimer: number | undefined;
    let nextId = 0;

    function scheduleShootingStar() {
      if (motionPreference.matches) return;

      scheduleTimer = window.setTimeout(() => {
        if (motionPreference.matches) return;

        const movingRight = Math.random() < 0.5;
        const startX = movingRight
          ? -14 + Math.random() * 20
          : 114 - Math.random() * 20;
        const startY = 2 + Math.random() * 5;
        const distance = 45 + Math.random() * 25;
        const duration = 1.1 + Math.random() * 0.8;
        const endY = startY + 2 + Math.random() * 4;

        setShootingStar({
          id: nextId++,
          style: {
            "--start-x": `${startX}vw`,
            "--start-y": `${startY}vh`,
            "--end-x": `${startX + (movingRight ? distance : -distance)}vw`,
            "--end-y": `${endY}vh`,
            "--angle": movingRight ? "8deg" : "172deg",
            "--duration": `${duration}s`,
          },
        });

        finishTimer = window.setTimeout(() => {
          setShootingStar(null);
          scheduleShootingStar();
        }, duration * 1000);
      }, 12000 + Math.random() * 24000);
    }

    function onMotionPreferenceChange() {
      if (scheduleTimer !== undefined) window.clearTimeout(scheduleTimer);
      if (finishTimer !== undefined) window.clearTimeout(finishTimer);
      setShootingStar(null);
      scheduleShootingStar();
    }

    motionPreference.addEventListener("change", onMotionPreferenceChange);
    scheduleShootingStar();
    return () => {
      motionPreference.removeEventListener("change", onMotionPreferenceChange);
      if (scheduleTimer !== undefined) window.clearTimeout(scheduleTimer);
      if (finishTimer !== undefined) window.clearTimeout(finishTimer);
    };
  }, []);

  return (
    <div aria-hidden="true" className="starfield">
      {stars.map(({ id, accent, style }) => (
        <span
          className={`starfield-star${accent ? " starfield-star--accent" : ""}`}
          key={id}
          style={style}
        />
      ))}
      {shootingStar ? (
        <span
          className="shooting-star"
          key={shootingStar.id}
          style={shootingStar.style}
        />
      ) : null}
    </div>
  );
}

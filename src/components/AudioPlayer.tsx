"use client";

import { useEffect, useRef, useState } from "react";

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

export function AudioPlayer({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    const updateTime = () => setCurrent(element.currentTime);
    const updateDuration = () => setDuration(element.duration);
    const end = () => setPlaying(false);
    const fail = () => {
      setFailed(true);
      setPlaying(false);
    };
    element.addEventListener("timeupdate", updateTime);
    element.addEventListener("loadedmetadata", updateDuration);
    element.addEventListener("durationchange", updateDuration);
    element.addEventListener("ended", end);
    element.addEventListener("error", fail);
    element.volume = volume;
    return () => {
      element.removeEventListener("timeupdate", updateTime);
      element.removeEventListener("loadedmetadata", updateDuration);
      element.removeEventListener("durationchange", updateDuration);
      element.removeEventListener("ended", end);
      element.removeEventListener("error", fail);
    };
  }, [src, volume]);

  async function togglePlayback() {
    const element = audio.current;
    if (!element) return;
    setFailed(false);
    if (element.ended || (element.duration && element.currentTime >= element.duration)) {
      element.currentTime = 0;
    }
    if (element.paused) {
      try {
        await element.play();
        setPlaying(true);
      } catch {
        setFailed(true);
        setPlaying(false);
      }
    } else {
      element.pause();
      setPlaying(false);
    }
  }

  function seek(value: string) {
    const element = audio.current;
    if (!element || !duration) return;
    const nextTime = (Number(value) / 1000) * duration;
    element.currentTime = nextTime;
    setCurrent(nextTime);
  }

  function changeVolume(value: string) {
    const nextVolume = Number(value) / 100;
    setVolume(nextVolume);
    if (audio.current) audio.current.volume = nextVolume;
  }

  return (
    <section className="audio-section" aria-label="Audio message">
      <h2>There&apos;s something I&apos;d like you to hear...</h2>
      <p>A little message, just for you.</p>
      <audio ref={audio} preload="metadata" src={src} />
      {failed ? (
        <p className="form-message" role="status">
          This recording couldn&apos;t be loaded. Please try again in a moment.
        </p>
      ) : null}
      <div className="audio-controls">
        <button
          aria-label={playing ? "Pause recording" : "Play recording"}
          className="audio-play"
          onClick={togglePlayback}
          type="button"
        >
          {playing ? "Ⅱ" : "▶"}
        </button>
        <input
          aria-label="Audio progress"
          className="audio-progress"
          max={1000}
          min={0}
          onChange={(event) => seek(event.target.value)}
          type="range"
          value={duration ? Math.round((current / duration) * 1000) : 0}
        />
        <span className="audio-time">
          {formatTime(current)} / {formatTime(duration)}
        </span>
      </div>
      <label className="field-label" style={{ marginTop: 14 }}>
        Volume
        <input
          aria-label="Volume"
          className="volume-control"
          max={100}
          min={0}
          onChange={(event) => changeVolume(event.target.value)}
          type="range"
          value={Math.round(volume * 100)}
        />
      </label>
      <div aria-hidden="true" className={`waveform${playing ? " playing" : ""}`}>
        {Array.from({ length: 29 }, (_, index) => (
          <span key={index} />
        ))}
      </div>
    </section>
  );
}

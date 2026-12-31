"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";

type Recipient = {
  id: string;
  firstName: string;
  lastName: string;
  year: number;
};

type Letter = {
  content: string;
  signature: string;
  audioUrl: string | null;
  year: number;
};

export default function LetterExperience() {
  const { id } = useParams<{ id: string }>();
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("new-year-letter-recipient");
      const parsed = saved ? (JSON.parse(saved) as Recipient) : null;
      // Restore the identity submitted on the previous screen after client hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (parsed?.id === id && parsed.firstName && parsed.lastName) setRecipient(parsed);
    } catch {
      setRecipient(null);
    }
  }, [id]);

  async function openEnvelope() {
    if (!recipient || opening) return;
    setOpening(true);
    setError("");

    try {
      const response = await fetch(`/api/letters/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: recipient.firstName,
          lastName: recipient.lastName,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "This letter could not be opened.");
      window.setTimeout(() => {
        setLetter(result as Letter);
        setOpening(false);
      }, 820);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "This letter could not be opened.",
      );
      setOpening(false);
    }
  }

  if (!recipient) {
    return (
      <main className="page-shell">
        <section className="content">
          <p className="envelope-intro">This letter has found its way home.</p>
          <Link className="text-link" href="/">
            Return home to find your letter
          </Link>
        </section>
      </main>
    );
  }

  if (letter) {
    return (
      <main className="page-shell">
        <article className="content">
          <p className="eyebrow">A letter to start your 2027</p>
          <section className="letter-paper" aria-label="Your New Year's letter">
            <p className="letter-greeting">To {recipient.firstName},</p>
            {letter.content.split(/\n\s*\n/u).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            {letter.signature ? <p className="letter-signature">{letter.signature}</p> : null}
          </section>
          {letter.audioUrl ? <AudioPlayer src={letter.audioUrl} /> : null}
          <p className="closing-note">
            Here&apos;s to everything {letter.year} has in store for you, {recipient.firstName}.
            <br />
            Happy New Year {letter.year}!
          </p>
          <Link className="gold-button" href="/">
            Return Home
          </Link>
        </article>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <section className="content" aria-labelledby="envelope-title">
        <p className="eyebrow">A little something to start your 2027...</p>
        <h1 className="envelope-intro" id="envelope-title">
          Your year deserves a beautiful beginning.
        </h1>
        <div className={`envelope${opening ? " open" : ""}`} aria-hidden="true">
          <div className="envelope-back" />
          <div className="recipient">{recipient.firstName}</div>
          <div className="envelope-front" />
          <div className="envelope-flap" />
          <div className="seal">✦</div>
        </div>
        <p className="subtitle">Some things are better opened slowly.</p>
        <button
          className="gold-button"
          disabled={opening}
          onClick={openEnvelope}
          type="button"
        >
          {opening ? "Opening your letter…" : "Open Your Letter"}
        </button>
        <p className="form-message" aria-live="polite">
          {error}
        </p>
      </section>
    </main>
  );
}

"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";

type Recipient = {
  id: string;
  firstName: string;
  lastName: string;
  year: number;
  securityEnabled: boolean;
  securityQuestion: string | null;
};

type Letter = {
  id: string;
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
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [verifiedForId, setVerifiedForId] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLetter(null);
    setVerifiedForId(null);
    setSecurityAnswer("");
    setError("");
    setOpening(false);
    setVerifying(false);
    try {
      const saved = sessionStorage.getItem("new-year-letter-recipient");
      const parsed = saved ? (JSON.parse(saved) as Recipient) : null;
      // Restore the identity submitted on the previous screen after client hydration.
      if (
        parsed?.id === id &&
        parsed.firstName &&
        parsed.lastName &&
        typeof parsed.securityEnabled === "boolean"
      ) {
        setRecipient(parsed);
      } else {
        setRecipient(null);
      }
    } catch {
      setRecipient(null);
    }
  }, [id]);

  async function verifyAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recipient || recipient.id !== id || !securityAnswer.trim() || verifying) return;
    setVerifying(true);
    setError("");

    try {
      const response = await fetch(`/api/letters/${encodeURIComponent(id)}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          firstName: recipient.firstName,
          lastName: recipient.lastName,
          answer: securityAnswer,
        }),
      });
      const result = await response.json();
      if (!response.ok || result.verified !== true) {
        throw new Error(result.error ?? "Your answer could not be checked.");
      }
      setVerifiedForId(id);
      setSecurityAnswer("");
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "Your answer could not be checked.",
      );
    } finally {
      setVerifying(false);
    }
  }

  async function openEnvelope() {
    if (!recipient || recipient.id !== id || opening) return;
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
      if (response.status === 403) {
        setVerifiedForId((currentId) => (currentId === id ? null : currentId));
        setError("");
        setOpening(false);
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "This letter could not be opened.");
      window.setTimeout(() => {
        setLetter({ ...result, id });
        setOpening(false);
      }, 820);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "This letter could not be opened.",
      );
      setOpening(false);
    }
  }

  if (!recipient || recipient.id !== id) {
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

  if (recipient.securityEnabled && verifiedForId !== id) {
    return (
      <main className="page-shell">
        <section className="content" aria-labelledby="security-title">
          <p className="eyebrow">One small question before your letter...</p>
          <h1 className="envelope-intro" id="security-title">
            Your letter is waiting
          </h1>
          <p className="subtitle">{recipient.securityQuestion}</p>
          <form className="name-form" onSubmit={verifyAnswer}>
            <label className="field-label">
              Your answer
              <input
                autoComplete="off"
                className="text-field"
                disabled={verifying || !recipient.securityQuestion}
                onChange={(event) => setSecurityAnswer(event.target.value)}
                required
                type="text"
                value={securityAnswer}
              />
            </label>
            <button
              className="gold-button"
              disabled={verifying || !recipient.securityQuestion}
              type="submit"
            >
              {verifying ? "Checking your answer…" : "Unlock My Letter"}
            </button>
            <p className="form-message" aria-live="polite">
              {error}
            </p>
          </form>
        </section>
      </main>
    );
  }

  if (letter?.id === id) {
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

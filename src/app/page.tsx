"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Starfield } from "@/components/Starfield";
import { displayName } from "@/lib/name";

export default function Home() {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [year, setYear] = useState(2027);

  useEffect(() => {
    void fetch("/api/year")
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (Number.isInteger(result?.year) && result.year >= 2027) setYear(result.year);
      })
      .catch(() => undefined);
  }, []);

  async function openLetter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const first = firstName.trim().replace(/\s+/gu, " ");
    const last = lastName.trim().replace(/\s+/gu, " ");
    if (!first || !last) {
      setMessage("Please enter both your first and last name.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch("/api/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: first, lastName: last }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Your letter could not be found.");

      sessionStorage.setItem(
        "new-year-letter-recipient",
        JSON.stringify({
          id: result.id,
          firstName: displayName(first),
          lastName: displayName(last),
          year: result.year,
          securityEnabled: result.securityEnabled === true,
          securityQuestion:
            typeof result.securityQuestion === "string" ? result.securityQuestion : null,
        }),
      );
      router.push(`/letter/${encodeURIComponent(result.id)}`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Something went wrong. Please try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell landing-page">
      <Starfield />
      <section className="content" aria-labelledby="home-title">
        <div className="year-mark">{year}</div>
        <p className="eyebrow">A little note to start your 2027</p>
        <h1 className="hero-title" id="home-title">
          A New Year.
          <br />
          A New Letter.
          <br />
          <em>Just for You.</em>
        </h1>
        <p className="subtitle">2027 is here, and there&apos;s a little something waiting for you...</p>
        <form className="name-form" onSubmit={openLetter}>
          <div className="name-fields">
            <label className="field-label">
              First name
              <input
                className="text-field"
                autoComplete="given-name"
                maxLength={80}
                placeholder="Your first name"
                required
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
              />
            </label>
            <label className="field-label">
              Last name
              <input
                className="text-field"
                autoComplete="family-name"
                maxLength={80}
                placeholder="Your last name"
                required
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
              />
            </label>
          </div>
          <button className="gold-button" disabled={submitting} type="submit">
            {submitting ? "Finding your letter…" : "Open Your Letter"}
          </button>
          <p className="form-message" aria-live="polite">
            {message}
          </p>
        </form>
      </section>
      <footer className="site-footer">
        Made with love, for the people who make every year special.
        <span aria-hidden="true"> · </span>
        <Link className="text-link" href="/admin">
          Admin
        </Link>
        <span aria-hidden="true"> · </span>
        © 2027 Dhriti Kohli. All rights reserved.
      </footer>
    </main>
  );
}

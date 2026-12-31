"use client";

import Link from "next/link";
import { AudioPlayer } from "@/components/AudioPlayer";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";

type AdminLetter = {
  id: string;
  first_name: string;
  last_name: string;
  content: string;
  signature: string;
  audio_url: string | null;
  published: boolean;
  security_enabled: boolean;
  security_question: string;
  security_answer_configured: boolean;
};

type GeneralLetter = {
  id: string;
  content: string;
  signature: string;
  audio_url: string | null;
};

type Editor = Omit<AdminLetter, "id" | "audio_url"> & {
  id?: string;
  audio_url?: string | null;
  security_answer?: string;
};

type AdminData = {
  letters: AdminLetter[];
  count: number;
  page: number;
  general: GeneralLetter;
  generalAudioUrl: string | null;
  year: number;
};

const fieldClass = "text-field";

export default function AdminPage() {
  const [configured, setConfigured] = useState(true);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [data, setData] = useState<AdminData | null>(null);
  const [current, setCurrent] = useState<Editor | null>(null);
  const [generalContent, setGeneralContent] = useState("");
  const [generalSignature, setGeneralSignature] = useState("");
  const [year, setYear] = useState("2027");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [letterAudio, setLetterAudio] = useState<File | null>(null);
  const [generalAudio, setGeneralAudio] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewGeneral, setPreviewGeneral] = useState(false);

  async function authorizedFetch(path: string, init: RequestInit = {}) {
    const response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...init.headers,
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
    return result;
  }

  async function loadLetters(nextPage = page, query = search) {
    if (!authenticated) return;
    const params = new URLSearchParams({ page: String(nextPage) });
    if (query.trim()) params.set("q", query.trim());
    const result = (await authorizedFetch(`/api/admin/letters?${params}`)) as AdminData;
    setData(result);
    setGeneralContent(result.general.content);
    setGeneralSignature(result.general.signature);
    setYear(String(result.year));
    if (current?.id) {
      const match = result.letters.find((letter) => letter.id === current.id);
      if (match) setCurrent(match);
    } else if (result.letters[0]) {
      setCurrent(result.letters[0]);
      setPreview(false);
    }
    return result;
  }

  useEffect(() => {
    void fetch("/api/admin/session")
      .then(async (response) => {
        if (!response.ok) throw new Error("Administrator sign-in could not be checked.");
        return response.json();
      })
      .then((result: { configured: boolean; authenticated: boolean }) => {
        setConfigured(result.configured);
        setAuthenticated(result.authenticated);
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "Administrator sign-in could not be checked.");
      })
      .finally(() => setSessionChecked(true));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    // Load remote data only after an authenticated session is available.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLetters().catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : "Administrator access is required.");
    });
    // The selected letter is intentionally preserved while paging and searching.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await authorizedFetch("/api/admin/session", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAuthenticated(true);
      setPassword("");
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/admin/session", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Sign-out could not be completed.");
      setAuthenticated(false);
      setData(null);
      setCurrent(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-out could not be completed.");
    }
  }

  function startNewLetter() {
    setCurrent({
      first_name: "",
      last_name: "",
      content: "",
      signature: "",
      published: true,
      security_enabled: true,
      security_question: "",
      security_answer_configured: false,
      security_answer: "",
    });
    setLetterAudio(null);
    setPreview(false);
    setMessage("");
  }

  async function uploadAudio(id: string, file: File, general: boolean) {
    const form = new FormData();
    form.set("id", id);
    form.set("general", String(general));
    form.set("file", file);
    await authorizedFetch("/api/admin/audio", { method: "POST", body: form });
  }

  async function savePersonalLetter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current) return;
    setBusy(true);
    setMessage("");
    try {
      const result = current.id
        ? await authorizedFetch("/api/admin/letters", {
            method: "PATCH",
            body: JSON.stringify(current),
          })
        : await authorizedFetch("/api/admin/letters", {
            method: "POST",
            body: JSON.stringify(current),
          });
      const id = current.id ?? result.letter.id;
      if (letterAudio) await uploadAudio(id, letterAudio, false);
      setLetterAudio(null);
      setMessage("Your letter has been saved.");
      const refreshed = await loadLetters(page, search);
      const savedLetter =
        refreshed?.letters.find((letter) => letter.id === id) ?? result.letter;
      setCurrent({
        ...current,
        ...savedLetter,
        id,
        security_answer: "",
        audio_url: letterAudio ? "uploaded" : savedLetter?.audio_url ?? current.audio_url,
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The letter could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function saveGeneralLetter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setBusy(true);
    setMessage("");
    try {
      await authorizedFetch("/api/admin/letters", {
        method: "PUT",
        body: JSON.stringify({
          content: generalContent,
          signature: generalSignature,
          year: Number(year),
        }),
      });
      if (generalAudio) await uploadAudio(data.general.id, generalAudio, true);
      setGeneralAudio(null);
      setMessage("The general letter and year have been saved.");
      await loadLetters(page, search);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The general letter could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function removeAudio(id: string, general: boolean) {
    if (!window.confirm("Remove this recording?")) return;
    setBusy(true);
    try {
      await authorizedFetch("/api/admin/audio", {
        method: "DELETE",
        body: JSON.stringify({ id, general }),
      });
      setMessage("The recording has been removed.");
      await loadLetters(page, search);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The recording could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteLetter() {
    if (!current?.id || !window.confirm(`Permanently delete the letter for ${current.first_name}?`)) {
      return;
    }
    setBusy(true);
    try {
      await authorizedFetch("/api/admin/letters", {
        method: "DELETE",
        body: JSON.stringify({ id: current.id }),
      });
      setMessage("The letter has been deleted.");
      setCurrent(null);
      setPreview(false);
      await loadLetters(page, search);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The letter could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  function updateFile(event: ChangeEvent<HTMLInputElement>, general: boolean) {
    const file = event.target.files?.[0] ?? null;
    if (general) setGeneralAudio(file);
    else setLetterAudio(file);
  }

  if (!sessionChecked) {
    return (
      <main className="page-shell">
        <section className="content">
          <div className="year-mark">A Letter for the New Year</div>
          <p className="subtitle">Preparing the letter room…</p>
        </section>
      </main>
    );
  }

  if (!configured) {
    return (
      <main className="page-shell">
        <section className="content">
          <div className="year-mark">2027</div>
          <h1 className="admin-title">A letter needs a home.</h1>
          <p className="subtitle">
            Configure <code>MONGODB_URI</code>, <code>MONGODB_DB</code>, <code>ADMIN_EMAIL</code>,
            <code> ADMIN_PASSWORD</code>, and a random 32-byte <code>APP_SECRET</code> to connect the letter
            collection.
          </p>
          <Link className="text-link" href="/">
            Return home
          </Link>
        </section>
      </main>
    );
  }

  if (!authenticated || !data) {
    return (
      <main className="page-shell">
        <section className="content">
          <div className="year-mark">A Letter for the New Year</div>
          <h1 className="admin-title">Administrator sign in</h1>
          <p className="subtitle">A quiet place to care for every letter.</p>
          <form className="name-form" onSubmit={signIn}>
            <label className="field-label">
              Email
              <input
                autoComplete="username"
                className={fieldClass}
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            <label className="field-label">
              Password
              <input
                autoComplete="current-password"
                className={fieldClass}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            <button className="gold-button" disabled={busy} type="submit">
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <p className="form-message" aria-live="polite">
              {message}
            </p>
          </form>
          <Link className="text-link" href="/">
            Return home
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <section className="admin-shell">
        <header className="admin-heading">
          <div>
            <p className="eyebrow">A quiet place for every letter</p>
            <h1 className="admin-title">The letter room</h1>
          </div>
          <button className="quiet-button" onClick={signOut} type="button">
            Sign out
          </button>
        </header>
        {message ? (
          <p className="form-message" aria-live="polite" style={{ textAlign: "left" }}>
            {message}
          </p>
        ) : null}
        <div className="admin-grid">
          <aside className="panel">
            <h2>Letters</h2>
            <label className="field-label">
              Search a name
              <input
                className={fieldClass}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                  void loadLetters(0, event.target.value).catch((error: unknown) =>
                    setMessage(error instanceof Error ? error.message : "Search failed."),
                  );
                }}
                placeholder="First or last name"
                value={search}
              />
            </label>
            <div className="letter-list">
              {data.letters.map((letter) => (
                <button
                  aria-current={letter.id === current?.id}
                  key={letter.id}
                  onClick={() => {
                    setCurrent(letter);
                    setLetterAudio(null);
                    setPreview(false);
                  }}
                  type="button"
                >
                  {letter.first_name} {letter.last_name}
                  {!letter.published ? <span className="small-note"> · Draft</span> : null}
                </button>
              ))}
              {data.letters.length === 0 ? <p className="small-note">No letters to show.</p> : null}
            </div>
            {!search ? (
              <div className="center-actions">
                <button
                  className="quiet-button"
                  disabled={page === 0}
                  onClick={() => {
                    const nextPage = page - 1;
                    setPage(nextPage);
                    void loadLetters(nextPage);
                  }}
                  type="button"
                >
                  Previous
                </button>
                <span className="small-note">
                  {data.count === 0 ? 0 : page * 50 + 1}–
                  {Math.min((page + 1) * 50, data.count)} of {data.count}
                </span>
                <button
                  className="quiet-button"
                  disabled={(page + 1) * 50 >= data.count}
                  onClick={() => {
                    const nextPage = page + 1;
                    setPage(nextPage);
                    void loadLetters(nextPage);
                  }}
                  type="button"
                >
                  Next
                </button>
              </div>
            ) : null}
            <button
              className="gold-button"
              onClick={startNewLetter}
              style={{ width: "100%", marginTop: 18 }}
              type="button"
            >
              Add a letter
            </button>
            <hr className="admin-divider" />
            <h2>The universal letter</h2>
            <p className="small-note">
              This note is ready for anyone. Use <code>{"{{year}}"}</code> where the year should appear.
            </p>
            <form className="stack-form" onSubmit={saveGeneralLetter}>
              <label className="field-label">
                Letter
                <textarea
                  className="text-area"
                  maxLength={20000}
                  onChange={(event) => setGeneralContent(event.target.value)}
                  required
                  value={generalContent}
                />
              </label>
              <label className="field-label">
                Signature
                <input
                  className={fieldClass}
                  maxLength={200}
                  onChange={(event) => setGeneralSignature(event.target.value)}
                  value={generalSignature}
                />
              </label>
              <label className="field-label">
                Display year
                <input
                  className={fieldClass}
                  max={9999}
                  min={2027}
                  onChange={(event) => setYear(event.target.value)}
                  required
                  type="number"
                  value={year}
                />
              </label>
              <label className="field-label">
                Replace audio recording
                <input
                  accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
                  className="audio-upload"
                  onChange={(event) => updateFile(event, true)}
                  type="file"
                />
              </label>
              {generalAudio ? <p className="small-note">{generalAudio.name} is ready to upload.</p> : null}
              <button className="gold-button" disabled={busy} type="submit">
                Save general letter
              </button>
            </form>
            <button
              className="quiet-button"
              onClick={() => setPreviewGeneral(!previewGeneral)}
              style={{ marginTop: 14 }}
              type="button"
            >
              {previewGeneral ? "Close general preview" : "Preview general experience"}
            </button>
            {previewGeneral ? (
              <>
                <article className="letter-paper" style={{ marginTop: 20 }}>
                  <p className="letter-greeting">To your name,</p>
                  {generalContent.split(/\n\s*\n/u).map((paragraph, index) => (
                    <p key={index}>{paragraph.replaceAll("{{year}}", year)}</p>
                  ))}
                  {generalSignature ? (
                    <p className="letter-signature">{generalSignature}</p>
                  ) : null}
                </article>
                {data.generalAudioUrl ? <AudioPlayer src={data.generalAudioUrl} /> : null}
                <p className="closing-note">
                  Here&apos;s to everything {year} has in store for you.
                  <br />
                  Happy New Year {year}!
                </p>
              </>
            ) : null}
            {data.general.audio_url ? (
              <button
                className="quiet-button"
                disabled={busy}
                onClick={() => void removeAudio(data.general.id, true)}
                style={{ marginTop: 12 }}
                type="button"
              >
                Remove general recording
              </button>
            ) : (
              <p className="small-note">No general recording is uploaded.</p>
            )}
          </aside>
          <section className="panel">
            <h2>{current?.id ? "Edit letter" : "Write a letter"}</h2>
            {current ? (
              <>
                <form className="stack-form" onSubmit={savePersonalLetter}>
                  <div className="name-fields">
                    <label className="field-label">
                      First name
                      <input
                        className={fieldClass}
                        maxLength={80}
                        onChange={(event) =>
                          setCurrent({ ...current, first_name: event.target.value })
                        }
                        required
                        value={current.first_name}
                      />
                    </label>
                    <label className="field-label">
                      Last name
                      <input
                        className={fieldClass}
                        maxLength={80}
                        onChange={(event) =>
                          setCurrent({ ...current, last_name: event.target.value })
                        }
                        required
                        value={current.last_name}
                      />
                    </label>
                  </div>
                  <label className="field-label">
                    Letter
                    <textarea
                      className="text-area"
                      maxLength={20000}
                      onChange={(event) =>
                        setCurrent({ ...current, content: event.target.value })
                      }
                      placeholder={"Write a note from the heart.\n\nA new paragraph starts here."}
                      required
                      value={current.content}
                    />
                  </label>
                  <label className="field-label">
                    Signature
                    <input
                      className={fieldClass}
                      maxLength={200}
                      onChange={(event) =>
                        setCurrent({ ...current, signature: event.target.value })
                      }
                      value={current.signature}
                    />
                  </label>
                  <label
                    className="field-label"
                    style={{ display: "flex", alignItems: "center" }}
                  >
                    <input
                      checked={current.security_enabled}
                      onChange={(event) =>
                        setCurrent({ ...current, security_enabled: event.target.checked })
                      }
                      type="checkbox"
                    />
                    Require a security question before opening
                  </label>
                  <label className="field-label">
                    Security question
                    <input
                      className={fieldClass}
                      disabled={!current.security_enabled}
                      maxLength={300}
                      onChange={(event) =>
                        setCurrent({ ...current, security_question: event.target.value })
                      }
                      required={current.security_enabled}
                      value={current.security_question}
                    />
                  </label>
                  <label className="field-label">
                    Security answer
                    <input
                      autoComplete="off"
                      className={fieldClass}
                      disabled={!current.security_enabled}
                      maxLength={200}
                      onChange={(event) =>
                        setCurrent({ ...current, security_answer: event.target.value })
                      }
                      placeholder={
                        current.security_answer_configured
                          ? "Leave blank to keep the saved answer"
                          : "Enter an answer"
                      }
                      required={
                        current.security_enabled && !current.security_answer_configured
                      }
                      type="password"
                      value={current.security_answer ?? ""}
                    />
                  </label>
                  <p className="small-note">
                    {current.security_answer_configured
                      ? "Leave the answer blank to keep it, or enter a new answer to replace it."
                      : "The answer is stored securely and is never shown to visitors."}
                  </p>
                  <label className="field-label">
                    Optional recording (MP3, WAV, or M4A; up to 20 MB)
                    <input
                      accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
                      className="audio-upload"
                      onChange={(event) => updateFile(event, false)}
                      type="file"
                    />
                  </label>
                  {letterAudio ? (
                    <p className="small-note">{letterAudio.name} is ready to upload.</p>
                  ) : null}
                  <label className="field-label" style={{ display: "flex", alignItems: "center" }}>
                    <input
                      checked={current.published}
                      onChange={(event) =>
                        setCurrent({ ...current, published: event.target.checked })
                      }
                      type="checkbox"
                    />
                    Published and ready to find
                  </label>
                  <button className="gold-button" disabled={busy} type="submit">
                    {busy ? "Saving…" : "Save letter"}
                  </button>
                </form>
                {current.id && current.audio_url ? (
                  <button
                    className="quiet-button"
                    disabled={busy}
                    onClick={() => void removeAudio(current.id!, false)}
                    style={{ marginTop: 14 }}
                    type="button"
                  >
                    Remove this recording
                  </button>
                ) : current.id ? (
                  <p className="small-note">No personal recording is uploaded yet.</p>
                ) : null}
                <div className="center-actions">
                  <button
                    className="quiet-button"
                    onClick={() => setPreview(!preview)}
                    type="button"
                  >
                    {preview ? "Close preview" : "Preview letter"}
                  </button>
                  {current.id ? (
                    <button
                      className="quiet-button"
                      disabled={busy}
                      onClick={() => void deleteLetter()}
                      type="button"
                    >
                      Delete letter
                    </button>
                  ) : null}
                </div>
                {preview ? (
                  <article className="letter-paper" style={{ marginTop: 20 }}>
                    <p className="letter-greeting">To {current.first_name || "your recipient"},</p>
                    {current.content.split(/\n\s*\n/u).map((paragraph, index) => (
                      <p key={index}>{paragraph.replaceAll("{{year}}", year)}</p>
                    ))}
                    {current.signature ? (
                      <p className="letter-signature">{current.signature}</p>
                    ) : null}
                  </article>
                ) : null}
              </>
            ) : (
              <p className="small-note">Choose a letter to edit, or start a new one.</p>
            )}
          </section>
        </div>
        <p className="site-footer">
          <Link className="text-link" href="/">
            Return to the New Year letter
          </Link>
        </p>
      </section>
    </main>
  );
}

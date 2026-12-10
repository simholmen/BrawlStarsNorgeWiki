"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { uploadImage } from "@/components/editor/uploadImage";
import { track } from "@/lib/analytics";
import { isEditor, useViewer } from "@/lib/useViewer";
import { formatEntries, parseEntries, type ShotEntry } from "@/lib/leaderboardHistory";
import { addLeaderboardShot, deleteLeaderboardShot, updateLeaderboardShot } from "./actions";

// Adding a leaderboard screenshot from a phone: pick it from the camera roll, set the date, done.

/** The longest side after shrinking: sharp on any screen, and a phone screenshot ends up ~300 kB. */
const MAX_SIDE = 2200;

/** Phone screenshots are big PNGs (often over the 5 MB limit): shrink and turn them into JPEG. */
async function shrink(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    return blob ? new File([blob], "skjermbilde.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file; // a format the browser can't draw: send it as it is, the upload checks it
  }
}

const today = () => new Date().toISOString().slice(0, 10);

export function ShotUploader() {
  const viewer = useViewer();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [label, setLabel] = useState("");
  const [caption, setCaption] = useState("");
  const [entries, setEntries] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  if (viewer.status === "loading") return null;
  if (!isEditor(viewer)) {
    return (
      <p className="shot-note">
        Bare redaktører kan legge til skjermbilder. Logg inn øverst til høyre, eller send bildet til en redaktør på
        Discord.
      </p>
    );
  }

  function pick(f: File | null) {
    setMessage(null);
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setMessage({ ok: false, text: "Velg et skjermbilde først." });
    if (!date) return setMessage({ ok: false, text: "Velg datoen bildet er fra." });
    setMessage(null);
    start(async () => {
      const uploaded = await uploadImage(await shrink(file));
      if (!uploaded.ok) return setMessage({ ok: false, text: uploaded.message });
      const r = await addLeaderboardShot({ date, label, caption, entries, image: uploaded.url });
      setMessage({ ok: r.ok, text: r.message });
      if (!r.ok) return;
      track("leaderboard_shot_added", { year: Number(date.slice(0, 4)) });
      pick(null);
      setDate("");
      setLabel("");
      setCaption("");
      setEntries("");
      if (input.current) input.current.value = "";
      router.refresh();
    });
  }

  return (
    <form className="shot-form" onSubmit={submit}>
      <label className="shot-pick">
        <input
          ref={input}
          type="file"
          accept="image/*"
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
          disabled={pending}
        />
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview of the picked file
          <img src={preview} alt="Valgt skjermbilde" />
        ) : (
          <span>📷 Velg skjermbilde</span>
        )}
      </label>
      {preview && (
        <button type="button" className="shot-link" onClick={() => input.current?.click()} disabled={pending}>
          Velg et annet bilde
        </button>
      )}

      <label className="shot-field">
        <span>Dato bildet er fra</span>
        <input type="date" value={date} min="2017-01-01" max={today()} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label className="shot-field">
        <span>
          Hva viser det? <i>(valgfritt)</i>
        </span>
        <input
          type="text"
          value={caption}
          maxLength={200}
          placeholder="F.eks. Lobb er nummer 1 med 62 474 trofeer"
          onChange={(e) => setCaption(e.target.value)}
        />
      </label>
      <EntriesField value={entries} onChange={setEntries} />
      <details className="shot-more">
        <summary>Vet ikke den eksakte datoen?</summary>
        <label className="shot-field">
          <span>Tekst som vises i stedet for datoen</span>
          <input
            type="text"
            value={label}
            maxLength={40}
            placeholder="F.eks. Sommeren 2017"
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <p className="shot-note">Velg en omtrentlig dato over: den bestemmer hvor på tidslinja bildet havner.</p>
      </details>

      <button type="submit" className="shot-submit" disabled={pending || !file}>
        {pending ? "Laster opp …" : "Legg til på tidslinja"}
      </button>
      {message && (
        <p className={message.ok ? "shot-ok" : "shot-error"}>
          {message.text}
          {message.ok && (
            <>
              {" "}
              <a href="/wiki/#lbt">Se tidslinja</a>
            </>
          )}
        </p>
      )}
    </form>
  );
}

/** The players on the screenshot, one per line, with a live count of what was understood. */
function EntriesField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const read = value.trim() ? parseEntries(value) : [];
  return (
    <label className="shot-field">
      <span>
        Spillerne på bildet <i>(valgfritt, kan fylles inn senere)</i>
      </span>
      <textarea
        rows={6}
        value={value}
        placeholder={"1 Zimma, 328, Alt for Norge\n2 Baan, 327, Canadian\n3 Falchen, 237"}
        onChange={(e) => onChange(e.target.value)}
      />
      <small className="shot-note">
        Én per linje: plass, navn, trofeer, klubb. Navn som finnes på siden blir lenket.
        {read.length > 0 && ` Leste ${read.length} spiller${read.length === 1 ? "" : "e"}, nr. 1: ${read[0].name}.`}
      </small>
    </label>
  );
}

/** Change a screenshot's date, texts and players (editors). */
export function EditShot({
  id,
  date: date0,
  label: label0,
  caption: caption0,
  entries: entries0,
}: {
  id: number;
  date: string;
  label: string | null;
  caption: string | null;
  entries: ShotEntry[];
}) {
  const viewer = useViewer();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(date0);
  const [label, setLabel] = useState(label0 ?? "");
  const [caption, setCaption] = useState(caption0 ?? "");
  const [entries, setEntries] = useState(() => formatEntries(entries0));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!isEditor(viewer)) return null;
  if (!open) {
    return (
      <button type="button" className="shot-link" onClick={() => setOpen(true)}>
        Rediger{entries0.length === 0 ? " / legg til spillere" : ""}
      </button>
    );
  }
  return (
    <form
      className="shot-form shot-edit"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateLeaderboardShot(id, { date, label, caption, entries });
          setMessage({ ok: r.ok, text: r.message });
          if (r.ok) {
            setOpen(false);
            router.refresh();
          }
        });
      }}
    >
      <label className="shot-field">
        <span>Dato</span>
        <input type="date" value={date} min="2017-01-01" max={today()} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label className="shot-field">
        <span>Hva viser det?</span>
        <input type="text" value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <label className="shot-field">
        <span>Tekst i stedet for datoen</span>
        <input type="text" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <EntriesField value={entries} onChange={setEntries} />
      <span>
        <button type="submit" className="shot-submit" disabled={pending}>
          {pending ? "Lagrer …" : "Lagre"}
        </button>{" "}
        <button type="button" className="shot-link" onClick={() => setOpen(false)} disabled={pending}>
          Avbryt
        </button>
      </span>
      {message && <p className={message.ok ? "shot-ok" : "shot-error"}>{message.text}</p>}
    </form>
  );
}

/** Remove a screenshot from the timeline (editors). Asks once first. */
export function DeleteShot({ id }: { id: number }) {
  const viewer = useViewer();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!isEditor(viewer)) return null;
  if (!asking) {
    return (
      <button type="button" className="shot-link" onClick={() => setAsking(true)}>
        Fjern
      </button>
    );
  }
  return (
    <span className="shot-confirm">
      Fjerne fra tidslinja?{" "}
      <button
        type="button"
        className="shot-link shot-danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await deleteLeaderboardShot(id);
            if (!r.ok) return setError(r.message);
            router.refresh();
          })
        }
      >
        Ja, fjern
      </button>{" "}
      <button type="button" className="shot-link" onClick={() => setAsking(false)} disabled={pending}>
        Avbryt
      </button>
      {error && <span className="shot-error"> {error}</span>}
    </span>
  );
}

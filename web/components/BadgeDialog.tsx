"use client";

import { useRef, type ReactNode } from "react";

/** The "?" button on the Badges tab, and what it opens. */
export default function BadgeDialog({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className="badge-help" onClick={() => dialog.current?.showModal()}>
        <span aria-hidden>?</span> Alle badges
      </button>
      {/* A click on the dialog itself, not its content, is on the backdrop. */}
      <dialog ref={dialog} className="badge-dialog" aria-label={title} onClick={(e) => e.target === dialog.current && close()}>
        <div className="badge-dialog-body">
          <header>
            <h3>{title}</h3>
            <button type="button" onClick={close} aria-label="Lukk">
              ✕
            </button>
          </header>
          {children}
        </div>
      </dialog>
    </>
  );
}

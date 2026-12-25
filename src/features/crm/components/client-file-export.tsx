"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import {
  downloadCrmExportAction,
  requestCrmExportAction,
} from "@/features/crm/export/actions";
import { exportColumns } from "@/features/crm/export/csv";
import type { ExportScope } from "@/features/crm/export/model";
import { useClientWords } from "@/features/experience/studio/wording";

/** Asks for the file, reads it with her session, and hands it to the browser. */
async function takeFile(scope: ExportScope): Promise<UiError | number | null> {
  const asked = await callAction(() =>
    requestCrmExportAction({ scope, requestId: crypto.randomUUID() }),
  );
  if (!asked.ok) return asked.error;
  const link = await callAction(() =>
    downloadCrmExportAction(asked.data.jobId),
  );
  if (!link.ok) return link.error;
  try {
    const response = await fetch(link.data.url);
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      return { code: body?.error?.code ?? "internal" };
    }
    const url = URL.createObjectURL(await response.blob());
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      /filename="([^"]+)"/.exec(
        response.headers.get("content-disposition") ?? "",
      )?.[1] ?? "clients.csv";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    // Safari reads the file after the click: freed a little later.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return asked.data.rowCount;
  } catch {
    return { code: "network" };
  }
}

/**
 * Her client file, taken with her: the people who book, or every visit. It
 * opens in any spreadsheet. The owner only; the database checks it again.
 */
export function ClientFileExport({ sample = false }: { sample?: boolean }) {
  const words = useClientWords();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<ExportScope>("contacts");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function download() {
    if (pending) return;
    setDone(null);
    setError(null);
    if (sample) return setDone("Ici, c’est un exemple : rien à télécharger.");
    setPending(true);
    const result = await takeFile(scope);
    setPending(false);
    if (result !== null && typeof result === "object") return setError(result);
    setDone(
      result === null
        ? "Fichier téléchargé."
        : `Fichier téléchargé : ${result} ligne${result > 1 ? "s" : ""}.`,
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDone(null);
          setError(null);
          setOpen(true);
        }}
        className="flex h-11 w-fit cursor-pointer items-center text-[14px] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
      >
        Récupérer mon fichier
      </button>
      {open ? (
        <Sheet
          open
          onClose={() => (pending ? undefined : setOpen(false))}
          title={`Tes ${words.clients}, dans un fichier`}
          description="Il est à toi, tu le prends quand tu veux. Il s’ouvre dans Excel, Numbers ou Google Sheets."
          footer={
            <div className="flex flex-col gap-3">
              {done ? <Notice tone="success">{done}</Notice> : null}
              {error ? (
                <Notice tone="error">{describeError(error).message}</Notice>
              ) : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  variant="ghost"
                  size="md"
                  onClick={() => setOpen(false)}
                  disabled={pending}
                >
                  Fermer
                </Button>
                <Button
                  size="md"
                  state={pending ? "loading" : "idle"}
                  loadingLabel="Préparation…"
                  onClick={() => void download()}
                >
                  Télécharger
                </Button>
              </div>
            </div>
          }
        >
          <div className="flex flex-col gap-5 pt-1">
            <ChoiceChips
              legend="Ce que tu emportes"
              name="client-file"
              value={scope}
              options={[
                { value: "contacts", label: "Les contacts" },
                {
                  value: "contacts_and_visits",
                  label: "Les contacts et tous leurs rendez-vous",
                },
              ]}
              onChange={(value) => {
                setScope(value);
                setDone(null);
              }}
            />
            <Glimpse scope={scope} />
            <p className="text-[14px] text-ink-muted">
              Il contient leurs coordonnées : garde-le pour toi. Tes notes et
              leurs réponses à tes questionnaires n’y sont pas.
            </p>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

/** The top of the sheet she will open: its real columns, blank rows. */
function Glimpse({ scope }: { scope: ExportScope }) {
  const columns = exportColumns[scope];
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label="Les colonnes du fichier"
      className="overflow-x-auto rounded-2xl border border-line bg-paper-raised [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-accent"
    >
      <ul className="flex w-max">
        {columns.map((name, column) => (
          <li
            key={name}
            className="flex flex-col border-line not-last:border-r"
          >
            <span className="border-b border-line bg-sand px-3.5 py-2.5 text-[13px] font-semibold whitespace-nowrap text-ink">
              {name}
            </span>
            {[0, 1, 2].map((row) => (
              <span
                key={row}
                aria-hidden="true"
                className="flex h-9 items-center border-line px-3.5 not-last:border-b"
              >
                <span
                  className="h-1.5 rounded-full bg-line-strong"
                  style={{
                    width: `${46 + ((column * 5 + row * 3) % 4) * 14}%`,
                  }}
                />
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

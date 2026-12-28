"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type CSSProperties } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientWords } from "@/features/experience/studio/wording";
import { useLogo } from "@/features/loyalty/card/live-card";
import { room } from "@/features/loyalty/card/print";
import type { LoyaltyCardDto } from "@/features/loyalty/card/data";
import { useLoyaltyActions } from "@/features/loyalty/client/loyalty-actions";
import {
  linkAction,
  WriteError,
} from "@/features/loyalty/components/loyalty-parts";

import { DEFAULT_LOOK, type Phrase } from "../../templates/customer";
import type { EmailLookDto } from "../data";
import { firstLook } from "./carton";
import styles from "./emails.module.css";
import { useEmailLookActions } from "./look-actions";
import { Kinds } from "./mail-kinds";
import { sampleEmail } from "./sample";

const MailFrame = dynamic(
  () => import("./mail-frame").then((module) => module.MailFrame),
  { ssr: false },
);
const EmailsWorkshop = dynamic(
  () => import("./emails-workshop").then((module) => module.EmailsWorkshop),
  { ssr: false },
);

/**
 * What her customers receive, exactly, and the way to make it hers. Without
 * a choice of hers, the simple model leaves: nothing has to be done.
 */
export function EmailsRoom({
  business,
  today,
}: {
  business: { id: string; name: string; slug: string };
  /** Her own date, "YYYY-MM-DD". */
  today: string;
}) {
  const { getEmailLookAction, setEmailLookAction, emailImageUrl } =
    useEmailLookActions();
  const { getLoyaltyCardAction, loyaltyLogoUrl } = useLoyaltyActions();
  const { clients } = useClientWords();
  const [saved, setSaved] = useState<EmailLookDto>();
  const [card, setCard] = useState<LoyaltyCardDto>();
  const [failed, setFailed] = useState<UiError>();
  const [run, setRun] = useState(0);
  const [kind, setKind] = useState<Phrase>("confirmation");
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [problem, setProblem] = useState<UiError>();

  useEffect(() => {
    let gone = false;
    void callAction(() => getEmailLookAction()).then((result) => {
      if (gone) return;
      if (result.ok) setSaved(result.data);
      else setFailed(result.error);
    });
    // Only a shortcut: without it, she starts from a model.
    void callAction(() => getLoyaltyCardAction()).then((result) => {
      if (!gone && result.ok) setCard(result.data);
    });
    return () => {
      gone = true;
    };
  }, [run, getEmailLookAction, getLoyaltyCardAction]);

  const mine = saved?.look ?? null;
  const logoOf = (id: string | null | undefined) =>
    id ? loyaltyLogoUrl(id) : null;
  const logo = useLogo(logoOf(mine?.card.logo));
  const loyaltyLogo = useLogo(logoOf(card?.look?.logo));
  const { html, subject } = useMemo(
    () =>
      sampleEmail(
        kind,
        business,
        mine && {
          ...mine,
          images: Object.fromEntries(
            Object.entries(mine.images).map(([id, image]) => [
              id,
              image && emailImageUrl(image),
            ]),
          ) as typeof mine.images,
        },
        today,
      ),
    [kind, business, mine, today, emailImageUrl],
  );

  async function clear() {
    setClearing(true);
    const result = await callAction(() =>
      setEmailLookAction({ look: null, expectedVersion: saved!.version }),
    );
    setClearing(false);
    setAsking(false);
    setDone(false);
    if (result.ok) return setSaved(result.data);
    // Changed elsewhere: what is shown is read again, she decides then.
    if (result.error.code === "version_conflict") setRun((v) => v + 1);
    setProblem(result.error);
  }

  const { base, one, two } = (mine ?? DEFAULT_LOOK).card;
  const around = room({
    ...(mine ?? firstLook).card,
    ...{ base, one, two, edge: mine?.card.edge ?? two },
    ...{ layout: "centre", salon: "", letter: "", logo: undefined },
  });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 pt-5 pb-16 sm:px-6 lg:px-8 lg:pt-8">
        <h1 className="font-display text-[34px] leading-none text-ink sm:text-[42px]">
          Mes e-mails
        </h1>
        <p className="mt-3 max-w-[58ch] text-[15px] leading-relaxed text-ink-soft">
          Ce que reçoivent tes {clients} : confirmation, rappel, changement,
          annulation, place libérée, remboursement.
        </p>
        {failed ? (
          <div className="mt-6">
            <WriteError
              error={failed}
              uncertain="Tes e-mails n’ont pas pu être chargés."
              action={
                <button
                  type="button"
                  className={linkAction}
                  onClick={() => {
                    setFailed(undefined);
                    setRun((value) => value + 1);
                  }}
                >
                  Réessayer
                </button>
              }
            >
              Tes e-mails n’ont pas pu être chargés.
            </WriteError>
          </div>
        ) : (
          <section
            aria-label="Tes e-mails"
            className="mt-6 flex flex-col-reverse overflow-hidden rounded-3xl border border-line bg-paper-raised lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
          >
            <div
              className={styles.today}
              style={
                {
                  "--field": around.field,
                  "--on-field": around.ink,
                } as CSSProperties
              }
            >
              <Kinds kind={kind} onKind={setKind} />
              {/* One drawing at a time: the workshop has its own. */}
              {saved && !open ? (
                <MailFrame
                  html={html}
                  title={subject}
                  className={styles.mail}
                />
              ) : null}
            </div>
            <div className="flex flex-col justify-center gap-4 px-5 py-6 sm:px-8">
              <h2 className="font-display text-[30px] leading-none text-ink">
                {mine ? "À ton image" : "Le modèle de base"}
              </h2>
              <p className="text-[14.5px] leading-relaxed text-ink-soft">
                {mine
                  ? `Tes ${clients} reçoivent tes e-mails exactement comme ça. La date, l’adresse et le bouton restent toujours à leur place.`
                  : `Il part déjà à ton nom, tu n’as rien à faire. Pour qu’il te ressemble : ton logo, tes couleurs, tes motifs, tes phrases, et une carte qui brille si tu en as envie.`}
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <Button
                  size="md"
                  disabled={!saved || !logo.ready || !loyaltyLogo.ready}
                  onClick={() => {
                    setDone(false);
                    setProblem(undefined);
                    setOpen(true);
                  }}
                >
                  {mine ? "Modifier mes e-mails" : "Personnaliser mes e-mails"}
                </Button>
                {mine ? (
                  <button
                    type="button"
                    className={linkAction}
                    onClick={() => setAsking(true)}
                  >
                    Reprendre le modèle de base
                  </button>
                ) : null}
              </div>
              <p role="status" className="text-[14px] font-medium text-ink">
                {done
                  ? "C’est enregistré : tes prochains e-mails partent comme ça."
                  : ""}
              </p>
              {problem ? (
                <WriteError error={problem}>
                  Tes e-mails n’ont pas changé.
                </WriteError>
              ) : null}
            </div>
          </section>
        )}
        {open && saved ? (
          <EmailsWorkshop
            business={business}
            today={today}
            saved={saved}
            start={mine ?? firstLook}
            logo={logo.logo}
            loyalty={
              card?.look
                ? { look: card.look, logo: loyaltyLogo.logo }
                : undefined
            }
            onSaved={(next) => {
              setSaved(next);
              setDone(true);
            }}
            onClose={() => setOpen(false)}
          />
        ) : null}
        <ConfirmDialog
          open={asking}
          title="Reprendre le modèle de base ?"
          description={`Tes ${clients} recevront à nouveau les e-mails du modèle de base, à ton nom. Tes couleurs, tes motifs et tes phrases seront perdus.`}
          confirmLabel="Reprendre le modèle de base"
          state={clearing ? "loading" : "idle"}
          onConfirm={() => void clear()}
          onCancel={() => setAsking(false)}
        />
      </div>
    </div>
  );
}

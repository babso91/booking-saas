"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { formatPrice } from "@/features/agenda/client/money";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";

import {
  issueGiftCardAction,
  redeemGiftCardAction,
  saveReviewSettingsAction,
  voidGiftCardAction,
} from "../actions/growth";
import { buildGoogleReviewMessage, isGiftCardExpired } from "../lib/gift-code";
import type { GiftCardDto, ReviewSettingsDto } from "../schemas/growth";

type Tab = "gift-cards" | "google-reviews";

export function GrowthStudio({
  businessName,
  initialCards,
  initialReviewSettings,
}: {
  businessName: string;
  initialCards: GiftCardDto[];
  initialReviewSettings: ReviewSettingsDto;
}) {
  const [tab, setTab] = useState<Tab>("gift-cards");
  const [cards, setCards] = useState<GiftCardDto[]>(initialCards);

  // Issue gift card form state
  const [amountEuros, setAmountEuros] = useState("60");
  const [buyerName, setBuyerName] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");
  const [validMonths, setValidMonths] = useState("12");
  const [debitInputs, setDebitInputs] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<
    | { what: "debit"; card: GiftCardDto; cents: number }
    | { what: "void"; card: GiftCardDto }
    | null
  >(null);
  // Kept until an answer comes: trying again after a cut never debits twice.
  const debit = useRef<{ key: string; id: string } | null>(null);
  // The same card tried again after a cut keeps its request: never two cards.
  const issue = useRef<{ key: string; id: string } | null>(null);

  // Google reviews settings state
  const [reviewEnabled, setReviewEnabled] = useState(
    initialReviewSettings.enabled,
  );
  const [googleReviewUrl, setGoogleReviewUrl] = useState(
    initialReviewSettings.googleReviewUrl ?? "",
  );
  const [delayHours, setDelayHours] = useState(
    String(initialReviewSettings.delayHours),
  );
  const [customMessage, setCustomMessage] = useState(
    initialReviewSettings.customMessage ?? "",
  );

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<UiError | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleIssue(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    const parsedAmount = Number.parseFloat(amountEuros.replace(",", "."));
    if (Number.isNaN(parsedAmount) || parsedAmount < 5 || parsedAmount > 2000) {
      setLocalError("Le montant doit être compris entre 5 € et 2 000 €.");
      return;
    }

    const card = {
      amountCents: Math.round(parsedAmount * 100),
      buyerName,
      recipientName,
      recipientEmail: recipientEmail || undefined,
      personalMessage: personalMessage || undefined,
      validMonths: Number.parseInt(validMonths, 10) || 12,
    };
    const key = JSON.stringify(card);
    if (issue.current?.key !== key)
      issue.current = { key, id: crypto.randomUUID() };
    const requestId = issue.current.id;
    setBusy(true);
    const res = await callAction(() =>
      issueGiftCardAction({ ...card, requestId }),
    );
    setBusy(false);

    if (res.ok) {
      issue.current = null;
      setCards((prev) => [res.data, ...prev]);
      setBuyerName("");
      setRecipientName("");
      setRecipientEmail("");
      setPersonalMessage("");
      setFeedback(`Carte cadeau créée : ${res.data.code}.`);
    } else if (res.error.code === "network") {
      setLocalError(
        "La connexion a coupé. Réessaie sans rien changer : la carte ne sera pas créée deux fois.",
      );
    } else {
      setServerError(res.error);
    }
  }

  function askDebit(card: GiftCardDto) {
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    const raw =
      debitInputs[card.id] ?? (card.remainingAmountCents / 100).toString();
    const parsed = Number.parseFloat(raw.replace(",", "."));
    if (
      Number.isNaN(parsed) ||
      parsed <= 0 ||
      Math.round(parsed * 100) > card.remainingAmountCents
    ) {
      setLocalError(
        "Le montant à débiter doit être positif et inférieur ou égal au solde restant.",
      );
      return;
    }

    setAsking({ what: "debit", card, cents: Math.round(parsed * 100) });
  }

  async function handleRedeem(card: GiftCardDto, debitCents: number) {
    setServerError(null);
    const key = `${card.id}:${debitCents}`;
    if (debit.current?.key !== key)
      debit.current = { key, id: crypto.randomUUID() };
    const requestId = debit.current.id;
    setBusy(true);
    const res = await callAction(() =>
      redeemGiftCardAction({
        giftCardId: card.id,
        amountCents: debitCents,
        requestId,
      }),
    );
    setBusy(false);
    setAsking(null);

    if (res.ok) {
      debit.current = null;
      setDebitInputs({});
      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id
            ? {
                ...c,
                remainingAmountCents: res.data.remainingAmountCents,
                status: res.data.status,
              }
            : c,
        ),
      );
      setFeedback(
        `Carte ${card.code} débitée (${formatPrice(debitCents, card.currency)}). Solde restant : ${formatPrice(res.data.remainingAmountCents, card.currency)}.`,
      );
    } else {
      setServerError(res.error);
    }
  }

  async function handleVoid(card: GiftCardDto) {
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    setBusy(true);
    const res = await callAction(() =>
      voidGiftCardAction({ giftCardId: card.id }),
    );
    setBusy(false);
    setAsking(null);

    if (res.ok) {
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, status: "voided" } : c)),
      );
      setFeedback(`Carte ${card.code} annulée.`);
    } else {
      setServerError(res.error);
    }
  }

  async function handleSaveReviewSettings(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    setBusy(true);
    const res = await callAction(() =>
      saveReviewSettingsAction({
        enabled: reviewEnabled,
        googleReviewUrl: googleReviewUrl.trim() || undefined,
        delayHours: Number.parseInt(delayHours, 10) || 24,
        customMessage: customMessage.trim() || undefined,
      }),
    );
    setBusy(false);

    if (res.ok) {
      setFeedback("Réglages d’avis Google enregistrés.");
    } else {
      setServerError(res.error);
    }
  }

  const previewReviewText = buildGoogleReviewMessage({
    businessName,
    reviewUrl: googleReviewUrl.trim() || "https://g.page/r/ta-fiche/review",
    clientFirstName: "Camille",
    customMessage,
  });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Développement · Fidélisation & Acquisition locale
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Cartes cadeaux & avis Google
        </h1>
        <p className="text-[15px] text-ink-soft">
          Vends des bons cadeaux traçables sans commission et reçois plus d’avis
          Google Maps après tes rendez-vous terminés.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist">
        <Button
          variant={tab === "gift-cards" ? "primary" : "secondary"}
          size="md"
          role="tab"
          aria-selected={tab === "gift-cards"}
          onClick={() => {
            setTab("gift-cards");
            setLocalError(null);
            setServerError(null);
          }}
        >
          Cartes cadeaux ({cards.length})
        </Button>
        <Button
          variant={tab === "google-reviews" ? "primary" : "secondary"}
          size="md"
          role="tab"
          aria-selected={tab === "google-reviews"}
          onClick={() => {
            setTab("google-reviews");
            setLocalError(null);
            setServerError(null);
          }}
        >
          Avis Google J+1
        </Button>
      </div>

      {localError ? <Notice tone="error">{localError}</Notice> : null}
      {serverError ? (
        <Notice tone="error" title="Action impossible">
          {serverError.code === "validation_error"
            ? Object.values(serverError.fieldErrors ?? {})
                .flat()
                .join(" ") || "Vérifie ce que tu as écrit."
            : describeError(serverError).message}
        </Notice>
      ) : null}
      {feedback ? <Notice tone="success">{feedback}</Notice> : null}

      {tab === "gift-cards" ? (
        <div className="flex flex-col gap-6">
          <form
            onSubmit={handleIssue}
            className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-paper-raised p-6 sm:grid-cols-2"
          >
            <h2 className="sm:col-span-2 text-[18px] font-semibold text-ink">
              Émettre une nouvelle carte cadeau
            </h2>
            <TextField
              label="Montant (€)"
              type="text"
              inputMode="decimal"
              value={amountEuros}
              onChange={(e) => setAmountEuros(e.target.value)}
            />
            <SelectField
              label="Durée de validité"
              value={validMonths}
              onChange={(e) => setValidMonths(e.target.value)}
            >
              <option value="6">6 mois</option>
              <option value="12">12 mois (recommandé)</option>
              <option value="24">24 mois</option>
            </SelectField>
            <TextField
              label="Offert par (acheteur)"
              placeholder="Ex. Claire Martin"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
            />
            <TextField
              label="Pour (bénéficiaire)"
              placeholder="Ex. Julie Bernard"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
            />
            <TextField
              label="E-mail du bénéficiaire"
              optional
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
            />
            <TextField
              label="Mot personnalisé"
              optional
              placeholder="Joyeux anniversaire !"
              value={personalMessage}
              onChange={(e) => setPersonalMessage(e.target.value)}
            />
            <div className="sm:col-span-2 flex justify-end">
              <Button
                type="submit"
                size="md"
                state={busy ? "loading" : "idle"}
                loadingLabel="Création…"
              >
                Créer la carte cadeau
              </Button>
            </div>
          </form>

          <section className="flex flex-col gap-3">
            {cards.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-paper-raised px-6 py-8 text-center text-[14.5px] text-ink-muted">
                Aucune carte cadeau émise pour le moment.
              </div>
            ) : (
              cards.map((card) => {
                const expired = isGiftCardExpired(card.expiresAt);
                const redeemable = card.status === "active" && !expired;
                return (
                  <article
                    key={card.id}
                    className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[16px] font-semibold text-ink">
                          {card.code}
                        </p>
                        <p className="text-[14px] text-ink-soft">
                          Pour <strong>{card.recipientName}</strong> (de{" "}
                          {card.buyerName})
                        </p>
                        <p className="text-[13px] text-ink-muted">
                          Statut :{" "}
                          {expired && card.status === "active"
                            ? "Expirée"
                            : card.status === "active"
                              ? "Active"
                              : card.status === "depleted"
                                ? "Épuisée"
                                : "Annulée"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[18px] font-semibold tabular-nums text-ink">
                          {formatPrice(
                            card.remainingAmountCents,
                            card.currency,
                          )}
                        </p>
                        <p className="text-[12.5px] text-ink-muted">
                          sur{" "}
                          {formatPrice(card.initialAmountCents, card.currency)}
                        </p>
                      </div>
                    </div>

                    {redeemable ? (
                      <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
                        <div className="w-36">
                          <TextField
                            label="Débiter (€)"
                            type="text"
                            inputMode="decimal"
                            value={
                              debitInputs[card.id] ??
                              (card.remainingAmountCents / 100).toString()
                            }
                            onChange={(e) =>
                              setDebitInputs((prev) => ({
                                ...prev,
                                [card.id]: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <Button
                          variant="secondary"
                          size="md"
                          disabled={busy}
                          onClick={() => askDebit(card)}
                        >
                          Encaisser / débiter
                        </Button>
                        <Button
                          variant="ghost"
                          size="md"
                          disabled={busy}
                          onClick={() => setAsking({ what: "void", card })}
                        >
                          <span className="text-danger">Annuler</span>
                        </Button>
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        </div>
      ) : (
        <form
          onSubmit={handleSaveReviewSettings}
          className="flex flex-col gap-5 rounded-2xl border border-line bg-paper-raised p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[16px] font-semibold text-ink">
                Demander un avis Google après chaque rendez-vous terminé
              </p>
              <p className="text-[14px] text-ink-soft">
                Booste gratuitement ta visibilité Google Maps locale sans
                dépendre d’un annuaire ni payer de commission.
              </p>
            </div>
            <Switch
              aria-label="Activer la relance d’avis Google"
              checked={reviewEnabled}
              onChange={(e) => setReviewEnabled(e.target.checked)}
            />
          </div>

          <TextField
            label="Lien direct d’avis Google Business Profile"
            placeholder="https://g.page/r/..."
            value={googleReviewUrl}
            onChange={(e) => setGoogleReviewUrl(e.target.value)}
            hint="Tu le trouves dans Google Business Profile → « Demander des avis »."
          />

          <SelectField
            label="Délai d’envoi après le rendez-vous"
            value={delayHours}
            onChange={(e) => setDelayHours(e.target.value)}
          >
            <option value="2">2 heures après</option>
            <option value="24">Le lendemain (24 h — recommandé)</option>
            <option value="48">48 heures après</option>
          </SelectField>

          <TextAreaField
            label="Message personnalisé"
            optional
            placeholder="Laisse vide pour utiliser notre message naturel par défaut."
            maxLength={600}
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
          />

          <div className="rounded-xl border border-line bg-paper p-4">
            <p className="mb-1.5 text-[12px] font-medium tracking-wide text-ink-muted uppercase">
              Aperçu du message client
            </p>
            <p className="text-[14px] leading-relaxed text-ink">
              {previewReviewText}
            </p>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              size="lg"
              state={busy ? "loading" : "idle"}
              loadingLabel="Enregistrement…"
            >
              Enregistrer les réglages
            </Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={asking !== null}
        title={
          asking?.what === "debit"
            ? `Débiter ${formatPrice(asking.cents, asking.card.currency)} ?`
            : "Annuler cette carte cadeau ?"
        }
        description={
          asking?.what === "debit"
            ? `Carte de ${asking.card.recipientName}. Il restera ${formatPrice(asking.card.remainingAmountCents - asking.cents, asking.card.currency)} dessus.`
            : asking
              ? `${asking.card.recipientName} ne pourra plus utiliser les ${formatPrice(asking.card.remainingAmountCents, asking.card.currency)} restants. Tu ne pourras pas revenir en arrière.`
              : undefined
        }
        confirmLabel={asking?.what === "debit" ? "Débiter" : "Annuler la carte"}
        tone={asking?.what === "void" ? "danger" : "default"}
        state={busy ? "loading" : "idle"}
        onCancel={() => setAsking(null)}
        onConfirm={() =>
          asking?.what === "debit"
            ? void handleRedeem(asking.card, asking.cents)
            : asking && void handleVoid(asking.card)
        }
      />
    </div>
  );
}

"use client";

import { useRef, type Ref } from "react";

import { Button } from "@/components/ui/button";
import { TextAreaField } from "@/components/ui/field";
import { CloseIcon, PlusIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";

import {
  BRIEF_MAX,
  MOST_PHOTOS,
  type BookingFlow,
} from "../client/use-booking-flow";
import { StepHeading, whatsLeft } from "./booking-parts";

/** For a service approved first: what is wanted, and photos if welcome. */
export function BriefStep({
  flow,
  headingRef,
}: {
  flow: BookingFlow;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { service, slot, business, brief, photos, photosError, preparing } =
    flow;
  const picker = useRef<HTMLInputElement>(null);
  if (!service || !slot) return null;
  return (
    <section aria-labelledby="booking-brief" className="flex flex-col gap-5">
      <div id="booking-brief">
        <StepHeading
          step={flow.stepNumber("brief")}
          total={flow.stepCount}
          left={whatsLeft(flow.stepsAfter("brief"))}
          headingRef={headingRef}
        >
          Votre demande
        </StepHeading>
      </div>

      {flow.notice === "approval_changed" ? (
        <Notice tone="warning" title="Cette prestation se demande maintenant">
          Rien n’a encore été envoyé : {business.name} répond désormais à chaque
          demande avant de confirmer.
        </Notice>
      ) : null}

      <p className="text-[15px] leading-relaxed text-ink-soft">
        {business.name} lit votre demande avant de confirmer. Votre créneau vous
        est gardé en attendant, 24 h au plus.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          flow.actions.submitBrief();
        }}
        className="flex flex-col gap-5 [--line-strong:var(--ink-soft)] [--line:var(--ink-muted)] [&_div:has(>textarea):focus-within]:shadow-[0_0_0_2px_var(--ink)]"
      >
        <TextAreaField
          label="Ce que vous souhaitez"
          optional
          value={brief}
          onChange={(event) => flow.actions.changeBrief(event.target.value)}
          maxLength={BRIEF_MAX}
          counterMax={brief.length > BRIEF_MAX - 300 ? BRIEF_MAX : undefined}
          placeholder="Quelques mots suffisent."
        />

        {flow.takesPhotos ? (
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-1 text-[15px] font-medium text-ink">
              Vos photos
              <span className="ml-1.5 text-[13px] font-normal text-ink-muted">
                facultatif
              </span>
            </legend>
            {service.photoPrompt ? (
              <p className="text-[14.5px] leading-snug wrap-anywhere whitespace-pre-line text-ink-soft">
                {service.photoPrompt}
              </p>
            ) : null}
            <ul className="grid grid-cols-4 gap-2.5">
              {photos.map((photo, index) => (
                <li
                  key={photo.id}
                  className="relative aspect-square motion-safe:animate-pop"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture of this page's memory, nothing to optimise */}
                  <img
                    src={photo.url}
                    alt={`Votre photo ${index + 1}`}
                    className="size-full rounded-2xl object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => flow.actions.removePhoto(photo.id)}
                    aria-label={`Retirer la photo ${index + 1}`}
                    className="absolute -top-2 -right-2 grid size-11 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ink"
                  >
                    <span className="grid size-7 place-items-center rounded-full bg-ink text-paper">
                      <CloseIcon size={14} />
                    </span>
                  </button>
                </li>
              ))}
              {photos.length < MOST_PHOTOS ? (
                <li className="aspect-square">
                  <button
                    type="button"
                    onClick={() => picker.current?.click()}
                    disabled={preparing}
                    aria-busy={preparing}
                    aria-label={
                      preparing
                        ? "Préparation des photos"
                        : "Ajouter des photos"
                    }
                    className="grid size-full cursor-pointer place-items-center rounded-2xl border-[1.5px] border-dashed border-line-strong text-ink transition-colors hover:bg-paper-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-default"
                  >
                    <PlusIcon
                      size={24}
                      className={preparing ? "animate-pulse" : undefined}
                    />
                  </button>
                </li>
              ) : null}
            </ul>
            <input
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={(event) => {
                flow.actions.addPhotos([...(event.target.files ?? [])]);
                // The same file can be chosen again after being removed.
                event.target.value = "";
              }}
            />
            <p
              role="status"
              className={`text-[13.5px] leading-snug ${photosError ? "text-danger" : "text-ink-muted"}`}
            >
              {preparing
                ? "Préparation…"
                : (photosError ??
                  `${MOST_PHOTOS} photos au plus. Seul l’établissement les voit, et elles sont effacées après 90 jours.`)}
            </p>
          </fieldset>
        ) : null}

        <Button type="submit" size="lg" fullWidth disabled={preparing}>
          Continuer
        </Button>
      </form>
    </section>
  );
}

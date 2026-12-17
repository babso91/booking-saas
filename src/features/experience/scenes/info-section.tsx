"use client";

import { useRef, useState } from "react";

import type { InfoSection as Info } from "../engine/config";
import { Detail, Display, Note, useEngine, useReveal } from "../engine/engine";
import { FoldBack } from "../engine/fold-back";
import { FoldedText } from "../engine/folded-text";
import { isAnswered } from "../sections";

// One of her informative sections (Higani point 16): « Avant votre
// rendez-vous », « Déroulé d'une séance »… added to her scenes, in her
// faces and colours, numbered like them. Her text keeps her line breaks;
// a long one shows its first lines, the rest at hand (point 18). Only one
// with a title and a text reaches her clients (sections.ts); in her studio
// an unfinished one says what it lacks. Her questions (point 11) unfold one
// by one; an answer stays found by a search in the page.

export function InfoSection({ info, index }: { info: Info; index: number }) {
  const { edit, config } = useEngine();
  const reveal = useReveal();
  const title = info.title.trim();
  const text = info.text.trim();
  const questions = (info.questions ?? []).filter(isAnswered);
  // Her choice (point 21): her first questions, the others one tap away.
  const [unfolded, setUnfolded] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const folds =
    Boolean(config.foldQuestions) && questions.length > FIRST_QUESTIONS + 1;
  const shown =
    folds && !unfolded ? questions.slice(0, FIRST_QUESTIONS) : questions;
  return (
    <section className="bg-[var(--u-bg)] text-[var(--u-ink)]">
      <div className="mx-auto max-w-[1100px] px-5 pt-6 pb-24 md:pb-32">
        <p className="border-t border-[var(--u-line)] pt-4 text-[var(--u-muted)]">
          <Detail>({String(index).padStart(2, "0")})</Detail>
        </p>
        <div className="mt-8 md:grid md:grid-cols-12 md:gap-10">
          <h2
            className="text-[clamp(34px,9vw,64px)] leading-[0.95] [overflow-wrap:break-word] md:col-span-5"
            {...reveal()}
          >
            <Display>
              {title ? whole(title) : edit ? "Section sans titre" : ""}
            </Display>
          </h2>
          <div
            className="mt-6 flex max-w-[60ch] flex-col md:col-span-7 md:mt-2"
            {...reveal(1)}
          >
            {text ? (
              <FoldedText
                text={text}
                lines={6}
                perLine={40}
                fold={config.foldTexts !== false}
                className="text-[17px] leading-relaxed wrap-anywhere"
              />
            ) : edit && !questions.length ? (
              <p className="text-[17px] leading-relaxed text-[var(--u-muted)]">
                Écris son texte ou ses questions dans Sections : elle sera
                publiée avec un titre et de quoi lire.
              </p>
            ) : null}
            {questions.length ? (
              <div ref={list} className={text ? "mt-8" : undefined}>
                {shown.map((item, at) => (
                  <details
                    key={item.id}
                    className={`group border-b border-[var(--u-line)] first:border-t ${at >= FIRST_QUESTIONS ? "motion-safe:animate-rise" : ""}`}
                  >
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current [&::-webkit-details-marker]:hidden">
                      <h3 className="font-medium wrap-anywhere">
                        {item.question.trim()}
                      </h3>
                      <span
                        aria-hidden="true"
                        className="shrink-0 text-[22px] leading-none transition-transform duration-300 group-open:rotate-45 motion-reduce:transition-none"
                      >
                        +
                      </span>
                    </summary>
                    <p className="pr-8 pb-5 text-[17px] leading-relaxed wrap-anywhere whitespace-pre-line motion-safe:animate-message">
                      {item.answer.trim()}
                    </p>
                  </details>
                ))}
                {folds && !unfolded ? (
                  <button
                    ref={more}
                    type="button"
                    aria-expanded={false}
                    onClick={() => setUnfolded(true)}
                    className="mt-4 min-h-11 cursor-pointer underline underline-offset-4"
                  >
                    <Note>Voir les {questions.length} questions</Note>
                  </button>
                ) : folds ? (
                  <FoldBack
                    label="Replier les questions"
                    onFold={() => setUnfolded(false)}
                    start={() => list.current}
                    focus={() => more.current}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Folded, her questions show this many first. */
const FIRST_QUESTIONS = 4;

/**
 * Her title, its short hyphenated words kept whole: « rendez-vous » is
 * never split at its hyphen in her display size (« rendez- / vous »). A
 * long one may still break, rather than run off a phone.
 */
function whole(title: string) {
  return title.split(/(\s+)/).map((word, index) =>
    /\S-\S/.test(word) && word.length <= 14 ? (
      <span key={index} className="whitespace-nowrap">
        {word}
      </span>
    ) : (
      word
    ),
  );
}

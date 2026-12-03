"use client";

import { useState } from "react";

import { siteLimits } from "@/features/sites/config";

import type { InfoQuestion } from "../engine/config";
import { isAnswered } from "../sections";

const field =
  "w-full rounded-xl border border-black/10 bg-white px-3 text-[16px] outline-none focus:border-black/40";

/**
 * Her questions and answers (Higani point 11), in one of her informative
 * sections: each answer folds under its question on her page. A question
 * without its answer stays in her draft, and is not shown.
 */
export function QuestionsFields({
  value,
  onChange,
  focusFirst = false,
}: {
  value: InfoQuestion[];
  /** `key`: typing in one field is one step of her history. */
  onChange: (questions: InfoQuestion[], key?: string) => void;
  /** Just added: her first question is ready to type. */
  focusFirst?: boolean;
}) {
  const [added, setAdded] = useState<string | null>(null);
  const update = (
    id: string,
    patch: Partial<Omit<InfoQuestion, "id">>,
    key: string,
  ) =>
    onChange(
      value.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      `question.${id}.${key}`,
    );
  const add = () => {
    const question = newQuestion();
    setAdded(question.id);
    onChange([...value, question]);
  };
  const raise = (index: number) =>
    onChange(
      value.map((item, at) =>
        at === index - 1
          ? value[index]!
          : at === index
            ? value[index - 1]!
            : item,
      ),
    );

  return (
    <div className="flex flex-col gap-3">
      {value.length ? (
        <ol aria-label="Questions" className="flex flex-col gap-3">
          {value.map((item, index) => {
            const n = index + 1;
            return (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-2xl border border-black/10 bg-white/60 p-3"
              >
                <input
                  aria-label={`Question ${n}`}
                  placeholder="Votre question"
                  value={item.question}
                  maxLength={siteLimits.infoQuestion}
                  autoFocus={item.id === added || (focusFirst && index === 0)}
                  onChange={(event) =>
                    update(
                      item.id,
                      { question: event.target.value },
                      "question",
                    )
                  }
                  className={`${field} h-11`}
                />
                <textarea
                  aria-label={`Réponse ${n}`}
                  placeholder="Ta réponse, en quelques phrases"
                  value={item.answer}
                  rows={3}
                  maxLength={siteLimits.infoAnswer}
                  onChange={(event) =>
                    update(item.id, { answer: event.target.value }, "answer")
                  }
                  className={`${field} resize-y py-2.5 leading-snug`}
                />
                {!isAnswered(item) ? (
                  <p className="text-[12.5px] text-black/60">
                    Affichée dès qu’elle a sa réponse.
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-1">
                  {index > 0 ? (
                    <button
                      type="button"
                      aria-label={`Monter la question ${n}`}
                      onClick={() => raise(index)}
                      className="min-h-11 cursor-pointer rounded-xl px-3 text-[14px] text-black/60 hover:bg-black/5"
                    >
                      Monter
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Retirer la question ${n}`}
                    onClick={() =>
                      onChange(value.filter((other) => other.id !== item.id))
                    }
                    className="min-h-11 cursor-pointer rounded-xl px-3 text-[14px] text-black/60 hover:bg-black/5"
                  >
                    Retirer
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {value.length < siteLimits.infoQuestions ? (
        <button
          type="button"
          onClick={add}
          className="min-h-11 cursor-pointer self-start rounded-xl border border-black/15 px-4 text-[14px] font-medium hover:bg-black/5"
        >
          Ajouter une question
        </button>
      ) : (
        <p className="text-[12.5px] text-black/60">
          {siteLimits.infoQuestions} questions au plus.
        </p>
      )}
    </div>
  );
}

export function newQuestion(): InfoQuestion {
  return { id: crypto.randomUUID().slice(0, 8), question: "", answer: "" };
}

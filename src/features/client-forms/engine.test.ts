import { describe, expect, it } from "vitest";

import {
  cleanDraft,
  draftProblems,
  keptAnswers,
  missingAnswers,
  nextId,
  tidy,
  visibleFields,
} from "./engine";
import { formDraftSchema } from "./schemas";
import { starts } from "./starts";
import type { FormFieldDto } from "./types";

const field = (change: Partial<FormFieldDto> & { id: string }) => ({
  type: "short_text" as const,
  label: "Question",
  required: true,
  help: null,
  showIf: null,
  ...change,
});
const fields: FormFieldDto[] = [
  field({ id: "q1", type: "boolean" }),
  field({ id: "q2", showIf: { field: "q1", equals: true } }),
  field({
    id: "q3",
    type: "single_choice",
    options: [
      { id: "c1", label: "Matin" },
      { id: "c2", label: "Soir" },
    ],
    showIf: { field: "q1", equals: false },
  }),
  field({ id: "q4", showIf: { field: "q3", equals: "c2" }, required: false }),
  field({ id: "q5", type: "attestation", attestationText: "Je confirme." }),
];

describe("what is asked", () => {
  it("follows the answers, and a question that hangs from a hidden one is hidden", () => {
    const ids = (answers: Record<string, string | boolean>) =>
      visibleFields(fields, answers).map(({ id }) => id);
    expect(ids({})).toEqual(["q1", "q5"]);
    expect(ids({ q1: false, q3: "c2" })).toEqual(["q1", "q3", "q4", "q5"]);
    // She changed her mind on the first one: q3 left, and q4 with it.
    expect(ids({ q1: true, q3: "c2" })).toEqual(["q1", "q2", "q5"]);
  });

  it("never keeps an answer to a hidden question, nor an empty one", () => {
    expect(
      keptAnswers(fields, { q1: false, q2: "caché", q3: "c1", q5: false }),
    ).toEqual({ q1: false, q3: "c1" });
    expect(keptAnswers(fields, { q1: true, q2: "   " })).toEqual({ q1: true });
  });

  it("« Non » is an answer; an unticked agreement is not", () => {
    expect(Object.keys(missingAnswers(fields, { q1: false }))).toEqual([
      "q3",
      "q5",
    ]);
    expect(missingAnswers(fields, { q1: false, q3: "c1", q5: true })).toEqual(
      {},
    );
  });
});

describe("what is written", () => {
  it("lets go of a condition its question no longer allows", () => {
    const [first, second, third] = fields;
    // The answer it waited for is gone.
    const without = { ...third!, options: [{ id: "c1", label: "Matin" }] };
    expect(
      tidy([first!, without, fields[3]!]).map(({ showIf }) => showIf),
    ).toEqual([null, third!.showIf, null]);
    // The question it depends on now comes after.
    expect(tidy([second!, first!])[0]!.showIf).toBeNull();
  });

  it("is sent as PostgreSQL wants it: only what its kind has", () => {
    const draft = cleanDraft({
      title: "  Avant  ",
      intro: "",
      review: "professional",
      frequency: { kind: "every_appointment" },
      fields: [
        // Changed from a choice to a free answer: its choices do not follow.
        field({ id: "q1", options: [{ id: "c1", label: "Oui" }], help: " " }),
        field({
          id: "q2",
          type: "single_choice",
          options: [
            { id: "c1", label: " A " },
            { id: "c2", label: "  " },
            { id: "c3", label: "B" },
          ],
        }),
        field({ id: "q3", showIf: { field: "q2", equals: "c2" } }),
      ],
    });
    expect(draft.title).toBe("Avant");
    expect(draft.fields[0]).not.toHaveProperty("options");
    expect(draft.fields[0]!.help).toBeNull();
    expect(draft.fields[1]!.options).toEqual([
      { id: "c1", label: "A" },
      { id: "c3", label: "B" },
    ]);
    expect(draft.fields[2]!.showIf).toBeNull();
  });

  it("says what is missing before asking the server", () => {
    const base = starts[0]!.draft;
    const one = (change: Partial<FormFieldDto>) =>
      draftProblems({ ...base, fields: [field({ id: "q1", ...change })] });
    expect(draftProblems({ ...base, title: " " })).toHaveProperty("title");
    expect(one({ label: " " })).toHaveProperty("q1");
    expect(one({ type: "attestation" })).toHaveProperty("q1");
    const choice = (...labels: string[]) =>
      one({
        type: "single_choice",
        options: labels.map((label, i) => ({ id: `c${i}`, label })),
      });
    expect(choice("A", " ")).toHaveProperty("q1");
    expect(choice("A", "a ")).toHaveProperty("q1");
    expect(choice("A", "B")).toEqual({});
  });

  it("never gives an id twice, even after a removal", () => {
    expect(nextId("q", [{ id: "q1" }, { id: "q7" }, { id: "souci" }])).toBe(
      "q8",
    );
    expect(nextId("c", [])).toBe("c1");
  });
});

describe("the forms ready to use", () => {
  it.each(starts.map(({ trade, draft }) => [trade, draft] as const))(
    "%s: accepted as it is, and asks nothing about health",
    (_, draft) => {
      expect(draftProblems(draft)).toEqual({});
      expect(cleanDraft(draft)).toEqual(draft);
      expect(formDraftSchema.safeParse(draft).success).toBe(true);
      const ids = draft.fields.map(({ id }) => id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const { label, help, options } of draft.fields)
        expect(
          [label, help, ...(options ?? []).map((o) => o.label)].join(" "),
        ).not.toMatch(/allerg|traitement|enceinte|grossesse|maladie|santé/i);
    },
  );
});

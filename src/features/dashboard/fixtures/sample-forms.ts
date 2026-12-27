import { cleanDraft } from "@/features/client-forms/engine";
import type { FormsActions } from "@/features/client-forms/forms-actions";
import { starts } from "@/features/client-forms/starts";
import type {
  FormDraft,
  FormTemplateDto,
  ProFormAssignmentDto,
} from "@/features/client-forms/types";

import { SAMPLE_TODAY, sampleInstant, sampleWeek } from "./sample-week";

const id = (index: number) =>
  `00000000-0000-4000-9100-${String(index).padStart(12, "0")}`;
const NOW = sampleInstant(SAMPLE_TODAY, "14:05");

/** Invented forms kept in memory: written, sent and read for real. */
export function sampleForms(some: boolean) {
  let last = 0;
  const publish = (template: FormTemplateDto): FormTemplateDto => ({
    ...template,
    status: "active",
    draftVersion: template.draftVersion + 1,
    published: [
      {
        versionId: id(++last),
        number: template.published.length + 1,
        publishedAt: NOW,
      },
      ...template.published,
    ],
  });
  const make = (draft: FormDraft): FormTemplateDto => ({
    templateId: id(++last),
    status: "draft",
    draftVersion: 1,
    draft: cleanDraft(draft),
    published: [],
  });
  const [, hair, , rest, , photo] = starts.map(({ draft }) => draft);
  let templates = some
    ? [publish(make(hair!)), publish(make(rest!)), make(photo!)]
    : [];

  // One visit already answered, for whoever opens it.
  const answered = sampleWeek.appointments.find(
    ({ client }) => client.displayName === "Jade Fournier",
  );
  const visits = new Map<string, ProFormAssignmentDto[]>();
  if (some && answered)
    visits.set(answered.id, [
      {
        assignmentId: id(++last),
        title: rest!.title,
        versionNumber: 1,
        status: "submitted",
        sentAt: NOW,
        expiresAt: answered.startsAt,
        review: "professional",
        version: 2,
        reviewedAt: null,
        submission: {
          submittedAt: NOW,
          fields: rest!.fields,
          answers: [
            { fieldId: "pression", value: "c2" },
            { fieldId: "zones", value: "Les épaules surtout, pas les pieds." },
            { fieldId: "ambiance", value: "c1" },
            {
              fieldId: "accord",
              value: true,
              attestedText: rest!.fields.at(-1)!.attestationText!,
              attestedAt: NOW,
            },
          ],
        },
      },
    ]);
  const spaces = new Set<string>();

  const ok = <T>(data: T) =>
    new Promise<{ ok: true; data: T }>((done) =>
      setTimeout(() => done({ ok: true, data }), 350),
    );
  const put = (template: FormTemplateDto) => {
    templates = templates.some((t) => t.templateId === template.templateId)
      ? templates.map((t) =>
          t.templateId === template.templateId ? template : t,
        )
      : [template, ...templates];
    return ok(template);
  };
  const find = (input: unknown) =>
    templates.find(
      ({ templateId }) =>
        templateId === (input as { templateId: string }).templateId,
    )!;
  const settle = (
    input: unknown,
    next: Partial<ProFormAssignmentDto>,
  ): Promise<{ ok: true; data: ProFormAssignmentDto }> => {
    const { assignmentId } = input as { assignmentId: string };
    for (const [visit, items] of visits) {
      const item = items.find((one) => one.assignmentId === assignmentId);
      if (!item) continue;
      const changed = { ...item, ...next, version: item.version + 1 };
      visits.set(
        visit,
        items.map((one) => (one === item ? changed : one)),
      );
      return ok(changed);
    }
    throw new Error("Unknown form");
  };
  const clientOf = (input: unknown) => {
    const { clientId } = input as { clientId: string };
    return sampleWeek.appointments.find(({ client }) => client.id === clientId)!
      .client;
  };
  const emailOf = (name: string) =>
    `${name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^a-z ]/g, "")
      .replaceAll(" ", ".")}@exemple.fr`;
  const access = (clientId: string, name: string) => ({
    clientId,
    granted: spaces.has(clientId),
    email: spaces.has(clientId) ? emailOf(name) : null,
    grantedAt: spaces.has(clientId) ? NOW : null,
    withdrawn: false,
  });

  const actions: FormsActions = {
    createFormTemplateAction: (input) =>
      put(make((input as { draft: FormDraft }).draft)),
    readFormTemplateAction: (input) => ok(find(input)),
    saveFormDraftAction: (input) => {
      const template = find(input);
      return put({
        ...template,
        draft: (input as { draft: FormDraft }).draft,
        draftVersion: template.draftVersion + 1,
      });
    },
    publishFormTemplateAction: (input) => put(publish(find(input))),
    readVisitFormsAction: (input) => {
      const { appointmentId } = input as { appointmentId: string };
      return ok({
        businessId: id(0),
        appointmentId,
        clientName: "",
        assignments: visits.get(appointmentId) ?? [],
        templates: templates
          .filter(({ published }) => published.length)
          .map(({ draft, published }) => ({
            templateVersionId: published[0]!.versionId,
            title: draft.title,
            versionNumber: published[0]!.number,
          })),
      });
    },
    assignVisitFormAction: (input) => {
      const { appointmentId, templateVersionId } = input as Record<
        string,
        string
      >;
      const { draft } = templates.find(({ published }) =>
        published.some(({ versionId }) => versionId === templateVersionId),
      )!;
      const item: ProFormAssignmentDto = {
        assignmentId: id(++last),
        title: draft.title,
        versionNumber: 1,
        status: "assigned",
        sentAt: NOW,
        expiresAt: null,
        review: draft.review,
        version: 1,
        submission: null,
        reviewedAt: null,
      };
      visits.set(appointmentId!, [...(visits.get(appointmentId!) ?? []), item]);
      return ok(item);
    },
    revokeVisitFormAction: (input) => settle(input, { status: "revoked" }),
    reviewVisitFormAction: (input) =>
      settle(input, { status: "completed", reviewedAt: NOW }),
    getClientRecordAction: (input) => {
      const { id: clientId, displayName } = clientOf(input);
      const [firstName, ...rest] = displayName.split(" ");
      return ok({
        id: clientId,
        displayName,
        firstName: firstName!,
        lastName: rest.join(" ") || null,
        email: emailOf(displayName),
        phone: "06 39 98 07 21",
        version: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
    },
    getClientHubAccessAction: (input) => {
      const { id: clientId, displayName } = clientOf(input);
      return ok(access(clientId, displayName));
    },
    setClientHubAccessAction: (input) => {
      const { id: clientId, displayName } = clientOf(input);
      spaces.add(clientId);
      return ok(access(clientId, displayName));
    },
  };
  return { actions, list: () => templates };
}

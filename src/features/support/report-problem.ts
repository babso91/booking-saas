import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";

import type { ConfiguredTransport } from "@/features/notifications/transport";
import {
  escapeHtml,
  singleLine,
} from "@/features/notifications/templates/render";

// "Signaler un problème" (point 213): a pro's remark, mailed to the operator.
export const reportProblemSchema = z.object({
  message: z.string().trim().min(3).max(4000),
  /** The page or screen she reports from. */
  where: z.string().trim().max(300).optional(),
});

export type ProblemReport = z.output<typeof reportProblemSchema>;

export type Reporter = {
  userId: string;
  businessId: string;
  businessName: string | null;
  role: string;
  email: string | null;
};

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
// shortcut: per server instance, so a few more can slip through across instances; move to a table if it is ever abused.
const recent = new Map<string, number[]>();

/** Counts this attempt; false once she sent 5 reports within the hour. */
export function allowReport(userId: string, now = Date.now()) {
  const kept = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (kept.length >= MAX_PER_WINDOW) {
    recent.set(userId, kept);
    return false;
  }
  kept.push(now);
  recent.set(userId, kept);
  return true;
}

/** Sends one report; throws the transport's error when it is not accepted. */
export async function sendProblemReport(
  mail: ConfiguredTransport,
  to: string,
  reporter: Reporter,
  report: ProblemReport,
  now = new Date(),
) {
  const business = singleLine(reporter.businessName ?? "") || "(sans nom)";
  const facts: [string, string][] = [
    ["Établissement", `${business} (${reporter.businessId})`],
    ["Compte", `${reporter.email ?? "(sans e-mail)"} (${reporter.userId})`],
    ["Rôle", reporter.role],
    ["Écran", singleLine(report.where ?? "") || "(non précisé)"],
    ["Date", now.toISOString()],
  ];
  const text = `${facts.map(([k, v]) => `${k} : ${v}`).join("\n")}\n\n${report.message}\n`;
  const html = `<table>${facts
    .map(
      ([k, v]) =>
        `<tr><td style="color:#666;padding-right:12px">${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`,
    )
    .join(
      "",
    )}</table><p style="white-space:pre-wrap">${escapeHtml(report.message)}</p>`;
  await mail.transport.send(
    {
      to,
      from: mail.from,
      ...(reporter.email ? { replyTo: reporter.email } : {}),
      subject: `Signalement · ${business}`.slice(0, 200),
      text,
      html,
      idempotencyKey: randomUUID(),
    },
    AbortSignal.timeout(10_000),
  );
}

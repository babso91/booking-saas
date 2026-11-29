"use client";

import {
  AgendaPreview,
  type AgendaPreviewProps,
} from "../fixtures/agenda-preview";
import { EcrinAgenda } from "./ecrin-agenda";

export function EcrinAgendaPreview(props: AgendaPreviewProps) {
  return <AgendaPreview {...props} Presentation={EcrinAgenda} />;
}

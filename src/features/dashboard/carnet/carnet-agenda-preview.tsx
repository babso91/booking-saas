"use client";

import {
  AgendaPreview,
  type AgendaPreviewProps,
} from "../fixtures/agenda-preview";
import { CarnetAgenda } from "./carnet-agenda";

export function CarnetAgendaPreview(props: AgendaPreviewProps) {
  return <AgendaPreview {...props} Presentation={CarnetAgenda} />;
}

"use client";

import {
  AgendaPreview,
  type AgendaPreviewProps,
} from "../fixtures/agenda-preview";
import { StudioAgenda } from "./studio-agenda";

export function StudioAgendaPreview(props: AgendaPreviewProps) {
  return <AgendaPreview {...props} Presentation={StudioAgenda} />;
}

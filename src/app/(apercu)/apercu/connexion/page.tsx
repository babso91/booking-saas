import type { Viewport } from "next";

import { LoginPreview } from "@/features/auth/fixtures/login-preview";

export const viewport: Viewport = { themeColor: "#090b11" };

export const metadata = { title: "Connexion · Aperçu" };

export default function LoginPreviewPage() {
  return <LoginPreview />;
}

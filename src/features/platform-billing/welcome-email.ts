import { renderHiganiEmail } from "@/features/notifications/templates/higani";

/** « Bienvenue dans Higani »: once, at the first verified payment, the same for Core and Signature. */
export function welcomeEmail(appUrl: string) {
  const subject = "Bienvenue dans Higani";
  const url = `${appUrl}/app`;
  return {
    subject,
    text: [
      "Bienvenue dans Higani.",
      "",
      "Ton abonnement est actif. Ouvre ton espace :",
      url,
      "",
      "— L’équipe Higani",
    ].join("\n"),
    html: renderHiganiEmail(
      {
        subject,
        preheader: "Ton abonnement est actif. Ton espace t’attend.",
        header: { name: "bienvenue", alt: "Te voilà chez toi" },
        title: "Bienvenue.",
        italic: "La suite t’appartient.",
        lines: ["Ton abonnement est actif. Ton espace t’attend."],
        button: { label: "Ouvrir Higani", url },
        note: "Tu reçois cet e-mail parce que tu viens de t’abonner à Higani.",
        animated: true,
      },
      appUrl,
    ),
  };
}

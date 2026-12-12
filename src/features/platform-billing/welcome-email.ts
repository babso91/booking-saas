// « Bienvenue dans Higani »: sent once, at her first verified payment, the
// same for Core and Signature. The email is Higani's animated signature
// (public/email/bienvenue-higani.gif, built by scripts/welcome-signature)
// and one real button: images are often blocked at first, the button is not.
// Cloud fills {{appUrl}} and {{gifUrl}} with absolute URLs and sends it.
// Inline styles only: no <style>, no web font (Gmail, Outlook).

export const welcomeEmail = {
  subject: "Bienvenue dans Higani",
  preheader: "Ton abonnement est actif. Ton espace t’attend.",
  alt: "Higani — L’équipe Higani te souhaite la bienvenue.",
  text: [
    "Bienvenue dans Higani.",
    "",
    "Ton abonnement est actif. Ouvre ton espace :",
    "{{appUrl}}/app",
    "",
    "— L’équipe Higani",
  ].join("\n"),
  html: `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Bienvenue dans Higani</title>
</head>
<body style="margin:0;padding:0;background:#F3F1EC;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Ton abonnement est actif. Ton espace t’attend.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F1EC;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#0A0A0C;border-radius:22px;">
<tr><td style="padding:0;border-radius:22px 22px 0 0;overflow:hidden;">
<a href="{{appUrl}}/app" style="text-decoration:none;"><img src="{{gifUrl}}" width="600" alt="Higani — L’équipe Higani te souhaite la bienvenue." style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:22px 22px 0 0;color:#FFFFFF;font-family:Helvetica,Arial,sans-serif;font-size:16px;background:#0A0A0C;"></a>
</td></tr>
<tr><td align="left" style="padding:8px 24px 28px 92px;font-family:Helvetica,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="border-radius:999px;background:#FFFFFF;">
<a href="{{appUrl}}/app" style="display:inline-block;padding:13px 26px;font-family:Helvetica,Arial,sans-serif;font-size:15px;font-weight:bold;color:#0A0A0C;text-decoration:none;border-radius:999px;">Ouvrir Higani</a>
</td>
</tr></table>
</td></tr>
</table>
<p style="margin:16px 0 0;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#8A877F;">Tu reçois ce mail parce que tu viens de t’abonner à Higani.</p>
</td></tr>
</table>
</body>
</html>`,
};

// Sharing her site (Higani point 179). Every share of her site (copy,
// channels, and her QR code later: point 30) takes its address from
// siteAddress, and from nowhere else: the day each business has a permanent
// public address, it changes here only.

export function siteAddress(slug: string, origin: string) {
  return `${origin}/b/${encodeURIComponent(slug)}`;
}

/** What is read, and typed by hand: the address without its scheme. */
export const readableAddress = (url: string) => url.replace(/^https?:\/\//, "");

/** Her own words first: what she may change before sending. */
export const defaultMessage = (name: string) =>
  `Réservez en ligne chez ${name} :`;

/** Her words, then her address, on its own line: apps make it a link. */
export const withAddress = (message: string, url: string) =>
  [message.trim(), url].filter(Boolean).join("\n");

/**
 * Apps that open on a message ready to send, by their own public links:
 * nothing is loaded from them until she taps.
 */
export function shareChannels(share: {
  url: string;
  message: string;
  subject: string;
}) {
  const text = encodeURIComponent(withAddress(share.message, share.url));
  return [
    {
      id: "whatsapp",
      label: "WhatsApp",
      href: `https://wa.me/?text=${text}`,
      external: true,
    },
    // « ?& » : read by both iOS and Android.
    { id: "sms", label: "SMS", href: `sms:?&body=${text}`, external: false },
    {
      id: "email",
      label: "E-mail",
      href: `mailto:?subject=${encodeURIComponent(share.subject)}&body=${text}`,
      external: false,
    },
    // Facebook takes the address only; she writes her text there.
    {
      id: "facebook",
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(share.url)}`,
      external: true,
    },
  ] as const;
}

/** Networks where a link lives in her profile: no link can fill it for her. */
export const profileNetworks = [
  {
    id: "instagram",
    label: "Instagram",
    where: "Modifier le profil, puis Liens, puis Ajouter un lien externe.",
  },
  {
    id: "tiktok",
    label: "TikTok",
    where:
      "Modifier le profil, puis Site web ou Lien, si TikTok le propose sur ton compte.",
  },
] as const;

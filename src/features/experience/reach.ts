import type {
  ContactKind,
  SiteLink,
  SiteLinkNetwork,
} from "@/features/sites/links";

import type { Practical } from "./engine/config";
import { telHref, whatsappHref } from "./practical";

// How to reach her from her site (Higani points 3 and 4): her contact
// channels and her links elsewhere, from what she typed in her studio.
// Only what reads as a real address is linked; the rest is not shown.

const NETWORKS: Record<
  SiteLinkNetwork,
  { label: string; handle?: string; hint: string }
> = {
  instagram: {
    label: "Instagram",
    handle: "https://www.instagram.com/",
    hint: "@nom ou adresse",
  },
  tiktok: {
    label: "TikTok",
    handle: "https://www.tiktok.com/@",
    hint: "@nom ou adresse",
  },
  facebook: {
    label: "Facebook",
    handle: "https://www.facebook.com/",
    hint: "nom de la page ou adresse",
  },
  linkedin: { label: "LinkedIn", hint: "adresse du profil" },
  youtube: {
    label: "YouTube",
    handle: "https://www.youtube.com/@",
    hint: "@nom ou adresse",
  },
  pinterest: {
    label: "Pinterest",
    handle: "https://www.pinterest.com/",
    hint: "@nom ou adresse",
  },
  website: { label: "Site web", hint: "adresse de ton site" },
  other: { label: "Autre lien", hint: "adresse" },
};

export const networkLabel = (network: SiteLinkNetwork) =>
  NETWORKS[network].label;
export const networkHint = (network: SiteLinkNetwork) => NETWORKS[network].hint;

/**
 * Where a link leads, or null when what she typed is not an address: her
 * @name on a network that has one, an address with or without https://.
 * Only http(s) to a real host name, never another scheme.
 */
export function linkHref(link: Pick<SiteLink, "network" | "url">) {
  const raw = link.url.trim();
  if (!raw) return null;
  const handle = /^@?([\p{L}\p{N}._-]{1,60})$/u.exec(raw);
  const base = NETWORKS[link.network].handle;
  const candidate =
    handle && base
      ? base + handle[1]
      : /^[a-z][a-z0-9+.-]*:/i.test(raw)
        ? raw
        : `https://${raw}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!/^[^.\s]+(\.[^.\s]+)+$/.test(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Its name on her page: the network, her own name for « other », else its site. */
export function linkLabel(link: SiteLink, href: string) {
  if (link.network !== "other") return networkLabel(link.network);
  return link.label?.trim() || new URL(href).hostname.replace(/^www\./, "");
}

/** Her links that lead somewhere, in her order. */
export function shownLinks(links: readonly SiteLink[] | undefined) {
  return (links ?? []).flatMap((link) => {
    const href = linkHref(link);
    return href ? [{ href, label: linkLabel(link, href) }] : [];
  });
}

export type ContactChannel = {
  kind: ContactKind;
  /** What the link says. */
  label: string;
  /** The channel's name, beside « Me contacter ». */
  name: string;
  /** Her number, address or @name, for assistive technologies. */
  text: string;
  href: string;
};

/**
 * Her Instagram name, when her first Instagram link leads to a profile:
 * the same address her page links to, read back. Instagram's own rule
 * (letters, digits, « . » and « _ », 30 at most), else null: a message
 * link to a name Instagram cannot have would open nothing.
 */
export function instagramHandle(links: readonly SiteLink[] | undefined) {
  const link = links?.find((item) => item.network === "instagram");
  const href = link ? linkHref(link) : null;
  if (!href) return null;
  const url = new URL(href);
  const profile = /^\/([A-Za-z0-9._]{1,30})\/?$/.exec(url.pathname);
  return /^(www\.|m\.)?instagram\.com$/.test(url.hostname) && profile
    ? profile[1]!
    : null;
}

/** Her channels she filled in, by kind (Instagram messages from her profile link). */
function filledChannels(
  practical: Practical | undefined,
  links?: readonly SiteLink[],
): Partial<Record<ContactKind, ContactChannel>> {
  const filled: Partial<Record<ContactKind, ContactChannel>> = {};
  const handle = instagramHandle(links);
  if (handle)
    filled.instagram = {
      kind: "instagram",
      label: "Message Instagram",
      name: "Instagram",
      text: `@${handle}`,
      href: `https://ig.me/m/${handle}`,
    };
  const whatsapp = practical?.whatsapp?.trim();
  const chat = whatsappHref(whatsapp);
  if (whatsapp && chat)
    filled.whatsapp = {
      kind: "whatsapp",
      label: "WhatsApp",
      name: "WhatsApp",
      text: whatsapp,
      href: chat,
    };
  const phone = practical?.phone.trim();
  if (phone)
    filled.phone = {
      kind: "phone",
      label: "Appeler",
      name: "Téléphone",
      text: phone,
      href: telHref(phone),
    };
  const email = practical?.email.trim();
  if (email)
    filled.email = {
      kind: "email",
      label: "Écrire",
      name: "E-mail",
      text: email,
      href: `mailto:${email}`,
    };
  return filled;
}

/** Her channels, those she filled in: call, WhatsApp, write. */
export function contactChannels(practical: Practical | undefined) {
  const filled = filledChannels(practical);
  return (["phone", "whatsapp", "email"] as const).flatMap((kind) =>
    filled[kind] ? [filled[kind]] : [],
  );
}

/** Which of her channels can be offered in « Me contacter » (her studio). */
export function availableContactKinds(
  practical: Practical | undefined,
  links: readonly SiteLink[] | undefined,
) {
  return new Set(
    Object.keys(filledChannels(practical, links)) as ContactKind[],
  );
}

/**
 * « Me contacter »: the channels she chose, in her order (the first is her
 * main one), those still filled in only. Empty: no button.
 */
export function chosenContacts(config: {
  practical?: Practical;
  links?: readonly SiteLink[];
  contact?: readonly ContactKind[];
}) {
  const filled = filledChannels(config.practical, config.links);
  return (config.contact ?? []).flatMap((kind) =>
    filled[kind] ? [filled[kind]] : [],
  );
}

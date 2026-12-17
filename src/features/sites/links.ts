// Her links elsewhere (Higani point 3): the networks a link can be, in the
// order her studio offers them. No network is imposed; none is required.

export const siteLinkNetworks = [
  "instagram",
  "tiktok",
  "facebook",
  "linkedin",
  "youtube",
  "pinterest",
  "website",
  "other",
] as const;

export type SiteLinkNetwork = (typeof siteLinkNetworks)[number];

/** Her direct channels for « Me contacter », in the order her studio offers them. */
export const contactKinds = [
  "instagram",
  "whatsapp",
  "phone",
  "email",
] as const;

export type ContactKind = (typeof contactKinds)[number];

export type SiteLink = {
  network: SiteLinkNetwork;
  /** What she typed: an address, or her @name on that network. */
  url: string;
  /** Its name, for « other ». */
  label?: string;
};

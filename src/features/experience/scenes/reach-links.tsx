"use client";

import { cn } from "@/lib/cn";

import { Detail, useEngine } from "../engine/engine";
import {
  chosenContacts,
  contactChannels,
  shownLinks,
  type ContactChannel,
} from "../reach";

const link =
  "inline-flex min-h-11 items-center underline decoration-[var(--u-line)] underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";

/**
 * Her channels (call, WhatsApp, write) and her links elsewhere, in her
 * universe's words (Higani points 3 and 4): at the foot of her page and in
 * her menu, one tap from anywhere. Nothing when she filled in nothing.
 */
export function ReachLinks({ className }: { className?: string }) {
  const { config } = useEngine();
  const chosen = chosenContacts(config);
  const channels = chosen.length ? [] : contactChannels(config.practical);
  const links = shownLinks(config.links);
  if (!chosen.length && !channels.length && !links.length) return null;
  return (
    <div className={cn("flex flex-col", className)}>
      {chosen.length ? <ContactMe channels={chosen} /> : null}
      {channels.length ? (
        <ul aria-label="Contact" className="flex flex-wrap gap-x-6">
          {channels.map((channel) => (
            <li key={channel.kind}>
              <a
                href={channel.href}
                aria-label={`${channel.label}, ${channel.text}`}
                className={link}
                {...outside(channel)}
              >
                <Detail>{channel.label}</Detail>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {links.length ? (
        <ul aria-label="Réseaux et liens" className="flex flex-wrap gap-x-6">
          {links.map((item, position) => (
            <li key={position}>
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={link}
              >
                <Detail>{item.label}</Detail>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Messaging apps open beside her page; a call or an e-mail opens in place. */
const outside = (channel: ContactChannel) =>
  channel.kind === "whatsapp" || channel.kind === "instagram"
    ? { target: "_blank", rel: "noopener noreferrer" }
    : {};

/**
 * « Me contacter »: her main channel one tap away, the others she chose
 * beside it, in her order.
 */
function ContactMe({ channels }: { channels: ContactChannel[] }) {
  const [main, ...others] = channels as [ContactChannel, ...ContactChannel[]];
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 pb-2">
      <a
        href={main.href}
        aria-label={`Me contacter, ${main.name}, ${main.text}`}
        className="inline-flex min-h-12 items-center gap-2 rounded-full border border-current px-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        {...outside(main)}
      >
        <Detail>Me contacter</Detail>
        <span aria-hidden="true" className="text-[var(--u-muted)]">
          <Detail>· {main.name}</Detail>
        </span>
      </a>
      {others.length ? (
        <ul
          aria-label="Autres moyens de me contacter"
          className="flex flex-wrap gap-x-6"
        >
          {others.map((channel) => (
            <li key={channel.kind}>
              <a
                href={channel.href}
                aria-label={`${channel.label}, ${channel.text}`}
                className={link}
                {...outside(channel)}
              >
                <Detail>{channel.label}</Detail>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

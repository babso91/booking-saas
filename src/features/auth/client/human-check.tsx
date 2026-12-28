"use client";

import { useCallback, useEffect, useRef } from "react";

type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
};
const turnstile = () =>
  (window as unknown as { turnstile?: Turnstile }).turnstile;

// Cloudflare asks for this exact address, never a copy.
const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const LOAD_TIMEOUT_MS = 10_000;

let loading: Promise<Turnstile | undefined> | undefined;

/** Undefined when Cloudflare cannot be reached; the next call tries again. */
function load(): Promise<Turnstile | undefined> {
  loading ??= new Promise<Turnstile | undefined>((resolve) => {
    const script = document.createElement("script");
    const done = () => {
      window.clearTimeout(timer);
      const api = turnstile();
      if (!api) {
        script.remove();
        loading = undefined;
      }
      resolve(api);
    };
    const timer = window.setTimeout(done, LOAD_TIMEOUT_MS);
    script.src = SCRIPT;
    script.async = true;
    script.onload = done;
    script.onerror = done;
    document.head.append(script);
  });
  return loading;
}

/**
 * Cloudflare Turnstile, asked for by Supabase Auth on every sign-in, sign-up
 * and recovery email once it is turned on there. `prove()` gives a token, good
 * for one request, or undefined (Auth then answers `captcha_failed`). `field`
 * must be on the page: it stays empty unless Cloudflare wants a tap.
 *
 * Without NEXT_PUBLIC_TURNSTILE_SITE_KEY nothing is loaded nor asked.
 */
export function useHumanCheck() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const container = useRef<HTMLDivElement | null>(null);
  const stop = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (siteKey) void load();
  }, [siteKey]);

  const attach = useCallback((node: HTMLDivElement | null) => {
    // Its place left the page: whoever waits for the answer is let go.
    if (!node) stop.current?.();
    container.current = node;
  }, []);

  async function prove(): Promise<string | undefined> {
    if (!siteKey) return undefined;
    const api = await load();
    const place = container.current;
    if (!api || !place) return undefined;
    stop.current?.();

    return new Promise((resolve) => {
      const settle = (token?: string) => {
        stop.current = undefined;
        delete place.dataset.asking;
        resolve(token);
        // Not from inside its own callback.
        window.setTimeout(() => api.remove(widget));
      };
      stop.current = settle;
      const widget = api.render(place, {
        sitekey: siteKey,
        appearance: "interaction-only",
        size: "flexible",
        theme: "dark",
        language: "fr",
        retry: "never",
        "refresh-expired": "never",
        "response-field": false,
        callback: settle,
        "error-callback": () => {
          settle();
          return true;
        },
        "timeout-callback": () => settle(),
        "unsupported-callback": () => settle(),
        "before-interactive-callback": () => {
          place.dataset.asking = "true";
        },
      });
    });
  }

  const field = siteKey ? (
    // Out of the flow until there is something to tap.
    <div ref={attach} className="absolute data-asking:static" />
  ) : null;

  return { prove, field };
}

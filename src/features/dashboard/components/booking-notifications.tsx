"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { dateOf, formatFullDate, timeOf } from "@/features/agenda/client/dates";
import { useFinish } from "@/features/appearance/components/finish-provider";
import { BellIcon, ChevronRightIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { contrast } from "@/lib/color/contrast";
import type {
  BookingNotification,
  BookingNotificationFeed,
} from "@/features/notifications/pro-bookings";

const endpoint = "/api/dashboard/notifications";
const Context = createContext<{
  unread: number;
  open: boolean;
  show: (trigger: HTMLButtonElement) => void;
} | null>(null);

export function BookingNotifications({
  membershipId,
  sample,
  children,
}: {
  membershipId?: string;
  sample?: BookingNotification[];
  children: ReactNode;
}) {
  const [feed, setFeed] = useState<BookingNotificationFeed>(() => ({
    unread: sample?.filter((item) => !item.read).length ?? 0,
    items: sample,
  }));
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [writing, setWriting] = useState(false);
  const request = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const refresh = useCallback(
    async (includeItems: boolean) => {
      if (!membershipId) return;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      try {
        const response = await fetch(
          endpoint + (includeItems ? "?feed=1" : ""),
          {
            headers: { "X-Higani-Membership": membershipId },
            signal: controller.signal,
          },
        );
        if (response.status === 403 && !controller.signal.aborted) {
          setFeed({ unread: 0 });
        }
        if (!response.ok) throw new Error();
        const next = (await response.json()) as BookingNotificationFeed;
        if (controller.signal.aborted) return;
        setFeed(next);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    },
    [membershipId],
  );

  useEffect(() => {
    if (!membershipId) return;
    function check() {
      if (document.visibilityState === "visible") void refresh(open);
    }
    check();
    const timer = window.setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      request.current?.abort();
    };
  }, [membershipId, open, refresh]);

  async function markRead(ids: string[]) {
    if (!ids.length || writing) return;
    if (!membershipId) {
      const items = (feed.items ?? []).map((item) =>
        ids.includes(item.id) ? { ...item, read: true } : item,
      );
      setFeed({ items, unread: items.filter((item) => !item.read).length });
      return;
    }
    setWriting(true);
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          "X-Higani-Membership": membershipId,
        },
        body: JSON.stringify({ ids }),
      });
      if (!response.ok) throw new Error();
      await refresh(open);
    } catch {
      setFailed(true);
    } finally {
      setWriting(false);
    }
  }

  const unreadIds =
    feed.items?.filter((item) => !item.read).map((item) => item.id) ?? [];
  return (
    <Context.Provider
      value={{
        unread: feed.unread,
        open,
        show: (button) => {
          trigger.current = button;
          setOpen(true);
        },
      }}
    >
      {children}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        returnFocus={trigger}
        origin={trigger}
        title="Notifications"
        description={
          feed.unread
            ? `${feed.unread} non lue${feed.unread > 1 ? "s" : ""}`
            : "Réservations en ligne"
        }
      >
        {failed && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-ink">
            <p role="status">Impossible de mettre à jour tes notifications.</p>
            <button
              type="button"
              className="min-h-11 cursor-pointer underline"
              onClick={() => void refresh(true)}
            >
              Réessayer
            </button>
          </div>
        )}
        {feed.items === undefined && !failed && (
          <p role="status" className="text-sm text-ink-soft">
            Chargement…
          </p>
        )}
        {feed.items?.length === 0 && (
          <p className="text-sm text-ink-soft">
            Les prochaines réservations en ligne apparaîtront ici.
          </p>
        )}
        {unreadIds.length > 0 && (
          <button
            type="button"
            disabled={writing}
            className="mb-2 min-h-11 cursor-pointer text-sm text-ink underline underline-offset-4 disabled:opacity-60"
            onClick={() => void markRead(unreadIds)}
          >
            Marquer la liste comme lue
          </button>
        )}
        <ul className="flex flex-col gap-2">
          {feed.items?.map((item) => (
            <li key={item.id}>
              <Link
                href={{
                  pathname: "/app",
                  query: { date: dateOf(item.startsAt), rdv: item.id },
                }}
                onClick={() => {
                  if (!item.read) void markRead([item.id]);
                  setOpen(false);
                }}
                className="glass-surface flex items-center justify-between gap-3 rounded-2xl border border-line bg-paper-raised p-3.5 text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="min-w-0">
                  <span className="block text-xs text-ink-soft">
                    {item.read
                      ? "Réservation en ligne"
                      : "Nouvelle réservation"}
                    {" · "}
                    {formatFullDate(dateOf(item.createdAt))} à{" "}
                    {timeOf(item.createdAt)}
                  </span>
                  <span className="mt-1 block font-semibold">
                    {item.service}
                  </span>
                  <span className="block text-sm text-ink-soft">
                    {formatFullDate(dateOf(item.startsAt))} à{" "}
                    {timeOf(item.startsAt)}
                  </span>
                </span>
                <ChevronRightIcon size={18} className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </Context.Provider>
  );
}

export function NotificationBell() {
  const inbox = useContext(Context);
  const { finish } = useFinish();
  if (!inbox) return null;
  const { unread, open, show } = inbox;
  const color = finish.notificationColor;
  const count = finish.notificationBadge === "count";

  return (
    <button
      type="button"
      aria-label={
        unread
          ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}`
          : "Notifications"
      }
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => show(event.currentTarget)}
      className="glass-surface relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-paper-raised text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <Crystal kind="card" />
      <BellIcon size={21} />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className={
            count
              ? "absolute top-0 right-0 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-bold ring-2 ring-paper"
              : "absolute top-1 right-1 size-2.5 rounded-full ring-2 ring-paper"
          }
          style={{
            backgroundColor: color,
            color: contrast(color, "#ffffff") >= 4.5 ? "#ffffff" : "#000000",
          }}
        >
          {count ? (unread > 99 ? "99+" : unread) : null}
        </span>
      )}
    </button>
  );
}

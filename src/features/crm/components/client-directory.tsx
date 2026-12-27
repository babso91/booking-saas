"use client";

import { useClientWords } from "@/features/experience/studio/wording";
import { Crystal } from "@/features/appearance/optics/crystal";
import { ClientNameTransition } from "@/features/dashboard/route-continuity";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  CloseIcon,
  MailIcon,
  PhoneIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/ui/icons";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import type { DraftScope } from "@/features/businesses/client/draft-scope";
import { listClientsAction } from "@/features/crm/actions/crm";
import {
  CLIENT_FILTERS,
  CLIENT_SORTS,
  type ClientFilter,
  type ClientSort,
  type DirectoryClientDto,
} from "@/features/crm/types";
import { ClientWord } from "@/features/wording/client-word";
import type { ClientWords } from "@/features/wording/model";
import { cn } from "@/lib/cn";

import { filterLabels, sortLabels } from "../client/copy";
import {
  appendUnique,
  DEFAULT_QUERY,
  directoryHref,
  directoryKeyFor,
  type DirectoryQuery,
} from "../client/directory-state";
import { groupsOf } from "../client/directory-groups";
import { dateWithYear, dayAndTime, timeLabel } from "../client/format";
import { ClientFileExport } from "./client-file-export";
import { CreateClientSheet } from "./create-client";
import { DuplicateHint } from "./duplicate-hint";
import { CrmError } from "./crm-error";
import { Monogram } from "./monogram";

const PAGE_SIZE = 25;
/** Pause after typing before searching. */
const SEARCH_DELAY_MS = 250;

type Listing = {
  /** The read these rows belong to (query, filter, sort). */
  key: string;
  clients: DirectoryClientDto[];
  totalCount: number;
  nextCursor: string | null;
  /** Year of the reference instant: other years are written out. */
  year: string;
};

const keyOf = (state: DirectoryQuery) =>
  JSON.stringify([state.query.trim(), state.filter, state.sort]);

const isCursorError = (error: UiError) =>
  error.code === "validation_error" && Boolean(error.fieldErrors?.cursor);

/**
 * What is asked for, and which read: `seq` changes with every new first
 * page (new criteria, retry, restart after a refused cursor), so an answer
 * is only ever attributed to the read that produced it.
 */
type Request = { state: DirectoryQuery; seq: number };

/**
 * Customer directory: search, filter, sort and pages of 25 from the CRM
 * read model. What is shown lives in the address. Live pagination: the
 * count is the current one, a row seen twice is shown once, and a refused
 * cursor restarts from the first page.
 *
 * Rows are only ever shown for the criteria on screen. While they are
 * re-read they say so; if that read fails they stay, marked as possibly
 * out of date, with a retry. Rows of other criteria are never shown.
 */
export function ClientDirectory({
  canManageInvoices = false,
  canRename = false,
  canExport = false,
  initial,
  scope,
  sample,
}: {
  canManageInvoices?: boolean;
  /** Owner or admin: may choose the word used for the people who book. */
  canRename?: boolean;
  /** The owner only: may take the whole file with her. */
  canExport?: boolean;
  initial: DirectoryQuery;
  /** The signed-in identity, from the server session (the way back). */
  scope: DraftScope;
  /** A preview: invented customers, its own form, the address left alone. */
  sample?: { read: typeof listClientsAction; onCreate: () => void };
}) {
  const read = sample?.read ?? listClientsAction;
  const words = useClientWords();
  const [text, setText] = useState(initial.query);
  const [request, setRequest] = useState<Request>({ state: initial, seq: 0 });
  /** Last rows read successfully (for `listing.key`). */
  const [listing, setListing] = useState<Listing | null>(null);
  /** How the last answered first-page read ended. */
  const [outcome, setOutcome] = useState<{
    seq: number;
    error: UiError | null;
  } | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | UiError>("idle");
  const [creating, setCreating] = useState(false);
  const create = sample?.onCreate ?? (() => setCreating(true));
  const latest = useRef(0);
  const reads = useRef(0);
  const firstNew = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const state = request.state;
  const key = keyOf(state);
  const change = (patch: Partial<DirectoryQuery>) =>
    setRequest((value) => ({
      state: { ...value.state, ...patch },
      seq: value.seq + 1,
    }));
  const reload = () =>
    setRequest((value) => ({ state: value.state, seq: value.seq + 1 }));

  // Typing: search after a short pause.
  useEffect(() => {
    if (text === state.query) return;
    const timer = window.setTimeout(
      () =>
        setRequest((value) => ({
          state: { ...value.state, query: text },
          seq: value.seq + 1,
        })),
      SEARCH_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [text, state.query]);

  const backKey = directoryKeyFor(scope);
  // The address follows what is shown, and the profile's "Clientes" link
  // comes back to it (Back finds it again too).
  useEffect(() => {
    if (sample) return;
    const href = directoryHref(state);
    window.history.replaceState(window.history.state, "", href);
    try {
      window.sessionStorage.setItem(backKey, href);
    } catch {
      // Storage unavailable: the profile links to the plain directory.
    }
  }, [sample, state, backKey]);

  // First page of every new read; only the latest one is ever applied.
  useEffect(() => {
    const seq = request.seq;
    latest.current = seq;
    // Which run of this effect: a run cleaned up (newer read, leaving, or
    // React re-running effects in development) never applies its answer.
    const run = (reads.current += 1);
    void callAction(() =>
      read({
        query: state.query,
        filter: state.filter,
        sort: state.sort,
        limit: PAGE_SIZE,
      }),
    ).then((result) => {
      if (run !== reads.current) return;
      setMore("idle");
      if (result.ok) {
        setListing({
          key,
          clients: result.data.clients,
          totalCount: result.data.totalCount,
          nextCursor: result.data.nextCursor,
          year: result.data.asOf.slice(0, 4),
        });
      }
      setOutcome({ seq, error: result.ok ? null : result.error });
    });
    return () => {
      reads.current += 1;
    };
    // `request.seq` changes with every read (and its criteria).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.seq]);

  async function loadMore() {
    if (!listing?.nextCursor || more === "loading") return;
    const token = latest.current;
    if (outcome?.seq !== token || outcome.error) return;
    setMore("loading");
    const result = await callAction(() =>
      read({
        query: state.query,
        filter: state.filter,
        sort: state.sort,
        limit: PAGE_SIZE,
        cursor: listing.nextCursor,
      }),
    );
    if (token !== latest.current) return;
    if (!result.ok) {
      if (isCursorError(result.error)) {
        // The cursor no longer fits: start again from a fresh first page
        // (once: a first page carries no cursor to refuse).
        reload();
        return;
      }
      setMore(result.error);
      return;
    }
    const added = appendUnique(listing.clients, result.data.clients).slice(
      listing.clients.length,
    );
    firstNew.current = added[0]?.id ?? null;
    setListing({
      ...listing,
      clients: [...listing.clients, ...added],
      totalCount: result.data.totalCount,
      nextCursor: result.data.nextCursor,
    });
    setMore("idle");
  }

  // After "Voir plus", the keyboard continues on the first new customer.
  useEffect(() => {
    if (!firstNew.current) return;
    listRef.current
      ?.querySelector<HTMLAnchorElement>(`[data-client="${firstNew.current}"]`)
      ?.focus();
    firstNew.current = null;
  }, [listing]);

  // Rows only for the criteria on screen; the state of their latest read.
  const current = listing?.key === key ? listing : null;
  const settled = outcome?.seq === request.seq;
  const refreshing = !settled;
  const failure = settled ? outcome.error : null;
  const searching = state.query.trim() !== "";
  const narrowed = searching || state.filter !== "all";

  const clearSearch = () => {
    setText("");
    change({ query: "" });
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-10">
        <header className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1
              className={cn(
                "font-display leading-none wrap-anywhere text-ink sm:text-[52px]",
                words.Clients.length > 11 ? "text-[30px]" : "text-[40px]",
              )}
            >
              {words.Clients}
              {current && !narrowed ? (
                <span aria-hidden="true" className="ml-2.5 text-accent">
                  {current.totalCount}
                </span>
              ) : null}
            </h1>
            <p
              className={cn(
                "text-[14.5px] text-ink-muted tabular-nums",
                current && !narrowed && "sr-only",
              )}
              aria-live="polite"
            >
              {current
                ? countLabel(current.totalCount, narrowed, words)
                : failure
                  ? null
                  : `Chargement des ${words.clients}…`}
            </p>
            {sample ? null : <DuplicateHint />}
            <div className="flex flex-wrap items-center gap-x-5">
              {canRename ? <ClientWord /> : null}
              {canManageInvoices ? (
                <Link
                  href="/app/clients/factures"
                  className="inline-flex min-h-11 w-fit items-center text-[14px] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
                >
                  Factures
                </Link>
              ) : null}
              <Link
                href="/app/clients/import"
                className="inline-flex min-h-11 w-fit items-center text-[14px] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink sm:hidden"
              >
                Importer
              </Link>
              {canExport ? <ClientFileExport sample={Boolean(sample)} /> : null}
            </div>
          </div>
          <Link
            href="/app/clients/import"
            className={cn(
              buttonVariants.secondary,
              "ml-auto hidden h-11 shrink-0 items-center rounded-xl px-4 text-[15px] font-medium transition-colors sm:inline-flex",
            )}
          >
            Importer
          </Link>
          <Button
            size="md"
            onClick={create}
            icon={<PlusIcon size={20} />}
            aria-label={`Ajouter ${words.aClient}`}
            className="max-sm:size-12 max-sm:gap-0 max-sm:rounded-full max-sm:px-0"
          >
            <span className="max-sm:sr-only">Ajouter {words.aClient}</span>
          </Button>
        </header>

        {/* Always at hand, however far down the list she is. */}
        <label className="sticky top-2 z-20 flex min-w-0">
          <span className="sr-only">Rechercher {words.aClient}</span>
          <SearchIcon
            size={19}
            className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="search"
            value={text}
            maxLength={100}
            onChange={(event) => setText(event.target.value)}
            placeholder="Nom, email ou téléphone"
            autoComplete="off"
            enterKeyHint="search"
            className="h-13 w-full rounded-full border border-line bg-paper-raised pr-12 pl-12 text-[16px] text-ink shadow-[0_14px_28px_-20px_rgb(var(--shadow-rgb)/0.5)] transition-[border-color,box-shadow] duration-200 placeholder:text-ink-muted hover:border-line-strong focus-visible:border-ink focus-visible:shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_12%,transparent)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {text ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Vider le champ de recherche"
              className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:text-ink"
            >
              <CloseIcon size={16} />
            </button>
          ) : null}
        </label>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <fieldset className="-mx-4 min-w-0 max-w-[calc(100%+2rem)] sm:mx-0 sm:max-w-full">
            <legend className="sr-only">Afficher</legend>
            <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] px-4 pb-1 sm:flex-wrap sm:px-0">
              {CLIENT_FILTERS.map((filter) => (
                <FilterChip
                  key={filter}
                  filter={filter}
                  checked={state.filter === filter}
                  onSelect={(value) => change({ filter: value })}
                />
              ))}
            </div>
          </fieldset>
          <label className="ml-auto flex shrink-0 items-center gap-1 text-[14px] text-ink-muted">
            <span>Trier par</span>
            <select
              value={state.sort}
              onChange={(event) =>
                change({ sort: event.target.value as ClientSort })
              }
              className="h-11 cursor-pointer rounded-lg bg-transparent text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
            >
              {CLIENT_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {sortLabels[sort]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {current && failure ? (
          <CrmError error={failure} onRetry={reload}>
            {failure.code === "unauthenticated"
              ? undefined
              : "La liste n’a pas pu être actualisée. Les fiches affichées viennent du dernier chargement réussi et peuvent ne plus être à jour."}
          </CrmError>
        ) : current && refreshing ? (
          <p role="status" className="text-[13.5px] text-ink-muted">
            Actualisation de la liste…
          </p>
        ) : null}

        {failure && !current ? (
          <CrmError error={failure} onRetry={reload}>
            {failure.code === "unauthenticated"
              ? undefined
              : "La liste n’a pas pu être chargée."}
          </CrmError>
        ) : !current ? (
          <ListSkeleton />
        ) : current.clients.length === 0 ? (
          narrowed ? (
            <EmptyResult
              query={state.query.trim()}
              onClear={() => {
                setText("");
                change({
                  query: DEFAULT_QUERY.query,
                  filter: DEFAULT_QUERY.filter,
                });
              }}
            />
          ) : (
            <NoClientsYet onCreate={create} />
          )
        ) : (
          <section
            aria-label={`Liste des ${words.clients}`}
            aria-busy={refreshing}
            className={cn(
              "flex flex-col gap-3 transition-opacity",
              refreshing && "opacity-60",
            )}
          >
            <div ref={listRef} className="flex flex-col gap-3">
              {groupsOf(current.clients, state.sort).map((group) => (
                <Group
                  key={group.clients[0]!.id}
                  label={group.label}
                  letter={state.sort === "name"}
                >
                  {group.clients.map((client) => (
                    <ClientRow
                      key={client.id}
                      client={client}
                      year={current.year}
                      underItsDay={state.sort === "next_appointment"}
                    />
                  ))}
                </Group>
              ))}
            </div>
            <div className="flex flex-col items-center gap-3 pt-2">
              <p className="text-[13.5px] text-ink-muted tabular-nums">
                {current.clients.length} sur {current.totalCount}
              </p>
              {current.nextCursor && settled && !failure ? (
                <Button
                  variant="secondary"
                  size="md"
                  state={more === "loading" ? "loading" : "idle"}
                  loadingLabel="Chargement…"
                  onClick={() => void loadMore()}
                >
                  Voir la suite
                </Button>
              ) : null}
            </div>
            {typeof more === "object" && settled && !failure ? (
              <div>
                <CrmError error={more} onRetry={() => void loadMore()}>
                  {more.code === "unauthenticated"
                    ? undefined
                    : "La suite de la liste n’a pas pu être chargée. Les fiches déjà affichées restent visibles."}
                </CrmError>
              </div>
            ) : null}
          </section>
        )}
      </div>
      <CreateClientSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function countLabel(
  total: number,
  narrowed: boolean,
  { client, clients }: ClientWords,
) {
  const noun = total > 1 ? clients : client;
  if (narrowed)
    return `${total} ${noun} ${total > 1 ? "correspondent" : "correspond"}`;
  return `${total} ${noun}`;
}

function FilterChip({
  filter,
  checked,
  onSelect,
}: {
  filter: ClientFilter;
  checked: boolean;
  onSelect: (filter: ClientFilter) => void;
}) {
  return (
    <label
      className={cn(
        "relative flex h-10 shrink-0 cursor-pointer items-center rounded-full border px-4 text-[14px] whitespace-nowrap transition-colors duration-200 ease-soft select-none",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
        checked
          ? "border-ink bg-ink text-paper-raised"
          : "border-line bg-paper-raised text-ink-soft hover:border-line-strong hover:text-ink",
      )}
    >
      <input
        type="radio"
        name="client-filter"
        value={filter}
        checked={checked}
        onChange={() => onSelect(filter)}
        className="sr-only"
      />
      {filterLabels[filter]}
    </label>
  );
}

function visitsLabel(count: number) {
  if (count === 0) return "Pas encore de visite";
  return `${count} visite${count > 1 ? "s" : ""}`;
}

/** Neighbours in her order, and what they share: a letter, a day, a month. */
function Group({
  label,
  letter,
  children,
}: {
  label: string | null;
  letter: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        label &&
          (letter
            ? "grid grid-cols-[30px_minmax(0,1fr)] sm:grid-cols-[52px_minmax(0,1fr)]"
            : "grid gap-1.5 lg:grid-cols-[132px_minmax(0,1fr)] lg:gap-0"),
      )}
    >
      {label ? (
        <h2
          id={id}
          className={cn(
            "font-display leading-none",
            letter
              ? "sticky top-20 h-fit pt-5 text-[26px] text-accent sm:text-[32px]"
              : "pt-3 text-[20px] text-ink first-letter:uppercase lg:sticky lg:top-20 lg:h-fit lg:pt-6",
          )}
        >
          {label}
        </h2>
      ) : null}
      <ul
        aria-labelledby={label ? id : undefined}
        className="glass-surface min-w-0 rounded-[22px] border border-line bg-paper-raised"
      >
        <Crystal />
        {children}
      </ul>
    </div>
  );
}

/** Her visits as strokes, so a regular shows before the figure is read. */
function Visits({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-3.5 w-[74px] items-stretch gap-[3px] overflow-hidden"
    >
      {Array.from({ length: Math.min(count, 15) }, (_, index) => (
        <span key={index} className="w-0.5 shrink-0 rounded-full bg-accent" />
      ))}
    </span>
  );
}

function ClientRow({
  client,
  year,
  underItsDay,
}: {
  client: DirectoryClientDto;
  year: string;
  /** The group already says the day of her next visit. */
  underItsDay: boolean;
}) {
  const contact = client.email ?? client.phone;
  const count = client.completedCount;
  const last = client.lastCompletedVisitAt
    ? dateWithYear(client.lastCompletedVisitAt, year)
    : null;
  const next = client.nextAppointment
    ? (underItsDay ? timeLabel : dayAndTime)(client.nextAppointment.startsAt)
    : null;
  const others = client.upcomingCount - 1;

  return (
    <li className="relative flex items-center not-first-of-type:before:absolute not-first-of-type:before:inset-x-4 not-first-of-type:before:top-0 not-first-of-type:before:h-px not-first-of-type:before:bg-line">
      <Link
        href={`/app/clients/${client.id}`}
        data-client={client.id}
        data-client-origin={client.id}
        className="group flex min-w-0 flex-1 items-center gap-3.5 py-3.5 pr-3 pl-3.5 focus-visible:rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-accent md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1.2fr)] md:gap-5 md:pl-4"
      >
        <span className="flex min-w-0 flex-1 items-center gap-3.5">
          <Monogram firstName={client.firstName} lastName={client.lastName} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <ClientNameTransition id={client.id}>
              <span className="block truncate text-[17px] leading-snug font-semibold text-ink decoration-line-strong underline-offset-4 group-hover:underline">
                {client.displayName}
              </span>
            </ClientNameTransition>
            {/* Phone: the one fact that matters, coming or last. */}
            <span
              className={cn(
                "truncate text-[14px] md:hidden",
                next ? "font-medium text-accent-strong" : "text-ink-muted",
              )}
            >
              {next ??
                (last ? `Dernière visite ${last}` : "Pas encore de visite")}
            </span>
            <span className="hidden truncate text-[13.5px] text-ink-muted md:block">
              {contact ?? "Aucun contact"}
            </span>
          </span>
          {count > 0 ? (
            <span
              aria-hidden="true"
              className="flex shrink-0 flex-col items-end leading-none md:hidden"
            >
              <span className="font-display text-[22px] text-ink tabular-nums">
                {count}
              </span>
              <span className="text-[11.5px] text-ink-muted">
                visite{count > 1 ? "s" : ""}
              </span>
            </span>
          ) : null}
        </span>
        <span className="hidden min-w-0 flex-col gap-1.5 md:flex">
          <span
            className={cn(
              "flex items-center gap-2.5 text-[14.5px] whitespace-nowrap tabular-nums",
              count === 0 ? "text-ink-muted" : "font-medium text-ink",
            )}
          >
            {visitsLabel(count)}
            {count > 0 ? <Visits count={count} /> : null}
          </span>
          {last ? (
            <span className="text-[13.5px] text-ink-muted">
              Dernière le {last}
            </span>
          ) : null}
        </span>
        <span className="hidden min-w-0 items-baseline justify-end gap-1.5 md:flex">
          <span className="sr-only">Prochain rendez-vous : </span>
          {next ? (
            <span className="truncate text-[14.5px] font-semibold text-accent-strong">
              {next}
            </span>
          ) : (
            <span className="text-[14.5px] text-ink-muted">Aucun</span>
          )}
          {next && others > 0 ? (
            <span className="text-[13px] text-ink-muted">+{others}</span>
          ) : null}
        </span>
      </Link>
      {/* Always a way to reach her: a call, otherwise an email. */}
      {client.phone || client.email ? (
        <a
          href={
            client.phone
              ? `tel:${client.phone.replace(/[^+\d]/g, "")}`
              : `mailto:${client.email}`
          }
          aria-label={`${client.phone ? "Appeler" : "Écrire un email à"} ${client.displayName}`}
          className="mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-soft transition-[background-color,color,scale] hover:bg-sand hover:text-ink focus-visible:outline-2 focus-visible:outline-accent active:scale-95"
        >
          {client.phone ? <PhoneIcon size={19} /> : <MailIcon size={19} />}
        </a>
      ) : (
        <span aria-hidden="true" className="mr-2 w-11 shrink-0" />
      )}
    </li>
  );
}

function ListSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-3xl border border-line bg-paper-raised"
      aria-busy="true"
    >
      <span className="sr-only" role="status">
        Chargement de la liste…
      </span>
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 border-b border-line px-5 py-3.5 last:border-b-0"
        >
          <span className="size-10 shrink-0 animate-pulse rounded-full bg-sand" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-3.5 w-40 animate-pulse rounded-full bg-sand" />
            <span className="h-3 w-28 animate-pulse rounded-full bg-sand/70" />
          </span>
        </div>
      ))}
    </div>
  );
}

function EmptyResult({
  query,
  onClear,
}: {
  query: string;
  onClear: () => void;
}) {
  const { NoClient } = useClientWords();
  return (
    <div className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-paper-raised px-5 py-6">
      <p className="max-w-full font-display text-[24px] leading-tight wrap-anywhere text-ink">
        {query
          ? `${NoClient} ne correspond à « ${query} »`
          : `${NoClient} dans cette sélection`}
      </p>
      <p className="text-[14.5px] text-ink-soft">
        La recherche porte sur le nom, l’email et le téléphone. Les accents
        comptent.
      </p>
      <Button variant="secondary" size="md" onClick={onClear}>
        {query ? "Effacer la recherche" : "Voir tout le monde"}
      </Button>
    </div>
  );
}

function NoClientsYet({ onCreate }: { onCreate: () => void }) {
  const { aClient, clients } = useClientWords();
  return (
    <div className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-paper-raised px-5 py-7">
      <p className="font-display text-[26px] leading-tight text-ink">
        Tes {clients} apparaîtront ici
      </p>
      <p className="max-w-prose text-[14.5px] text-ink-soft">
        Chaque rendez-vous ajouté dans l’agenda crée ou complète une fiche. Tu
        peux aussi en ajouter une toi-même, ou importer celles que tu as déjà
        ailleurs.
      </p>
      <div className="flex flex-wrap items-center gap-4 pt-1">
        <button
          type="button"
          onClick={onCreate}
          className="cursor-pointer text-[14.5px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
        >
          Ajouter {aClient}
        </button>
        <Link
          href="/app/clients/import"
          className="text-[14.5px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
        >
          Importer un fichier
        </Link>
        <Link
          href="/app"
          className="text-[14.5px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
        >
          Ouvrir l’agenda
        </Link>
      </div>
    </div>
  );
}

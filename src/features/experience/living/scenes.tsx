"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState, type CSSProperties } from "react";

import { countServices } from "@/features/catalog/search";
import { longDescription } from "@/features/catalog/description";
import { livingWorld } from "@/features/sites/living";
import { bookingLabel, sectionTitle } from "@/features/sites/presentation";

import { startingAt, type CatalogService } from "../catalog/model";
import type { Section, Work } from "../engine/config";
import {
  EditTarget,
  GradedPhoto,
  Note,
  useEngine,
  useReveal,
} from "../engine/engine";
import { FOLD_BACK_AFTER } from "../engine/fold-back";
import { FoldedText } from "../engine/folded-text";
import { ctaColors } from "../engine/tokens";
import { ReachLinks } from "../scenes/reach-links";
import {
  CategoryNav,
  editMark,
  Empty,
  FoldBody,
  FoldHead,
  long,
  minutesOf,
  NextSlotNote,
  OptionsNote,
  priceOf,
  SceneSearch,
  ServicePhoto,
  shownGroups,
  useFolds,
  useSearch,
} from "../scenes/services";
import { FullView } from "../scenes/work";
import styles from "./living.module.css";

// Her scenes in a living universe: the same content, the same search, folds,
// photos and booking as her other universes (scenes/*), laid out for the
// matter behind them. What the matter reads is marked, never guessed:
// `data-zone` (where her name, her sign, her services are), `data-slot` (a
// photo it rebuilds), `data-plate` (a service, its minutes), `data-rest` (a
// long text it keeps quiet behind).

export function LivingScene({
  section,
  sign,
}: {
  section: Section;
  /** Her sign and her cover come after this scene. */
  sign: boolean;
}) {
  return (
    <>
      <Scene kind={section.kind} />
      {sign ? <Sign /> : null}
    </>
  );
}

function Scene({ kind }: { kind: Section["kind"] }) {
  switch (kind) {
    case "opening":
      return <Opening />;
    case "intro":
      return <Intro />;
    case "work":
      return <Gallery />;
    case "portrait":
      return <Portrait />;
    case "services":
      return <Services />;
  }
}

const wordsOf = (text: string) => text.trim().split(/\s+/);
const longestOf = (text: string) =>
  Math.max(...wordsOf(text).map((word) => word.length));

function Opening() {
  const { brand, content, living } = useEngine().config;
  const words = wordsOf(brand.name);
  return (
    <section className={styles.opening} data-zone="opening">
      {living?.world === "editorial" ? (
        <div
          className={styles.under}
          data-bare={content.cover ? undefined : ""}
        >
          {content.cover ? (
            <GradedPhoto id={content.cover} alt="" sizes="100vw" />
          ) : null}
          <EditTarget slot="cover" />
          <p className={styles.big} aria-hidden="true">
            {brand.kind}
          </p>
        </div>
      ) : null}
      <h1
        className={styles.big}
        style={
          {
            "--longest": Math.max(4, longestOf(brand.name)),
            "--words": words.length,
          } as CSSProperties
        }
      >
        {words.map((word, index) => (
          // A space between two: read, copied and drawn as one name.
          <span key={index}>{index ? ` ${word}` : word}</span>
        ))}
      </h1>
      <p className={styles.kind}>{brand.kind}</p>
      <p className={styles.place}>{brand.location}</p>
    </section>
  );
}

function Intro() {
  const { config } = useEngine();
  const title = sectionTitle(config.presentation, "intro");
  const text = config.brand.intro;
  return (
    <section
      className={styles.intro}
      data-zone="intro"
      data-rest={text.length > 240 ? "" : undefined}
    >
      {title ? (
        <h2 className={`mb-6 ${styles.big} ${styles.head}`}>{title}</h2>
      ) : null}
      <p
        className={styles.big}
        data-reveal="words"
        data-size={
          text.length > 280 ? "longer" : text.length > 130 ? "long" : undefined
        }
      >
        {text.split(/(\s+)/).map((word, index) =>
          index % 2 ? (
            word
          ) : (
            <span key={index} style={{ "--i": index / 2 } as CSSProperties}>
              {word}
            </span>
          ),
        )}
      </p>
    </section>
  );
}

/** Room for her sign where the matter draws one, then her cover photo. */
function Sign() {
  const { config, edit } = useEngine();
  const { cover } = config.content;
  // Under the satin: her cover opens the page.
  if (config.living?.world === "editorial") return null;
  return (
    <>
      {config.living?.world === "nuee" ? (
        <div className={styles.sign} data-zone="sign" aria-hidden="true" />
      ) : null}
      {cover || edit ? (
        <div className={styles.cover}>
          <div className={styles.photo} data-slot="">
            <GradedPhoto
              id={cover}
              alt={config.brand.name}
              sizes="(min-width: 900px) 68vw, 92vw"
            />
            <EditTarget slot="cover" />
          </div>
        </div>
      ) : null}
    </>
  );
}

function Gallery() {
  const { config, edit } = useEngine();
  const reveal = useReveal();
  const [open, setOpen] = useState<Work | null>(null);
  const title = sectionTitle(config.presentation, "work", "Réalisations");
  // Drawn by the matter, a photo stays where it was read.
  const still = ["nuee", "sensoriel"].includes(config.living?.world ?? "");
  return (
    <section className={styles.work} data-zone="work">
      {title ? (
        <h2 className={`${styles.big} ${styles.title}`} {...reveal()}>
          {title}
        </h2>
      ) : null}
      <ul className={styles.reel}>
        {config.content.works.map((work, position) => (
          <li key={work.id} {...(still ? {} : reveal())}>
            <button
              type="button"
              // In her studio, a photo opens in the photo editor.
              onClick={() => (edit ? edit.photo(position) : setOpen(work))}
            >
              <motion.div
                layoutId={`work-${work.id}`}
                className={styles.photo}
                data-slot=""
              >
                <GradedPhoto
                  id={work.photo}
                  alt={work.title}
                  sizes="(min-width: 900px) 68vw, 92vw"
                />
                <EditTarget slot={position} inButton />
              </motion.div>
              <span className={styles.caption}>
                <span className={`${styles.big} ${styles.head}`}>
                  {work.title}
                </span>
                <span>{work.note}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <AnimatePresence>
        {open ? (
          <FullView key={open.id} work={open} onClose={() => setOpen(null)} />
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function Portrait() {
  const { config, edit } = useEngine();
  const reveal = useReveal();
  const { photo, name, role, text } = config.content.portrait;
  const title = sectionTitle(config.presentation, "portrait");
  return (
    <section className={styles.portrait} data-zone="portrait">
      {photo || edit ? (
        <div className={styles.photo} data-slot="">
          <GradedPhoto
            id={photo}
            alt={`${name} au travail`}
            sizes="(min-width: 900px) 45vw, 92vw"
          />
          <EditTarget slot="portrait" />
        </div>
      ) : null}
      <div {...reveal(1)}>
        {title ? <p className="mb-4 font-semibold">{title}</p> : null}
        <h2 className={`${styles.big} ${styles.title}`}>{name}</h2>
        <p className={styles.role}>{role}</p>
        {text.trim() ? (
          <div className="flex max-w-[30ch] flex-col">
            <FoldedText
              text={text.trim()}
              lines={6}
              perLine={30}
              fold={config.foldTexts !== false}
              className="text-[21px] leading-[1.4]"
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Services() {
  const { config, catalog } = useEngine();
  const reveal = useReveal();
  const search = useSearch(catalog);
  const folds = useFolds(catalog, search.active);
  if (!catalog.length) return <Empty variant="tiles" />;
  const title = sectionTitle(config.presentation, "services", "Prestations");
  return (
    <section
      data-booking-scene
      data-zone="services"
      className={`${styles.services} ${countServices(catalog) > 10 ? styles.dense : ""}`}
    >
      {title ? (
        <h2 className={`${styles.big} ${styles.title}`} {...reveal()}>
          {title}
        </h2>
      ) : null}
      <SceneSearch search={search} />
      {search.active ? null : (
        <CategoryNav groups={shownGroups(catalog, catalog)} folds={folds} />
      )}
      {shownGroups(search.groups, catalog).map((group) => {
        const id = group.category?.id ?? "sans-categorie";
        const heading = `${styles.big} ${styles.head}`;
        return (
          <div
            key={id}
            id={group.category ? `categorie-${id}` : undefined}
            className="mt-14 scroll-mt-20"
          >
            {group.category && folds.on ? (
              <FoldHead
                id={id}
                open={folds.isOpen(group)}
                folds={folds}
                name={<span className={heading}>{group.category.name}</span>}
                count={<Note>{group.services.length}</Note>}
              />
            ) : group.category ? (
              <h3 className={heading}>{group.category.name}</h3>
            ) : null}
            <FoldBody
              id={id}
              open={folds.isOpen(group)}
              on={folds.on}
              long={group.services.length > FOLD_BACK_AFTER}
              onFold={() => folds.toggle(id)}
            >
              <ul>
                {group.services.map((service) => (
                  <Plate key={service.id} service={service} />
                ))}
              </ul>
            </FoldBody>
          </div>
        );
      })}
    </section>
  );
}

/** A service: one tap books it, one turn of matter is one hour of hers. */
function Plate({ service }: { service: CatalogService }) {
  const { book, edit } = useEngine();
  const reveal = useReveal();
  const price = priceOf(service);
  const from = price.startsWith("dès ");
  const amount = from ? price.slice(4) : price;
  return (
    <li {...editMark(edit, service, "scroll-mt-24")} {...reveal()}>
      <button
        type="button"
        data-plate=""
        data-minutes={startingAt(service).durationMinutes}
        onClick={() => (edit ? edit.service(service.id) : book(service))}
        className={styles.plate}
      >
        <span>
          <ServicePhoto
            id={service.id}
            sizes="(min-width: 900px) 480px, 60vw"
            className="mb-4 aspect-[4/3] max-w-[480px] rounded-[6px]"
          />
          <span
            className={`${styles.big} ${styles.name}`}
            data-long={long(service.name) || undefined}
            style={{ "--longest": longestOf(service.name) } as CSSProperties}
          >
            {service.name}
          </span>
          <span className={styles.facts}>
            {service.description ? (
              // In a button, a few lines: read in full in her booking.
              <span
                className={`max-w-[42ch] whitespace-pre-line ${longDescription(service.description) ? "line-clamp-4" : ""}`}
              >
                {service.description}
              </span>
            ) : null}
            <strong>{minutesOf(service)}</strong>
            <OptionsNote service={service} />
            <NextSlotNote service={service} />
          </span>
        </span>
        <span
          data-price=""
          className={`${styles.big} ${styles.price}`}
          style={{ "--fit": Math.min(1, 6.5 / amount.length) } as CSSProperties}
        >
          {from ? <small>dès </small> : null}
          {amount}
        </span>
      </button>
    </li>
  );
}

/** Her page's end: her name, written again, where she is, how to book. */
export function LivingEnd() {
  const { config, catalog, book } = useEngine();
  const cta = ctaColors(config.tokens, config.tokens.palette.accent);
  return (
    <footer
      className={styles.end}
      data-zone="end"
      data-ground={
        livingWorld(config.living!.world).ground?.("end", true) ?? "field"
      }
      data-booking-scene=""
    >
      <p className={`${styles.big} ${styles.again}`}>{config.brand.name}</p>
      <p>
        {[config.brand.location, "Réservation en ligne, sans compte"]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <ReachLinks />
      {catalog.length ? (
        <button
          type="button"
          onClick={() => book(null)}
          className={styles.cta}
          style={{ background: cta.fill, color: cta.text }}
        >
          {bookingLabel(config.presentation)}
        </button>
      ) : null}
    </footer>
  );
}

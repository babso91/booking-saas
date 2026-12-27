"use client";

import { Fragment } from "react";

import {
  LIVING_SIGN_MAX,
  livingOptions,
  livingWorld,
  livingWorldIds,
  type Living,
  type LivingWorldId,
} from "@/features/sites/living";

import { Choice, ColorRow, SmallButton, Text } from "./fields";

// Her living universes in her studio: worn over her site, set here, taken
// off in one tap. Every setting comes from the catalogue (sites/living.ts):
// a new universe needs nothing here.

/** The middle of what her panel leaves in sight: on a phone, it covers the bottom. */
const middle = () => (window.innerWidth < 768 ? 0.21 : 0.5);

export function LivingPicker({
  living,
  logo,
  onChange,
  onWorld,
}: {
  living: Living | undefined;
  /** She has a logo: it is her sign until she writes one. */
  logo: boolean;
  onChange: (living: Living | undefined, key?: string) => void;
  /** Another world: its opening is played. */
  onWorld: () => void;
}) {
  const wear = (world: LivingWorldId) => {
    onChange({
      world,
      tint: livingWorld(world).tints({})[0]![1],
      options: {},
    });
    window.scrollTo({ top: window.innerHeight * (0.5 - middle()) * 0.7 });
    onWorld();
  };
  const world = living ? livingWorld(living.world) : null;
  const options = living ? livingOptions(living) : {};
  const settings = living && world && (
    <div className="col-span-2 flex flex-col gap-5 rounded-2xl bg-[#F4F3F0] p-4 text-[#141414]">
      <LivingColours
        living={living}
        onChange={(patch, key) => onChange({ ...living, ...patch }, key)}
      />
      {Object.entries(world.options).map(([key, option]) => (
        <Choice
          key={key}
          label={option.label}
          value={options[key]!}
          options={option.choices.map(([id, label]) => ({ id, label }))}
          onChange={(id) => {
            onChange(chosen(living, key, id));
            // What she just changed, in sight on her page.
            const sign = document
              .querySelector("[data-zone=sign]")
              ?.getBoundingClientRect();
            if (key === "forme" && sign)
              window.scrollBy({
                top:
                  sign.top + sign.height * 0.48 - window.innerHeight * middle(),
                behavior: "smooth",
              });
          }}
        />
      ))}
      {Object.values(options).includes("signe") ? (
        <Text
          label="Ton signe : une lettre, un chiffre, un emoji"
          value={living.sign ?? ""}
          maxLength={LIVING_SIGN_MAX}
          placeholder={logo ? "Vide : ton logo" : "Vide : ton initiale"}
          onChange={(sign) =>
            onChange({ ...living, sign: sign || undefined }, "living.sign")
          }
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SmallButton onClick={() => onChange(atRandom(living))}>
          Surprends-moi
        </SmallButton>
        <SmallButton onClick={() => onChange(undefined)}>
          Revenir à mon site d’avant
        </SmallButton>
      </div>
    </div>
  );
  return (
    <section
      aria-label="Univers vivants"
      className="flex flex-col gap-4 rounded-3xl bg-[#141414] p-4 text-white"
    >
      <div>
        <h3 className="text-[17px] font-semibold">Univers vivants</h3>
        <p className="mt-1 text-[13.5px] leading-snug text-white/70">
          {living
            ? "Tes textes, tes photos, tes avis et tes réservations sont dedans. Ton site d’avant attend dessous, intact."
            : "Une matière qui bouge, derrière ton vrai site. Essaie : rien n’est en ligne tant que tu ne publies pas."}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5">
        {livingWorldIds.map((id, i) => {
          const { label, tag } = livingWorld(id);
          const on = living?.world === id;
          // Her settings open right under the card she touched, on its row.
          const row = livingWorldIds.slice(i - (i % 2), i + 1);
          const opens =
            (i % 2 || i === livingWorldIds.length - 1) &&
            row.some((one) => one === living?.world);
          return (
            <Fragment key={id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={({ currentTarget }) => {
                  if (on) return;
                  wear(id);
                  // Another row's settings just closed above: hers stays in sight.
                  requestAnimationFrame(() =>
                    currentTarget.scrollIntoView({ block: "nearest" }),
                  );
                }}
                className="cursor-pointer text-left"
              >
                {/* The universe's own name, in its own matter. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/univers/${id}.webp`}
                  alt=""
                  width={480}
                  height={600}
                  className={`aspect-square w-full rounded-2xl object-cover object-top ${on ? "ring-2 ring-white ring-offset-2 ring-offset-[#141414]" : "ring-1 ring-white/20"}`}
                />
                <span className="mt-2 flex items-baseline justify-between gap-2 text-[15px] font-semibold">
                  {label}
                  {on ? <span className="text-[13px]">Porté</span> : null}
                </span>
                <span className="block text-[13px] leading-snug text-white/70">
                  {tag}
                </span>
              </button>
              {opens ? settings : null}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

/** Her colour in a living universe: everything else is computed from it. */
export function LivingColours({
  living,
  onChange,
}: {
  living: Living;
  onChange: (patch: Partial<Living>, key?: string) => void;
}) {
  return (
    <div>
      <p className="text-[13px] text-black/55">Ta couleur</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {livingWorld(living.world)
          .tints(livingOptions(living))
          .map(([name, tint]) => (
            <button
              key={tint}
              type="button"
              aria-pressed={living.tint === tint}
              onClick={() => onChange({ tint })}
              className={`flex h-11 cursor-pointer items-center gap-2 rounded-full bg-white pr-4 pl-1.5 text-[13.5px] font-medium ${living.tint === tint ? "ring-2 ring-[#141414]" : "ring-1 ring-black/10"}`}
            >
              <span
                aria-hidden="true"
                className="size-8 rounded-full ring-1 ring-black/10"
                style={{ background: tint }}
              />
              {name}
            </button>
          ))}
      </div>
      <ColorRow
        label="Une autre, la tienne"
        value={living.tint}
        onChange={(tint) => onChange({ tint }, "living.tint")}
      />
    </div>
  );
}

/** Her choice made. Another matter has its own colours: hers stays only if she made it herself. */
function chosen(living: Living, key: string, choice: string): Living {
  const { tints } = livingWorld(living.world);
  const before = livingOptions(living);
  const options = { ...before, [key]: choice };
  const has = (list: ReturnType<typeof tints>) =>
    list.some(([, tint]) => tint === living.tint);
  return {
    ...living,
    options,
    tint:
      has(tints(before)) && !has(tints(options))
        ? tints(options)[0]![1]
        : living.tint,
  };
}

/** Another look of the same universe: her sign and her booking stay. */
function atRandom(living: Living): Living {
  const { options, tints } = livingWorld(living.world);
  const any = <T,>(list: readonly T[]) =>
    list[Math.floor(Math.random() * list.length)]!;
  const drawn = Object.fromEntries(
    Object.entries(options).map(([key, { choices }]) => [key, any(choices)[0]]),
  );
  return { ...living, tint: any(tints(drawn))[1], options: drawn };
}

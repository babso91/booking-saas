"use client";

import {
  LIVING_SIGN_MAX,
  livingOptions,
  livingTones,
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
      tint: livingWorld(world).tints[0]![1],
      options: {},
    });
    window.scrollTo({ top: window.innerHeight * (0.5 - middle()) * 0.7 });
    onWorld();
  };
  const world = living ? livingWorld(living.world) : null;
  const options = living ? livingOptions(living) : {};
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
      {livingWorldIds.map((id) => {
        const item = livingWorld(id);
        const on = living?.world === id;
        const tones = livingTones(
          on ? living : { world: id, tint: item.tints[0]![1], options: {} },
        );
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => (on ? undefined : wear(id))}
            className={`relative h-36 cursor-pointer overflow-hidden rounded-2xl p-4 text-left ${on ? "ring-2 ring-white" : "ring-1 ring-white/25"}`}
            style={{ background: tones.field, color: tones.ink }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/univers/${id}.webp`}
              alt=""
              className={`absolute inset-0 size-full object-cover ${on ? "opacity-0" : ""}`}
            />
            {on ? null : (
              <span
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(to right, ${tones.field} 25%, transparent 72%)`,
                }}
              />
            )}
            <span className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
              <span className="max-w-[62%]">
                <span className="block text-[17px] font-semibold">
                  {item.label}
                </span>
                <span className="block text-[13px]">{item.tag}</span>
              </span>
              <span className="shrink-0 text-[13px] font-semibold">
                {on ? "Porté" : "Essayer"}
              </span>
            </span>
          </button>
        );
      })}
      {living && world ? (
        <div className="flex flex-col gap-5 rounded-2xl bg-[#F4F3F0] p-4 text-[#141414]">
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
                onChange({ ...living, options: { ...options, [key]: id } });
                // What she just changed, in sight on her page.
                const sign = document
                  .querySelector("[data-zone=sign]")
                  ?.getBoundingClientRect();
                if (key === "forme" && sign)
                  window.scrollBy({
                    top:
                      sign.top +
                      sign.height * 0.48 -
                      window.innerHeight * middle(),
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
      ) : null}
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
        {livingWorld(living.world).tints.map(([name, tint]) => (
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

/** Another look of the same universe: her sign and her booking stay. */
function atRandom(living: Living): Living {
  const { options, tints } = livingWorld(living.world);
  const any = <T,>(list: readonly T[]) =>
    list[Math.floor(Math.random() * list.length)]!;
  return {
    ...living,
    tint: any(tints)[1],
    options: Object.fromEntries(
      Object.entries(options).map(([key, { choices }]) => [
        key,
        any(choices)[0],
      ]),
    ),
  };
}

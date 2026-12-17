"use client";

import { contactKinds, type ContactKind } from "@/features/sites/links";

const NAMES: Record<ContactKind, { name: string; missing: string }> = {
  instagram: {
    name: "Messages Instagram",
    missing: "Ajoute ton Instagram (@nom) dans « Réseaux et liens ».",
  },
  whatsapp: {
    name: "WhatsApp",
    missing: "Ajoute ton numéro WhatsApp avec l’indicatif, plus haut.",
  },
  phone: { name: "Téléphone", missing: "Ajoute ton téléphone, plus haut." },
  email: { name: "E-mail", missing: "Ajoute ton e-mail, plus haut." },
};

const small =
  "min-h-11 shrink-0 cursor-pointer rounded-xl px-3 text-[14px] text-black/60 hover:bg-black/5 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";

/**
 * « Me contacter » (her request from a client of hers): the channels her
 * button offers, in her order, the first being the button itself. A
 * channel she has not filled in cannot be added; one she empties later
 * stays chosen, said here, and is left off her page.
 */
export function ContactFields({
  value,
  available,
  onChange,
}: {
  value: ContactKind[];
  available: ReadonlySet<ContactKind>;
  onChange: (contact: ContactKind[]) => void;
}) {
  const move = (from: number, to: number) => {
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const rest = contactKinds.filter((kind) => !value.includes(kind));
  return (
    <>
      <p className="mt-2 border-t border-black/10 pt-4 text-[13px] font-semibold">
        Bouton « Me contacter »
      </p>
      <p className="text-[12.5px] leading-snug text-black/55">
        En bas de ton site et dans son menu. Le premier canal est celui du
        bouton, les autres s’affichent à côté. Sans canal choisi, pas de bouton.
      </p>
      {value.length ? (
        <ol className="flex flex-col gap-2">
          {value.map((kind, index) => (
            <li
              key={kind}
              className="flex flex-col gap-1 rounded-2xl border border-black/10 bg-white/60 p-3"
            >
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 text-[15px]">
                  {NAMES[kind].name}
                  {index === 0 ? (
                    <span className="ml-2 rounded-full bg-black/80 px-2 py-0.5 text-[11.5px] text-white">
                      Principal
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  aria-label={`Monter ${NAMES[kind].name}`}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                  className={small}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Descendre ${NAMES[kind].name}`}
                  disabled={index === value.length - 1}
                  onClick={() => move(index, index + 1)}
                  className={small}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Retirer ${NAMES[kind].name}`}
                  onClick={() =>
                    onChange(value.filter((item) => item !== kind))
                  }
                  className={small}
                >
                  Retirer
                </button>
              </div>
              {available.has(kind) ? null : (
                <span className="text-[12.5px] leading-snug text-[#B3261E]">
                  {NAMES[kind].missing} Sans lui, ce canal n’apparaît pas.
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
      {rest.length ? (
        <ul className="flex flex-col gap-2">
          {rest.map((kind) => (
            <li key={kind} className="flex flex-col gap-1">
              <button
                type="button"
                disabled={!available.has(kind)}
                onClick={() => onChange([...value, kind])}
                className="min-h-11 cursor-pointer self-start rounded-xl border border-black/15 px-4 text-[14px] font-medium hover:bg-black/5 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
              >
                Ajouter {NAMES[kind].name}
              </button>
              {available.has(kind) ? null : (
                <span className="text-[12.5px] leading-snug text-black/55">
                  {NAMES[kind].missing}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

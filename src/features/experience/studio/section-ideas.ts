import { wordsOf } from "@/features/catalog/search";

import type { ShowcaseGroup } from "../catalog/model";
import type { SiteConfig } from "../engine/config";

// Higani points 12 and 129: titles offered for a new informative section,
// each with what to write there. Those of her trade come first, read from
// her own words (her activity, else her services); never a trade she must
// choose, never written on her page by themselves. Those of every other
// trade stay within reach: nobody is held to one.

/** Starts on a question instead of a text (point 11). */
export const FAQ_IDEA = "Questions fréquentes";
export const INFO_HINT =
  "Ce que tes clientes doivent savoir, avec tes mots. Tes retours à la ligne sont gardés.";

type Ideas = Readonly<Record<string, string>>;

/** Common to appointments of every trade (points 7, 12, 13). */
export const COMMON_IDEAS: Ideas = {
  "Avant votre rendez-vous": INFO_HINT,
  "Déroulé d’une séance": INFO_HINT,
  [FAQ_IDEA]: INFO_HINT,
  "Mes engagements": INFO_HINT,
  "Mon parcours":
    "Ton approche, ton expérience, tes spécialités : ce qui te distingue.",
  "Formations et certifications":
    "Intitulé, organisme, année. Seulement ce que tu peux justifier.",
  "Assurances et garanties":
    "Ton assurance professionnelle, tes garanties. Seulement ce que tu peux justifier.",
  "À domicile":
    "Zone, frais de déplacement, ce que tu apportes, la place qu’il te faut.",
  "À distance":
    "Outil utilisé, connexion nécessaire, comment la cliente te rejoint.",
  "Matériel et préparation":
    "Ce que tu fournis, ce qu’elle apporte, le temps à prévoir.",
};

/** How its words start, without accents; what is asked in that trade. */
type Trade = { name: string; starts: readonly string[]; ideas: Ideas };
const TRADES: readonly Trade[] = [
  {
    name: "Cils et regard",
    starts: ["cil", "sourcil", "regard", "rehaussement", "lash", "brow"],
    ideas: {
      "Avant de poser des cils":
        "Maquillage, lentilles, allergies, irritations : ce qu’elle doit te dire avant de venir.",
      "Entretien après la pose":
        "Les premières 24 heures, le nettoyage, quand prévoir le remplissage.",
    },
  },
  {
    name: "Ongles",
    starts: ["ongle", "nail", "manucur", "pedicur"],
    ideas: {
      "Dépose et ancienne pose":
        "Ce que tu retires, ce que tu ne retires pas, si c’est compris dans le prix.",
      "Entretien et remplissage":
        "Combien de temps ça tient, quand revenir, que faire si un ongle casse.",
    },
  },
  {
    name: "Coiffure",
    starts: ["coiff", "cheveu", "barb", "coupe", "coloration", "tress", "lock"],
    ideas: {
      "Préparer vos cheveux":
        "Lavés ou non, démêlés, avec ou sans rajouts, les photos à apporter.",
      "Avant une coloration":
        "L’historique de ses couleurs, le test d’allergie si tu en demandes un.",
    },
  },
  {
    name: "Massage et bien-être",
    starts: ["massage", "masseu", "relax", "reflexo", "sophro", "spa"],
    ideas: {
      "À signaler avant la séance":
        "Grossesse, douleurs, traitement : ce qu’elle doit te dire, et quand demander un avis médical.",
      "Après la séance": "Repos, hydratation, ce qu’elle peut ressentir.",
    },
  },
  {
    name: "Tatouage et piercing",
    starts: ["tatou", "tattoo", "pierc", "dermograph", "microblading"],
    ideas: {
      "Votre projet":
        "Emplacement, taille, références : ce qu’il te faut pour préparer.",
      "Âge et contre-indications":
        "L’âge que tu acceptes, les justificatifs, les situations où tu reportes.",
      "Soins après la séance": "Les gestes des premiers jours, ce qui alerte.",
    },
  },
  {
    name: "Photo et vidéo",
    starts: ["photograph", "shooting", "video", "film"],
    ideas: {
      "Formules et livrables":
        "Nombre de photos, retouches, fichiers, tirages : ce qui est compris.",
      "Délais de livraison": "Quand et comment les images sont remises.",
      "Lieux et tenues":
        "Où tu travailles, ce qu’il vaut mieux porter, en cas de pluie.",
    },
  },
  {
    name: "Coaching et sport",
    starts: ["coach", "sport", "fitness", "yoga", "pilates", "muscu"],
    ideas: {
      "Première séance":
        "Bilan, objectifs, ce que vous faites ensemble la première fois.",
      "Tenue et équipement":
        "Ce qu’il faut porter, ce que tu fournis, ce qu’on apporte.",
      "Santé et certificat":
        "Ce qu’il faut te signaler, si tu demandes un certificat médical.",
    },
  },
  {
    name: "Cours",
    starts: ["cours", "professeur", "enseign", "soutien", "musique", "langue"],
    ideas: {
      "Niveaux et programme":
        "Pour qui, à partir de quel niveau, comment tu suis les progrès.",
      "Matériel et supports":
        "Livres, instrument, logiciel : ce que tu fournis ou non.",
    },
  },
  {
    name: "Travaux et dépannage",
    starts: ["plomb", "electric", "jardin", "bricol", "menage", "serrur"],
    ideas: {
      "Zone et déplacement": "Où tu interviens, les frais selon la distance.",
      "Devis et matériel":
        "Comment tu chiffres, qui fournit quoi, ce qui est garanti.",
    },
  },
  {
    name: "Animaux",
    starts: ["toilett", "chien", "animal", "animaux", "canin", "felin"],
    ideas: {
      "Vaccins et santé":
        "Carnet à jour, traitements, ce qu’il faut te signaler.",
      "Le caractère de votre animal":
        "Peur, âge, habitudes : ce qui t’aide à bien l’accueillir.",
    },
  },
  {
    name: "Conseil et accompagnement",
    starts: [
      "conseil",
      "consult",
      "avocat",
      "compta",
      "therap",
      "psycho",
      "nutri",
      "dietet",
    ],
    ideas: {
      "Documents à préparer": "Ce qu’il te faut pour que le rendez-vous serve.",
      Confidentialité: "Ce que tu gardes, ce que tu ne partages jamais.",
    },
  },
];

function tradeIn(text: string): Trade | null {
  const words = wordsOf(text);
  let best: Trade | null = null;
  let most = 0;
  for (const trade of TRADES) {
    const hits = words.filter((word) =>
      trade.starts.some((start) => word.startsWith(start)),
    ).length;
    if (hits > most) [best, most] = [trade, hits];
  }
  return best;
}

/** What she is offered: her trade's first, never a title she already has. */
export function sectionIdeas(
  config: Pick<SiteConfig, "brand" | "infoSections">,
  catalog: readonly ShowcaseGroup[],
): {
  trade: string[];
  common: string[];
  others: { name: string; titles: string[] }[];
} {
  const own =
    tradeIn(config.brand.kind) ??
    tradeIn(
      catalog
        .flatMap((group) => [
          group.category?.name ?? "",
          ...group.services.map((service) => service.name),
        ])
        .join(" "),
    );
  const taken = new Set(config.infoSections?.map((info) => info.title));
  const free = (list: Ideas) =>
    Object.keys(list).filter((title) => !taken.has(title));
  return {
    trade: own ? free(own.ideas) : [],
    common: free(COMMON_IDEAS),
    others: TRADES.filter((trade) => trade !== own)
      .map(({ name, ideas }) => ({ name, titles: free(ideas) }))
      .filter(({ titles }) => titles.length > 0),
  };
}

const HINTS: Ideas = Object.assign(
  {},
  COMMON_IDEAS,
  ...TRADES.map((trade) => trade.ideas),
);

/** What to write under this title. */
export const ideaHint = (title: string) => HINTS[title] ?? INFO_HINT;

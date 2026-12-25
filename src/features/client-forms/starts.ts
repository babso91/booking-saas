import type { FormDraft, FormFieldDto } from "./types";

// Forms ready to use, for very different trades: each one is changed at will
// before it serves. None asks about health (allergies, treatments, pregnancy):
// such answers need more protection than a form gives them, so the client is
// asked to say it in person (docs/CLIENT_FORMS_CONTRACT.md, « Écarts » 6).

type Ask = Partial<FormFieldDto> & Pick<FormFieldDto, "id" | "label">;
const ask = (field: Ask): FormFieldDto => ({
  type: "short_text",
  required: true,
  help: null,
  showIf: null,
  ...field,
});
const pick = (id: string, label: string, ...labels: string[]) =>
  ask({
    id,
    label,
    type: "single_choice",
    options: labels.map((text, index) => ({
      id: `c${index + 1}`,
      label: text,
    })),
  });
const yesNo = (id: string, label: string) =>
  ask({ id, label, type: "boolean" });
const confirm = (label: string, attestationText: string) =>
  ask({ id: "accord", label, type: "attestation", attestationText });

export const blankForm: FormDraft = {
  title: "",
  intro: "",
  review: "professional",
  frequency: { kind: "every_appointment" },
  fields: [ask({ id: "q1", label: "" })],
};

const form = (
  title: string,
  intro: string,
  ...fields: FormFieldDto[]
): FormDraft => ({ ...blankForm, title, intro, fields });

export const starts: { trade: string; draft: FormDraft }[] = [
  {
    trade: "Dépannage",
    draft: form(
      "Avant l’intervention",
      "Quelques précisions pour arriver avec le bon matériel.",
      ask({
        id: "souci",
        label: "Que se passe-t-il, et depuis quand ?",
        help: "Par exemple : fuite sous l’évier depuis hier soir.",
      }),
      yesNo("coupe", "Avez-vous pu couper l’eau ou le courant ?"),
      ask({
        id: "acces",
        label: "Comment accéder au logement ?",
        help: "Étage, ascenseur, place pour se garer.",
        required: false,
      }),
      confirm(
        "Votre accord",
        "J’autorise l’intervention à l’adresse du rendez-vous.",
      ),
    ),
  },
  {
    trade: "Coiffure",
    draft: form(
      "Vos cheveux",
      "Pour préparer votre couleur avant votre venue.",
      pick(
        "nature",
        "Vos cheveux sont…",
        "Fins",
        "Normaux",
        "Épais, bouclés ou crépus",
      ),
      yesNo("couleur", "Ont-ils été colorés ou lissés cette année ?"),
      ask({
        id: "historique",
        label: "Qu’avez-vous fait, et quand ?",
        showIf: { field: "couleur", equals: true },
      }),
      ask({
        id: "envie",
        label: "Le résultat que vous aimeriez",
        required: false,
      }),
    ),
  },
  {
    trade: "Tatouage",
    draft: form(
      "Votre projet",
      "Pour préparer le dessin et la séance.",
      ask({
        id: "zone",
        label: "Où, et quelle taille à peu près ?",
        help: "Par exemple : avant-bras, 12 cm.",
      }),
      pick(
        "premier",
        "Est-ce votre premier tatouage ?",
        "Oui",
        "Non",
        "C’est une retouche",
      ),
      ask({ id: "dessin", label: "Racontez votre idée" }),
      confirm(
        "Avant la séance",
        "J’ai 18 ans ou plus. Je préviendrai de vive voix, avant la séance, si quelque chose dans ma santé doit être pris en compte.",
      ),
    ),
  },
  {
    trade: "Bien-être",
    draft: form(
      "Votre massage",
      "Une minute pour un moment vraiment à vous.",
      pick(
        "pression",
        "Quelle pression aimez-vous ?",
        "Douce",
        "Équilibrée",
        "Profonde",
      ),
      ask({
        id: "zones",
        label: "Des zones à privilégier ou à éviter ?",
        required: false,
      }),
      pick(
        "ambiance",
        "Pendant la séance",
        "En silence",
        "Avec de la musique",
        "Peu importe",
      ),
      confirm(
        "Avant de commencer",
        "C’est un moment de détente, pas un soin médical. Je préviendrai de vive voix si quelque chose doit être pris en compte.",
      ),
    ),
  },
  {
    trade: "Animaux",
    draft: form(
      "Votre compagnon",
      "Pour l’accueillir comme il aime.",
      ask({
        id: "animal",
        label: "Son prénom, sa race et son âge",
        help: "Par exemple : Milo, berger australien, 3 ans.",
      }),
      pick(
        "pelage",
        "Son pelage en ce moment",
        "Bien brossé",
        "Quelques nœuds",
        "Beaucoup de nœuds",
      ),
      ask({
        id: "caractere",
        label: "Ce qui l’inquiète ou l’agace",
        help: "Le séchoir, les pattes, les autres chiens…",
        required: false,
      }),
    ),
  },
  {
    trade: "Photo",
    draft: form(
      "Votre séance photo",
      "Pour préparer le lieu et la lumière.",
      ask({
        id: "combien",
        label: "Qui sera là ?",
        help: "Combien de personnes, quels âges.",
      }),
      pick(
        "lieu",
        "Où aimeriez-vous la faire ?",
        "Au studio",
        "En extérieur",
        "Chez vous",
      ),
      ask({ id: "usage", label: "À quoi serviront les photos ?" }),
      ask({
        id: "tenue",
        label: "Une tenue ou une couleur en tête ?",
        required: false,
      }),
    ),
  },
  {
    trade: "Cours",
    draft: form(
      "Avant le premier cours",
      "Pour commencer au bon endroit.",
      pick(
        "niveau",
        "Où en êtes-vous ?",
        "Je débute",
        "J’ai des bases",
        "Je me débrouille bien",
      ),
      ask({
        id: "but",
        label: "Qu’aimeriez-vous savoir faire dans trois mois ?",
      }),
      yesNo("materiel", "Avez-vous déjà le matériel ?"),
      ask({
        id: "lequel",
        label: "Lequel ?",
        showIf: { field: "materiel", equals: true },
      }),
    ),
  },
  {
    trade: "Auto",
    draft: form(
      "Votre véhicule",
      "Pour prévoir le temps et les produits.",
      ask({
        id: "modele",
        label: "Marque, modèle et couleur",
        help: "Par exemple : Peugeot 3008 noire, intérieur cuir.",
      }),
      yesNo("eau", "Y a-t-il une prise et un point d’eau à côté ?"),
      ask({
        id: "detail",
        label: "Un endroit à soigner en particulier ?",
        required: false,
      }),
      confirm(
        "Avant le passage",
        "Je retirerai les objets de valeur du véhicule.",
      ),
    ),
  },
];

import type { FormDraft } from "./types";

export type CraftFormPreset = {
  id: string;
  craft: string;
  badge: string;
  draft: FormDraft;
};

export const CRAFT_FORM_PRESETS: CraftFormPreset[] = [
  {
    id: "tattoo-consent",
    craft: "Tatouage",
    badge: "Décharge sanitaire",
    draft: {
      title: "Décharge & consentement pré-séance tatouage",
      intro:
        "À remplir avant votre séance afin de préparer le poste dans les meilleures conditions d’hygiène et de sécurité.",
      review: "professional",
      frequency: { kind: "every_appointment" },
      fields: [
        {
          id: "zone",
          type: "short_text",
          label: "Zone du corps et taille approximative du projet",
          required: true,
          help: "Ex. Avant-bras interne, environ 12 cm.",
          showIf: null,
        },
        {
          id: "allergies",
          type: "boolean",
          label:
            "Avez-vous des allergies connues (latex, métaux, encres, antiseptiques) ?",
          required: true,
          help: null,
          showIf: null,
        },
        {
          id: "allergies_detail",
          type: "short_text",
          label: "Précisez vos allergies ou traitements en cours",
          required: true,
          help: null,
          showIf: { field: "allergies", equals: true },
        },
        {
          id: "consent",
          type: "attestation",
          label: "Consentement éclairé & majorité",
          required: true,
          help: null,
          attestationText:
            "Je certifie être majeur(e), avoir reçu les informations sur la séance et les soins post-tatouage, et ne présenter aucune contre-indication déclarée.",
          showIf: null,
        },
      ],
    },
  },
  {
    id: "hair-formula",
    craft: "Coiffure",
    badge: "Fiche coloration",
    draft: {
      title: "Fiche diagnostic cheveux & historique coloration",
      intro:
        "Permet de préparer votre formule exacte et d’adapter le temps de pose avant votre venue.",
      review: "professional",
      frequency: { kind: "reuse_completed_for_days", days: 90 },
      fields: [
        {
          id: "texture",
          type: "single_choice",
          label: "Nature de vos cheveux",
          required: true,
          help: null,
          options: [
            { id: "fins", label: "Fins" },
            { id: "normaux", label: "Normaux" },
            { id: "epais", label: "Épais / frisés / crépus" },
          ],
          showIf: null,
        },
        {
          id: "history",
          type: "short_text",
          label:
            "Historique technique des 12 derniers mois (coloration, henné, lissage, décoloration)",
          required: true,
          help: "Indiquez « naturel » si aucun traitement.",
          showIf: null,
        },
        {
          id: "allergy_test",
          type: "attestation",
          label: "Information sensibilité coloration",
          required: true,
          help: null,
          attestationText:
            "J’ai bien signalé toute réaction passée à une coloration capillaire.",
          showIf: null,
        },
      ],
    },
  },
  {
    id: "massage-wellness",
    craft: "Massage & Bien-être",
    badge: "Bilan confort",
    draft: {
      title: "Questionnaire de confort avant massage",
      intro:
        "Quelques secondes pour personnaliser la pression, les zones et les huiles utilisées.",
      review: "professional",
      frequency: { kind: "reuse_completed_for_days", days: 60 },
      fields: [
        {
          id: "pressure",
          type: "single_choice",
          label: "Pression souhaitée",
          required: true,
          help: null,
          options: [
            { id: "douce", label: "Douce & enveloppante" },
            { id: "moyenne", label: "Équilibrée" },
            { id: "profonde", label: "Profonde & décontracturante" },
          ],
          showIf: null,
        },
        {
          id: "focus",
          type: "short_text",
          label: "Zones à privilégier ou à éviter",
          required: false,
          help: "Ex. Nuque et trapèzes, éviter le bas du dos.",
          showIf: null,
        },
        {
          id: "wellness_ack",
          type: "attestation",
          label: "Soin bien-être non médical",
          required: true,
          help: null,
          attestationText:
            "Je confirme que ce massage est un soin de bien-être non thérapeutique et avoir signalé toute gêne récente ou grossesse.",
          showIf: null,
        },
      ],
    },
  },
  {
    id: "grooming-pet",
    craft: "Toilettage mobile",
    badge: "Fiche animal",
    draft: {
      title: "Fiche animal avant toilettage",
      intro:
        "Aide à préparer le matériel, le shampoing adapté et le temps nécessaire pour votre compagnon.",
      review: "none",
      frequency: { kind: "reuse_completed_for_days", days: 180 },
      fields: [
        {
          id: "pet_name_breed",
          type: "short_text",
          label: "Prénom, race et âge de l’animal",
          required: true,
          help: "Ex. Milo, Berger Australien, 3 ans.",
          showIf: null,
        },
        {
          id: "coat_state",
          type: "single_choice",
          label: "État actuel du pelage",
          required: true,
          help: null,
          options: [
            { id: "entretenu", label: "Bien brossé, peu de nœuds" },
            { id: "noeuds", label: "Quelques nœuds localisés" },
            { id: "feutre", label: "Nœuds importants / bourre" },
          ],
          showIf: null,
        },
        {
          id: "temperament",
          type: "short_text",
          label: "Sensibilités ou habitudes (bruit, pattes, séchoir…)",
          required: false,
          help: null,
          showIf: null,
        },
        {
          id: "vaccines",
          type: "attestation",
          label: "Animal à jour et en bonne forme",
          required: true,
          help: null,
          attestationText:
            "Je confirme que mon animal est identifié, à jour de ses traitements antiparasitaires et apte au toilettage.",
          showIf: null,
        },
      ],
    },
  },
  {
    id: "detailing-checkin",
    craft: "Detailing & Terrain",
    badge: "Check-in accès",
    draft: {
      title: "Préparation véhicule & accès intervention",
      intro:
        "Vérifions le modèle et l’accès sur place pour garantir une intervention sans imprévu.",
      review: "none",
      frequency: { kind: "every_appointment" },
      fields: [
        {
          id: "vehicle",
          type: "short_text",
          label: "Modèle du véhicule ou équipement concerné",
          required: true,
          help: "Ex. Peugeot 3008 noir, finition cuir.",
          showIf: null,
        },
        {
          id: "utilities",
          type: "boolean",
          label:
            "Disposez-vous d’une prise 220V et d’un point d’eau à proximité ?",
          required: true,
          help: null,
          showIf: null,
        },
        {
          id: "parking_note",
          type: "short_text",
          label: "Précisions d’accès (cour privée, box, code portail)",
          required: false,
          help: null,
          showIf: null,
        },
        {
          id: "checkin_ok",
          type: "attestation",
          label: "Autorisation d’intervention",
          required: true,
          help: null,
          attestationText:
            "J’autorise l’intervention sur le lieu indiqué et confirme avoir retiré les objets de valeur avant la prestation.",
          showIf: null,
        },
      ],
    },
  },
];

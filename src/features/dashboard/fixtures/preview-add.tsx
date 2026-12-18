"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/field";
import { ContactFields } from "@/features/crm/components/contact-fields";
import {
  checkContact,
  EMPTY_CONTACT,
} from "@/features/crm/client/contact-form";
import {
  checkService,
  EMPTY_SERVICE,
  durationLabel,
  priceInput,
} from "@/features/services/client/service-form";

export type PreviewItem = {
  section: "clients" | "services";
  name: string;
  summary: string;
  id: string;
};

// Reuse the production validators, never the actions or draft storage.
export function PreviewAdd({
  section,
  onAdd,
}: {
  section: PreviewItem["section"];
  onAdd: (item: PreviewItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [service, setService] = useState(EMPTY_SERVICE);
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const client = section === "clients";
  const title = client ? "Ajouter une cliente" : "Ajouter une prestation";
  const checked = checkService(service);
  const errors = checkContact(contact);
  const close = () => {
    setOpen(false);
    setSubmitted(false);
    setContact(EMPTY_CONTACT);
    setService(EMPTY_SERVICE);
  };
  return (
    <>
      <Button
        size="md"
        className="self-start"
        icon={<PlusIcon size={17} />}
        onClick={() => setOpen(true)}
      >
        {title}
      </Button>
      <Sheet
        open={open}
        onClose={close}
        title={title}
        description="Utilise des données fictives. Cet ajout reste dans cette liste de démo jusqu’au rechargement."
      >
        <form
          className="flex flex-col gap-4"
          autoComplete="off"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitted(true);
            if (client ? Object.keys(errors).length > 0 : !checked.ok) {
              requestAnimationFrame(
                () =>
                  event.target instanceof HTMLElement &&
                  event.target
                    .querySelector<HTMLElement>("[aria-invalid=true]")
                    ?.focus(),
              );
              return;
            }
            const id = crypto.randomUUID();
            if (client)
              onAdd({
                id,
                section,
                name: [contact.firstName.trim(), contact.lastName.trim()]
                  .filter(Boolean)
                  .join(" "),
                summary:
                  [contact.phone.trim(), contact.email.trim()]
                    .filter(Boolean)
                    .join(" · ") || "Aucun rendez-vous",
              });
            else if (checked.ok)
              onAdd({
                id,
                section,
                name: checked.command.name,
                summary:
                  durationLabel(checked.command.durationMinutes) +
                  " · " +
                  priceInput(checked.command.priceCents) +
                  " €",
              });
            close();
          }}
        >
          {client ? (
            <ContactFields
              value={contact}
              onChange={(field, value) =>
                setContact((prev) => ({ ...prev, [field]: value }))
              }
              errors={submitted ? errors : {}}
            />
          ) : (
            (["name", "duration", "price"] as const).map((field) => (
              <TextField
                key={field}
                label={
                  {
                    name: "Nom de la prestation",
                    duration: "Durée (min)",
                    price: "Prix (€)",
                  }[field]
                }
                inputMode={
                  field === "price"
                    ? "decimal"
                    : field === "duration"
                      ? "numeric"
                      : "text"
                }
                data-autofocus={field === "name" ? "" : undefined}
                value={service[field]}
                onChange={(event) =>
                  setService({ ...service, [field]: event.target.value })
                }
                error={
                  submitted && !checked.ok ? checked.errors[field] : undefined
                }
              />
            ))
          )}
          <Button type="submit">Ajouter à l’aperçu</Button>
        </form>
      </Sheet>
    </>
  );
}

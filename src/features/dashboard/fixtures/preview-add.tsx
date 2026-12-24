"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { ContactFields } from "@/features/crm/components/contact-fields";
import {
  checkContact,
  EMPTY_CONTACT,
} from "@/features/crm/client/contact-form";
import type { DirectoryClientDto } from "@/features/crm/types";
import { newSampleClient } from "./sample-clients";

// Reuse the production validators, never the actions or draft storage.
export function PreviewAddClient({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (client: DirectoryClientDto) => void;
}) {
  const [submitted, setSubmitted] = useState(false);
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const errors = checkContact(contact);
  const close = () => {
    onClose();
    setSubmitted(false);
    setContact(EMPTY_CONTACT);
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Ajouter une cliente"
      description="Utilise des données fictives. Cet ajout reste dans cette liste de démo jusqu’au rechargement."
    >
      <form
        className="flex flex-col gap-4"
        autoComplete="off"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (Object.keys(errors).length > 0) {
            requestAnimationFrame(
              () =>
                event.target instanceof HTMLElement &&
                event.target
                  .querySelector<HTMLElement>("[aria-invalid=true]")
                  ?.focus(),
            );
            return;
          }
          onAdd(newSampleClient(contact));
          close();
        }}
      >
        <ContactFields
          value={contact}
          onChange={(field, value) =>
            setContact((prev) => ({ ...prev, [field]: value }))
          }
          errors={submitted ? errors : {}}
        />
        <Button type="submit">Ajouter à l’aperçu</Button>
      </form>
    </Sheet>
  );
}

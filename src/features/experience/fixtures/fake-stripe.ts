// Stripe's card fields, imitated for the previews: nothing is sent, no card is
// read. A number ending in 0002 is refused.

export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function installStripe(onPaid: () => void) {
  // Missing over plain http, which is how a phone reaches this page.
  crypto.randomUUID ??= () => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
  };
  let number: HTMLInputElement;
  const confirm = async () => {
    await wait(1200);
    if (number.value.replaceAll(" ", "").endsWith("0002"))
      return {
        error: {
          type: "card_error",
          message: "Votre carte a été refusée. Essayez-en une autre.",
        },
      };
    onPaid();
    return { paymentIntent: { status: "succeeded" } };
  };
  Object.assign(window, {
    Stripe: () => ({
      elements: ({ appearance }: { appearance: { variables: object } }) => ({
        create: () => {
          const look = appearance.variables as Record<string, string>;
          const box = document.createElement("div");
          let ready = () => {};
          return {
            on: (event: string, handler: () => void) => {
              if (event === "ready") ready = handler;
            },
            destroy: () => box.remove(),
            mount: (node: HTMLElement) => {
              box.style.cssText =
                "display:grid;grid-template-columns:1fr 1fr;gap:12px";
              for (const [label, value, wide] of [
                ["Numéro de carte", "4242 4242 4242 4242", true],
                ["Date d’expiration", "12 / 34", false],
                ["Code de sécurité", "123", false],
              ] as const) {
                const field = document.createElement("label");
                field.style.cssText = `display:grid;gap:4px;font:14px ${look.fontFamily};color:${look.colorText};${wide ? "grid-column:1/-1" : ""}`;
                const input = document.createElement("input");
                input.value = value;
                input.inputMode = "numeric";
                input.style.cssText = `min-width:0;height:46px;padding:0 12px;font-size:16px;border-radius:${look.borderRadius};border:1px solid color-mix(in srgb, ${look.colorText} 20%, transparent);background:${look.colorBackground};color:${look.colorText}`;
                field.append(label, input);
                if (wide) number = input;
                box.append(field);
              }
              node.append(box);
              setTimeout(() => ready(), 700);
            },
          };
        },
      }),
      confirmPayment: confirm,
      confirmSetup: confirm,
      retrievePaymentIntent: async () => ({
        paymentIntent: { status: "requires_payment_method" },
      }),
    }),
  });
}

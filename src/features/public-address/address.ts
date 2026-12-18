// Her permanent public address (docs/PUBLIC_ADDRESS_CONTRACT.md): printed in
// her QR code, so its origin never follows the app's own host.
export const PERMANENT_ORIGIN = "https://higani.com";
/** Its hosts: ours, and they serve only these addresses (permanent-host.ts). */
export const PERMANENT_HOSTS = ["higani.com", "www.higani.com"];

/** Upper case only, without I, L, O, U, 0, 1 (business_public_codes). */
const CODE = /^[A-HJKMNP-TV-Z2-9]{10}$/;

export function parsePublicCode(value: string) {
  const code = value.toUpperCase();
  return CODE.test(code) ? code : null;
}

export const permanentAddress = (code: string) =>
  `${PERMANENT_ORIGIN}/Q/${code}`;

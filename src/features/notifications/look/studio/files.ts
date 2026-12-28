/**
 * Safari writes details of its own (EXIF) in what a canvas gives, and the
 * server takes no picture that carries any: they are cut out here.
 */
export function withoutDetails(
  file: Uint8Array<ArrayBuffer>,
): Uint8Array<ArrayBuffer> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const png = file[0] === 0x89;
  const kept: Uint8Array[] = [file.subarray(0, png ? 8 : 2)];
  let at = png ? 8 : 2;
  while (at + 4 <= file.length) {
    // A JPEG's drawing itself runs to the end.
    if (!png && file[at + 1] === 0xda) {
      kept.push(file.subarray(at));
      break;
    }
    const size = png ? view.getUint32(at) + 12 : view.getUint16(at + 2) + 2;
    const details = png
      ? view.getUint32(at + 4) === 0x65584966 // eXIf
      : file[at + 1] === 0xe1;
    if (!details) kept.push(file.subarray(at, at + size));
    at += size;
  }
  const whole = new Uint8Array(kept.reduce((sum, p) => sum + p.length, 0));
  let to = 0;
  for (const part of kept) {
    whole.set(part, to);
    to += part.length;
  }
  return whole;
}

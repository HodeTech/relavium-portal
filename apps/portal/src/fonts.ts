import sans from "../brand/dm-sans.woff2?inline";
import sansExtra from "../brand/dm-sans-extended.woff2?inline";
import sansLicense from "../brand/dm-sans-license.txt?raw";
import serif from "../brand/fraunces.woff2?inline";
import serifExtra from "../brand/fraunces-extended.woff2?inline";
import serifLicense from "../brand/fraunces-license.txt?raw";

export const notices = [sansLicense, serifLicense];

// Keep all four local subsets in the three-file web build.
// A missing FontFace API or rejected font must leave the fallbacks usable.
function register(name: string, source: string, weight: string, extended = false) {
  if (typeof FontFace === "undefined") return;
  const binary = atob(source.slice(source.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.codePointAt(i) ?? 0;
  const face = new FontFace(name, bytes, {
    weight,
    display: "swap",
    unicodeRange: extended ? "U+011E-011F, U+0130, U+015E-015F" : "U+0000-10FFFF",
  });
  document.fonts.add(face);
}
register("Portal Sans", sans, "400 800");
register("Portal Sans", sansExtra, "400 800", true);
register("Portal Serif", serif, "610");
register("Portal Serif", serifExtra, "610", true);

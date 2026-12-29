import { register, sansLicense } from "@portal/ui/fonts";
import serif from "../brand/fraunces.woff2?inline";
import serifExtra from "../brand/fraunces-extended.woff2?inline";
import serifLicense from "../brand/fraunces-license.txt?raw";

export const notices = [sansLicense, serifLicense];

register("Portal Serif", serif, "610");
register("Portal Serif", serifExtra, "610", true);

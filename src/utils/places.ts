import { D2R } from "@wwtelescope/astro";
import { Imageset, Place } from "@wwtelescope/engine";

export function imagesetFor(place: Place): Imageset | null {
  return place.get_studyImageset() ?? place.get_backgroundImageset();
}

/** A unique key: the imageset's tile url (a Place's own url is usually empty). */
export function placeKey(place: Place): string {
  return imagesetFor(place)?.get_url() || place.get_url() || place.get_name();
}

/** Imageset center (falls back to the place's position), in degrees. */
export function placeCenter(place: Place): { ra: number; dec: number } {
  const imageset = imagesetFor(place);
  return { ra: imageset?.get_centerX() ?? place.get_RA() * 15, dec: imageset?.get_centerY() ?? place.get_dec() };
}

/** Angle between two sky positions; inputs in degrees, result in radians. */
export function angularDistance(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const [a1, d1, a2, d2] = [ra1 * D2R, dec1 * D2R, ra2 * D2R, dec2 * D2R];
  const cos = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(a1 - a2);
  return Math.acos(Math.min(1, Math.max(-1, cos)));
}

import { type Imageset } from "@wwtelescope/engine";
import { ProjectionType } from "@wwtelescope/engine-types";

const D2R = Math.PI / 180;

/** FITS header cards, one per line or as one string of 80-character cards (e.g. astropy's Header.tostring()) */
function headerCards(text: string): string[] {
  const t = text.replace(/\r/g, "").replace(/\s+$/, "");
  return t.includes("\n") ? t.split("\n") : (t.match(/.{1,80}/g) ?? []);
}

function cardKey(card: string): string | undefined {
  return /^\s*([A-Z0-9_-]+)\s*=/.exec(card)?.[1];
}

function cardNumber(cards: string[], key: string): number | undefined {
  const card = cards.find((c) => cardKey(c) === key);
  if (!card) return undefined;
  const value = Number(card.split("=")[1].split("/")[0].trim().replace(/D/i, "E"));
  return Number.isFinite(value) ? value : undefined;
}

const formatCard = (key: string, value: number) => `${key.padEnd(8)}= ${`${value}`.toUpperCase().padStart(20)}`;

/**
 * The WCS that matches where the imageset is now, written into the original header (the one the
 * image was tiled with). The inverse of wwt_data_formats' ImageSet.set_position_from_wcs, plus the
 * app's flip: a flipped image gets the opposite parity (negative CD determinant), which toasty's
 * tile-study flips back on its own (ensure_negative_parity).
 *
 * The original header is required: a tiled WTML doesn't record the image size (NAXIS1/2), which
 * the reference pixel depends on, because toasty centers the image in the tile pyramid.
 */
export function correctedWcs(imageset: Imageset, flipped: boolean, originalHeader: string) {
  const cards = headerCards(originalHeader);
  const required = ["NAXIS1", "NAXIS2", "CRPIX1", "CRPIX2"];
  const [width, height, crpix1, crpix2] = required.map((key) => cardNumber(cards, key));
  const missing = required.filter((key) => cardNumber(cards, key) === undefined);
  if (width === undefined || height === undefined || crpix1 === undefined || crpix2 === undefined) {
    return { missing, header: "", crpixShift: [0, 0] };
  }

  const skyImage = imageset.get_projection() === ProjectionType.skyImage;
  // a skyImage flips with bottomsUp. a tiled one only has the app's flip
  const mirrored = skyImage ? imageset.get_bottomsUp() : flipped;
  const base = imageset.get_baseTileDegrees();
  const scale = skyImage ? base : base / (256 * 2 ** imageset.get_levels());
  const offsetX = imageset.get_offsetX();
  const offsetY = imageset.get_offsetY();
  const rot = imageset.get_rotation() * D2R;
  const parity = mirrored ? -1 : 1;

  const values: Record<string, number> = {
    CRVAL1: imageset.get_centerX(),
    CRVAL2: imageset.get_centerY(),
    // wwt_data_formats uses refpix = CRPIX - 0.5
    CRPIX1: skyImage ? offsetX + 0.5 : Math.floor((width + 1) / 2) + 0.5 - offsetX / scale,
    CRPIX2: skyImage ? height - offsetY + 0.5 : Math.floor((height + 1) / 2) + 0.5 + offsetY / scale,
    // a flip negates the pixel-x column
    CD1_1: -parity * scale * Math.cos(rot),
    CD1_2: -scale * Math.sin(rot),
    CD2_1: parity * scale * Math.sin(rot),
    CD2_2: -scale * Math.cos(rot),
  };

  // the CD matrix replaces any CDELT/PC/CROTA description
  const superseded = /^(CDELT[12]|CROTA[12]|PC[12]_[12])$/;
  const out: string[] = [];
  const written = new Set<string>();
  for (const card of cards) {
    const key = cardKey(card);
    if (key && superseded.test(key)) continue;
    if (key && key in values) {
      out.push(formatCard(key, values[key]));
      written.add(key);
    } else {
      out.push(card);
    }
  }
  const unwritten = Object.keys(values).filter((key) => !written.has(key));
  const afterCrpix = out.findIndex((card) => cardKey(card) === "CRPIX2") + 1;
  out.splice(afterCrpix, 0, ...unwritten.map((key) => formatCard(key, values[key])));

  // give it back the way it came: lines, or one string of 80-character cards
  const header = originalHeader.includes("\n") ? out.join("\n") : out.map((card) => card.padEnd(80)).join("");
  return { missing, header, crpixShift: [values.CRPIX1 - crpix1, values.CRPIX2 - crpix2] };
}

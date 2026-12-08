/* Reading and editing WTML without rewriting it. The file is parsed only to find the images; an export
   patches the alignment attributes in the original text, so everything else (descriptions, places,
   custom X* attributes, whitespace) stays byte for byte as it was. */

/** The ImageSet attributes the alignment tools may change. */
export interface Alignment {
  CenterX: number;
  CenterY: number;
  Rotation: number;
  BaseDegreesPerTile: number;
}

export interface WtmlImage {
  name: string;
  url: string;
  thumbnail: string;
  /** the place's ZoomLevel, 0 if it has none */
  zoom: number;
  /** the position of this image's ImageSet tag among all of the file's ImageSet tags */
  index: number;
  original: Alignment;
}

/** The images of a WTML (one per place, in file order) and the name of its folder. */
export function parseWtml(text: string): { name: string; images: WtmlImage[] } {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const folder = doc.querySelector("Folder");
  if (doc.querySelector("parsererror") || !folder) throw new Error("not a WTML file");
  const imagesets = [...doc.querySelectorAll("ImageSet")];
  const images: WtmlImage[] = [];
  for (const place of doc.querySelectorAll("Place")) {
    const el =
      place.querySelector("ForegroundImageSet > ImageSet") ??
      place.querySelector("BackgroundImageSet > ImageSet") ??
      place.querySelector(":scope > ImageSet");
    const url = el?.getAttribute("Url");
    if (!el || !url) continue;
    const num = (attr: string, fallback = 0) => Number(el.getAttribute(attr) ?? fallback);
    images.push({
      name: place.getAttribute("Name") || el.getAttribute("Name") || "Untitled",
      url,
      thumbnail: place.getAttribute("Thumbnail") || el.querySelector("ThumbnailUrl")?.textContent || "",
      zoom: Number(place.getAttribute("ZoomLevel")) || 0,
      index: imagesets.indexOf(el),
      original: {
        CenterX: num("CenterX"),
        CenterY: num("CenterY"),
        Rotation: num("Rotation"),
        BaseDegreesPerTile: num("BaseDegreesPerTile"),
      },
    });
  }
  if (!images.length) throw new Error("no images in it");
  return { name: folder.getAttribute("Name") ?? "", images };
}

/** Sky offsets (arcsec on the sky, so RA is scaled by cos dec), rotation (deg), scale (percent). */
export interface Delta {
  ra: number;
  dec: number;
  rotation: number;
  scale: number;
}

export const noDelta = (): Delta => ({ ra: 0, dec: 0, rotation: 0, scale: 0 });
export const isMoved = (d: Delta) => d.ra !== 0 || d.dec !== 0 || d.rotation !== 0 || d.scale !== 0;

/** The alignment an image has with a delta applied (exactly its original when the delta is zero). */
export function aligned(o: Alignment, d: Delta): Alignment {
  return {
    CenterX: o.CenterX + d.ra / 3600 / Math.cos((o.CenterY * Math.PI) / 180),
    CenterY: o.CenterY + d.dec / 3600,
    Rotation: o.Rotation + d.rotation,
    BaseDegreesPerTile: o.BaseDegreesPerTile * (1 + d.scale / 100),
  };
}

/** Matches comments (to skip) and ImageSet start tags. */
const TAG = /<!--[\s\S]*?-->|<ImageSet\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g;

/** The text with the given attributes set on the ImageSet tags at the given indexes; nothing else changes. */
export function patchWtml(text: string, edits: Map<number, Partial<Alignment>>): string {
  let index = -1;
  return text.replace(TAG, (tag) => {
    if (tag.startsWith("<!--")) return tag;
    const changes = edits.get(++index);
    if (!changes) return tag;
    for (const [attr, value] of Object.entries(changes)) {
      const text = `${+value.toPrecision(15)}`;
      const existing = new RegExp(`(\\s${attr}=)(["'])[^"']*\\2`);
      tag = existing.test(tag)
        ? tag.replace(existing, (_, pre, quote) => `${pre}${quote}${text}${quote}`)
        : tag.replace(/\s*(\/?)>$/, ` ${attr}="${text}"$1>`);
    }
    return tag;
  });
}

/* The file is parsed only to find the images. An export patches the alignment attributes in the
   original text, so everything else (places, descriptions, custom X* attributes, whitespace) is kept. */

/** The ImageSet attributes the alignment tools may change. */
export interface Alignment {
  CenterX: number;
  CenterY: number;
  Rotation: number;
  BaseDegreesPerTile: number;
  OffsetX: number;
  OffsetY: number;
  BottomsUp: boolean;
}

export interface WtmlImage {
  name: string;
  url: string;
  thumbnail: string;
  /** the place's ZoomLevel (zoomDeg), 0 if it has none */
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
    // as the engine reads them: parseFloat, and 0 when missing
    const num = (attr: string) => parseFloat(el.getAttribute(attr) ?? "0");
    images.push({
      // a WTML name can list alternates after a ";"
      name: (place.getAttribute("Name") || el.getAttribute("Name") || "Untitled").split(";")[0].trim(),
      url,
      thumbnail: place.getAttribute("Thumbnail") || el.querySelector("ThumbnailUrl")?.textContent || "",
      zoom: Number(place.getAttribute("ZoomLevel")) || 0,
      index: imagesets.indexOf(el),
      original: {
        CenterX: num("CenterX"),
        CenterY: num("CenterY"),
        Rotation: num("Rotation"),
        BaseDegreesPerTile: num("BaseDegreesPerTile"),
        OffsetX: num("OffsetX"),
        OffsetY: num("OffsetY"),
        BottomsUp: /^true$/i.test(el.getAttribute("BottomsUp") ?? ""),
      },
    });
  }
  if (!images.length) throw new Error("no images in it");
  return { name: folder.getAttribute("Name") ?? "", images };
}

/** The attributes of `live` that differ from `original`. */
export function changedAlignment(original: Alignment, live: Alignment): Partial<Alignment> {
  const changes: Partial<Alignment> = {};
  for (const key of Object.keys(live) as (keyof Alignment)[]) {
    if (live[key] !== original[key]) Object.assign(changes, { [key]: live[key] });
  }
  return changes;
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
      const text = typeof value === "boolean" ? (value ? "True" : "False") : `${+value.toPrecision(15)}`;
      const existing = new RegExp(`(\\s${attr}=)(["'])[^"']*\\2`);
      tag = existing.test(tag)
        ? tag.replace(existing, (_, pre, quote) => `${pre}${quote}${text}${quote}`)
        : tag.replace(/\s*(\/?)>$/, ` ${attr}="${text}"$1>`);
    }
    return tag;
  });
}

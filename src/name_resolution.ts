/**
 * Object name / coordinate resolution with SIMBAD and Sesame, across the CDS mirrors.
 * Mirrors: https://cds.unistra.fr/ ("Mirrors": CfA Harvard, IDIA South Africa).
 * The mirror that last answered is remembered in localStorage and tried first.
 */

export interface ResolvedObject {
  name?: string; // user provided name
  oname?: string; // official name
  otype?: string; // object type
  raDeg?: number; // ra in degrees
  decDeg?: number; // dec in degrees
  size?: number; // major-axis diameter in deg, if available
  source?: string; // host that answered
}

/** A real "no such object" answer (as opposed to a mirror being down). */
export class NotFoundError extends Error {}

const SIMBAD_MIRRORS = ["https://simbad.cds.unistra.fr", "https://simbad.cfa.harvard.edu", "https://simbad.idia.ac.za"];
const SESAME_MIRRORS = [
  "https://cds.unistra.fr/cgi-bin/nph-sesame",
  "https://vizier.cfa.harvard.edu/viz-bin/nph-sesame",
  "https://vizier.idia.ac.za/viz-bin/nph-sesame",
];
const TIMEOUT_MS = 8000;

type Service = "simbad" | "sesame";
const storageKey = (service: Service) => `wwt-playground:mirror:${service}`;

function rememberedMirror(service: Service): string | null {
  try {
    return localStorage.getItem(storageKey(service));
  } catch {
    return null;
  }
}

function rememberMirror(service: Service, base: string) {
  try {
    localStorage.setItem(storageKey(service), base);
  } catch {
    // no storage (private window etc.): just don't remember
  }
}

// the text, and the host that actually answered (CDS may redirect to a mirror)
async function fetchText(url: string): Promise<{ text: string; host: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return { text: await res.text(), host: new URL(res.url || url).hostname };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Try each mirror (remembered one first) until one gives a real answer.
 * `read` parses the response text: it throws NotFoundError for "no such object" (a real answer: stop,
 * the other mirrors have the same data) and anything else for a broken mirror (try the next one).
 */
async function fromMirrors<T>(service: Service, mirrors: string[], url: (base: string) => string, read: (text: string) => T): Promise<T & { source: string }> {
  const saved = rememberedMirror(service);
  const order = saved && mirrors.includes(saved) ? [saved, ...mirrors.filter((m) => m !== saved)] : mirrors;
  let lastError: unknown;
  for (const base of order) {
    try {
      const { text, host } = await fetchText(url(base));
      const out = read(text);
      rememberMirror(service, base);
      return { ...out, source: host };
    } catch (e) {
      if (e instanceof NotFoundError) {
        rememberMirror(service, base);
        throw e;
      }
      lastError = e;
      console.warn(`${service} mirror ${base} failed`, e);
    }
  }
  throw new Error(`No ${service} mirror responded`, { cause: lastError });
}

/* ---- SIMBAD name resolver (JSON) ---- */

interface SimbadNameResolverJSON {
  ra?: number;
  dec?: number;
  mainId?: string;
  otype?: string;
  dim_majaxis?: number; // arcmin
  dim_minaxis?: number; // arcmin
}

function readSimbadJson(text: string): ResolvedObject {
  // "!! 'name': No known catalog could be found" is SIMBAD's not-found answer
  if (text.trimStart().startsWith("!!")) throw new NotFoundError(text.trim());
  const json = JSON.parse(text) as SimbadNameResolverJSON | SimbadNameResolverJSON[]; // not JSON = broken mirror
  const obj = Array.isArray(json) ? json[0] : json;
  if (obj?.ra == null || obj?.dec == null) throw new NotFoundError("no coordinates");
  return {
    raDeg: obj.ra,
    decDeg: obj.dec,
    oname: obj.mainId,
    otype: obj.otype,
    size: obj.dim_majaxis ? obj.dim_majaxis / 60 : undefined,
  };
}

export function simbadNameResolver(name: string): Promise<ResolvedObject> {
  const params = new URLSearchParams({ ident: name, output: "json", option: "strict" });
  return fromMirrors("simbad", SIMBAD_MIRRORS, (base) => `${base}/simbad/sim-nameresolver?${params}`, readSimbadJson).then((o) => ({ name, ...o }));
}

/* ---- Sesame (SIMBAD, NED, VizieR) ---- */

function readSesameXml(text: string): ResolvedObject {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror") || doc.documentElement.nodeName !== "Sesame") {
    throw new Error("not a Sesame response"); // broken mirror
  }
  for (const r of doc.querySelectorAll("Resolver")) {
    const ra = r.querySelector("jradeg")?.textContent;
    const dec = r.querySelector("jdedeg")?.textContent;
    if (ra && dec) {
      return {
        oname: r.querySelector("oname")?.textContent ?? undefined,
        otype: r.querySelector("otype")?.textContent ?? undefined,
        raDeg: parseFloat(ra),
        decDeg: parseFloat(dec),
      };
    }
  }
  throw new NotFoundError("nothing found");
}

/** Sesame: https://vizier.cds.unistra.fr/vizier/doc/sesame.htx. `svna` = which databases, in order (Simbad, NED, VizieR). */
export function sesameNameResolver(name: string, svna = "SNV"): Promise<ResolvedObject> {
  return fromMirrors("sesame", SESAME_MIRRORS, (base) => `${base}/-oxp/${svna}?${encodeURIComponent(name)}`, readSesameXml).then((o) => ({ name, ...o }));
}

/** Resolve a name with Sesame (it asks SIMBAD, then NED, then VizieR), across its mirrors. */
export function resolveName(name: string): Promise<ResolvedObject> {
  return sesameNameResolver(name);
}

/* ---- SIMBAD coordinate query: the nearest object to a position ---- */

function readSimbadASCII(text: string): ResolvedObject {
  if (!text.includes("SIMBAD")) throw new Error("not a SIMBAD response"); // broken mirror
  const coords = text.match(/Coordinates.*: (\d*\.\d* [+-]\d*\.\d*)/)?.[1];
  const omatch = text.match(/Object (.*?)---(.*?)---/);
  if (!coords || !omatch) throw new NotFoundError("no object near those coordinates");
  const [raDeg, decDeg] = coords.split(" ").map(parseFloat);
  const sizes = text
    .match(/Angular size: ([\d. ]*)/)?.[1]
    ?.trim()
    .split(/\s+/)
    .map(parseFloat);
  return {
    oname: omatch[1].trim(),
    otype: omatch[2].trim().replace(/^NAME/, "").trim(),
    raDeg,
    decDeg,
    size: sizes?.[0] ? sizes[0] / 60 : undefined,
  };
}

/** The SIMBAD object nearest (raDeg, decDeg) within radiusArcSec. */
export function simbadResolveCoordinates(raDeg: number, decDeg: number, radiusArcSec = 60): Promise<ResolvedObject> {
  const params = new URLSearchParams({
    Coord: `${raDeg} ${decDeg}`,
    Radius: `${radiusArcSec}`,
    "Radius.unit": "arcsec",
    CooFrame: "ICRS",
    CooEpoch: "2000",
    CooEquinox: "2000",
    "output.format": "ASCII",
    // 1 = the nearest object's full page; more than one gives a table readSimbadASCII can't read
    "output.max": "1",
    "list.otypesel": "on",
    otypedisp: "S",
    "obj.coo1": "on",
    frame1: "ICRS",
    epoch1: "J2000",
    equi1: "2000",
    coodisp1: "d",
    "obj.sizesel": "on",
  });
  return fromMirrors("simbad", SIMBAD_MIRRORS, (base) => `${base}/simbad/sim-coo?${params}`, readSimbadASCII);
}

/* ---- Typed coordinates (no network) ---- */

/**
 * Parse a position typed by the user. Accepts
 *   decimal degrees:  "83.82 -5.39", "83.82, -5.39"
 *   sexagesimal:      "05:35:17.3 -05:23:28", "05 35 17.3 -05 23 28", "5h35m17.3s -5d23m28s" (RA in hours)
 * Returns null when the text isn't coordinates (then it's treated as a name).
 */
export function parseCoordinates(text: string): { raDeg: number; decDeg: number } | null {
  const valid = (raDeg: number, decDeg: number) => (raDeg >= 0 && raDeg < 360 && Math.abs(decDeg) <= 90 ? { raDeg, decDeg } : null);

  const decimal = text.match(/^\s*(\d+(?:\.\d+)?)\s*[\s,]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
  if (decimal) return valid(parseFloat(decimal[1]), parseFloat(decimal[2]));

  // sexagesimal: unit letters / colons become spaces, then exactly six numbers
  const tokens = text
    .replace(/[hdms:°'"′″]/gi, " ")
    .trim()
    .split(/[\s,]+/);
  if (tokens.length !== 6 || !tokens.every((t) => /^[+-]?\d+(\.\d+)?$/.test(t))) return null;
  const [h, m, s, d, dm, ds] = tokens.map(parseFloat);
  const sign = tokens[3].startsWith("-") ? -1 : 1;
  return valid((h + m / 60 + s / 3600) * 15, sign * (Math.abs(d) + dm / 60 + ds / 3600));
}

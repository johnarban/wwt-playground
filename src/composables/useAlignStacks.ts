import { ref, shallowRef } from "vue";
import { engineStore } from "@wwtelescope/engine-pinia";
import { D2R, R2D } from "@wwtelescope/astro";
import { WWTControl, type ImageSetLayer, type Imageset } from "@wwtelescope/engine";
import { ProjectionType } from "@wwtelescope/engine-types";
import { changedAlignment, parseWtml, patchWtml, type Alignment, type WtmlImage } from "@/utils/wtmlEdit";
import { imagesetToWtml } from "@/wtml";
import { resetTileGeometry } from "@/edit_tile_cache";
import { createStudyImageset } from "@/imageset_manipulation";
import { useImagesetLoader } from "@/composables/useImagesetLoader";

/** One loaded WTML (or dropped image). Its current image is the one on the sky. */
export interface Stack {
  id: number;
  fileName: string;
  name: string;
  /** the file as loaded, which exports patch. null for a dropped image, which has no file */
  text: string | null;
  images: WtmlImage[];
  current: number;
  /** only one stack is unlocked at a time, and only its current image can move */
  locked: boolean;
  visible: boolean;
  opacity: number;
}

const imagesetFor = (image: WtmlImage) => WWTControl.singleton.getImageSetByUrl(image.url);

/** Only a tan (tiled) or skyImage imageset has a place on the sky to move; an all-sky one (TOAST, Healpix) doesn't. */
export const isPositionable = (iset: Imageset) =>
  iset.get_projection() === ProjectionType.tan || iset.get_projection() === ProjectionType.skyImage;

function alignmentOf(iset: Imageset): Alignment {
  return {
    CenterX: iset.get_centerX(),
    CenterY: iset.get_centerY(),
    Rotation: iset.get_rotation(),
    BaseDegreesPerTile: iset.get_baseTileDegrees(),
    OffsetX: iset.get_offsetX(),
    OffsetY: iset.get_offsetY(),
    BottomsUp: iset.get_bottomsUp(),
  };
}

function setAlignment(iset: Imageset, a: Alignment) {
  iset.set_centerX(a.CenterX);
  iset.set_centerY(a.CenterY);
  iset.set_rotation(a.Rotation);
  iset.set_baseTileDegrees(a.BaseDegreesPerTile);
  iset.set_offsetX(a.OffsetX);
  iset.set_offsetY(a.OffsetY);
  iset.set_bottomsUp(a.BottomsUp);
  iset._computeMatrix();
  resetTileGeometry(iset);
}

const wrap = (deg: number) => ((deg + 540) % 360) - 180;

/** Where `p` goes when the sky turns, scales and shifts so that `from` lands on `to` (flat sky about `from`). */
function carry(p: Alignment, from: Alignment, to: Alignment, tan: boolean): Alignment {
  const theta = (to.Rotation - from.Rotation) * D2R;
  const k = to.BaseDegreesPerTile / from.BaseDegreesPerTile;
  const cosDec = Math.cos(from.CenterY * D2R);
  // x to the west, y to the north, as the pin drag has it
  const x = -wrap(p.CenterX - from.CenterX) * cosDec;
  const y = p.CenterY - from.CenterY;
  const nx = k * (x * Math.cos(theta) - y * Math.sin(theta));
  const ny = k * (x * Math.sin(theta) + y * Math.cos(theta));
  return {
    ...p,
    CenterX: to.CenterX - nx / cosDec,
    CenterY: to.CenterY + ny,
    Rotation: p.Rotation + (to.Rotation - from.Rotation),
    BaseDegreesPerTile: p.BaseDegreesPerTile * k,
    // a tan imageset's offsets are in degrees, so they scale with it. a skyImage's are pixels
    OffsetX: tan ? p.OffsetX * k : p.OffsetX,
    OffsetY: tan ? p.OffsetY * k : p.OffsetY,
  };
}

export function useAlignStacks() {
  const store = engineStore();

  // first is drawn on top
  const stacks = ref<Stack[]>([]);
  const error = ref("");
  // the unlocked stack's layer: the one the positioner moves
  const activeLayer = shallowRef<ImageSetLayer | null>(null);
  // the imagesets aren't reactive. bump this when one is moved, so edited() is read again
  const tick = ref(0);
  const layers = new Map<number, ImageSetLayer>();
  let nextId = 1;

  // the linked images (by URL, as the engine knows them), on the sky or not: they move together
  const linked = ref(new Set<string>());
  const isLinked = (image: WtmlImage) => linked.value.has(image.url);
  // the linked group as it was when it last changed. the followers are moved from here by however
  // much the active image has moved since, so moving it back puts them back exactly
  let snapshot: { active: Imageset; from: Alignment; followers: [Imageset, Alignment][] } | null = null;

  let lastActiveUrl: string | undefined;

  function updateActive() {
    const stack = stacks.value.find((s) => !s.locked);
    activeLayer.value = stack ? (layers.get(stack.id) ?? null) : null;
    const image = activeImage();
    if (image && image.url !== lastActiveUrl) {
      lastActiveUrl = image.url;
      // editing an image outside the group breaks the group, so it can't be moved by accident
      if (!isLinked(image)) linked.value.clear();
    }
    resnap();
  }

  const activeImage = () => {
    const stack = stacks.value.find((s) => !s.locked);
    return stack && layers.has(stack.id) ? stack.images[stack.current] : undefined;
  };

  function resnap() {
    snapshot = null;
    const image = activeImage();
    const active = image && isLinked(image) ? imagesetFor(image) : null;
    if (!active) return;
    const followers = [...linked.value]
      .map((url) => WWTControl.singleton.getImageSetByUrl(url))
      .filter((iset): iset is Imageset => !!iset && iset !== active && isPositionable(iset))
      .map((iset): [Imageset, Alignment] => [iset, alignmentOf(iset)]);
    if (followers.length) snapshot = { active, from: alignmentOf(active), followers };
  }

  /** Move the linked images along with the active one. */
  function follow() {
    if (!snapshot || activeLayer.value?.get_imageSet() !== snapshot.active) return;
    const { from, followers } = snapshot;
    const to = alignmentOf(snapshot.active);
    const home = to.CenterX === from.CenterX && to.CenterY === from.CenterY && to.Rotation === from.Rotation && to.BaseDegreesPerTile === from.BaseDegreesPerTile;
    for (const [iset, p] of followers) {
      setAlignment(iset, home ? p : carry(p, from, to, iset.get_projection() !== ProjectionType.skyImage));
    }
  }

  /** The images that move with the active one, and whether each is on the sky. */
  const linkedOthers = () => {
    const image = activeImage();
    if (!image || !isLinked(image)) return [];
    // one entry per imageset: an image in two files (one URL) is one imageset
    const byUrl = new Map<string, { name: string; shown: boolean; files: number }>();
    for (const s of stacks.value) {
      for (const im of s.images) {
        if (im.url === image.url || !isLinked(im)) continue;
        const shown = s.visible && s.images[s.current] === im;
        const seen = byUrl.get(im.url);
        if (seen) Object.assign(seen, { shown: seen.shown || shown, files: seen.files + 1 });
        else byUrl.set(im.url, { name: im.name, shown, files: 1 });
      }
    }
    return [...byUrl.values()].map((l) => ({ name: l.files > 1 ? `${l.name} (in ${l.files} files)` : l.name, shown: l.shown }));
  };

  /** the stack being edited is hidden, so a drag would move what can't be seen */
  const activeHidden = () => stacks.value.some((s) => !s.locked && !s.visible);

  /** "file · 4/25" for the stack being edited */
  const activeContext = () => {
    const stack = stacks.value.find((s) => !s.locked);
    return stack ? `${stack.name} · ${stack.current + 1}/${stack.images.length}` : "";
  };

  function unlinkAll() {
    linked.value.clear();
    resnap();
  }

  function applyOrder() {
    // each goes to the end of the draw list, so the first stack ends up drawn last
    [...stacks.value].reverse().forEach((s) => {
      const layer = layers.get(s.id);
      if (layer) store.setImageSetLayerOrder({ id: `${layer.id}`, order: Number.MAX_SAFE_INTEGER });
    });
  }

  function changes(image: WtmlImage): Partial<Alignment> {
    void tick.value;
    const iset = imagesetFor(image);
    return iset ? changedAlignment(image.original, alignmentOf(iset)) : {};
  }

  const edited = (image: WtmlImage) => Object.keys(changes(image)).length > 0;
  const editedCount = (stack: Stack) => stack.images.filter(edited).length;

  /** Center on the image, at its place's zoom (or the current one). */
  function goTo(image: WtmlImage) {
    const iset = imagesetFor(image);
    if (!iset) return;
    store
      .gotoRADecZoom({
        raRad: iset.get_centerX() * D2R,
        decRad: iset.get_centerY() * D2R,
        zoomDeg: image.zoom || store.zoomDeg,
        instant: true,
      })
      // a newer goto supersedes it
      .catch(() => {});
  }

  function goToActive() {
    const stack = stacks.value.find((s) => !s.locked);
    const image = stack?.images[stack.current];
    if (image) goTo(image);
  }

  function removeLayer(stack: Stack) {
    const layer = layers.get(stack.id);
    if (!layer) return;
    layers.delete(stack.id);
    store.deleteLayer(layer.id);
  }

  /** Show image i of the stack in place of the one it showed, and (unless told not to) fly there. */
  async function select(stack: Stack, i: number, fly = true) {
    const image = stack.images[i];
    if (!image) return;
    stack.current = i;
    removeLayer(stack);
    updateActive();
    error.value = "";
    try {
      const layer = await store.addImageSetLayer({ url: image.url, mode: "preloaded", name: image.name, goto: false });
      // picked another image, or removed the stack, while it loaded
      if (stack.current !== i || !stacks.value.includes(stack) || layers.has(stack.id)) {
        store.deleteLayer(layer.id);
        return;
      }
      layers.set(stack.id, layer);
      layer.set_enabled(stack.visible);
      layer.set_opacity(stack.opacity);
      applyOrder();
      updateActive();
      if (fly) goTo(image);
    } catch (err) {
      error.value = `${image.name}: ${err instanceof Error ? err.message : "could not be shown"}`;
    }
  }

  /** A new stack goes on top, unlocked if nothing else is, and at half opacity if it covers others. */
  function add(stack: Omit<Stack, "id" | "current" | "locked" | "visible" | "opacity">) {
    // a file can have several images with one name: number those, so they can be told apart
    const count = new Map<string, number>();
    stack.images.forEach((im) => count.set(im.name, (count.get(im.name) ?? 0) + 1));
    stack.images.forEach((im, i) => {
      if ((count.get(im.name) ?? 0) > 1) im.name = `${im.name} #${i + 1}`;
    });
    stacks.value.unshift({
      ...stack,
      id: nextId++,
      current: 0,
      locked: stacks.value.some((s) => !s.locked),
      visible: true,
      opacity: stacks.value.length ? 0.5 : 1,
    });
    return stacks.value[0];
  }

  async function loadText(text: string, fileName: string, url: string) {
    const parsed = parseWtml(text);
    // registers the imagesets, so a layer can be made for just the one on the sky
    await store.loadImageCollection({ url, loadChildFolders: false });
    const urls = new Set(([] as string[]).concat(...stacks.value.map((s) => s.images.map((im) => im.url))));
    const shared = parsed.images.filter((im) => urls.has(im.url)).map((im) => im.name);
    const stack = add({ fileName, name: parsed.name || fileName.replace(/\.(wtml|xml)$/i, ""), text, images: parsed.images });
    // the view only moves to the new file if it is the one being edited
    await select(stack, 0, !stack.locked);
    // the engine keeps one imageset per URL, so these move in both files
    if (shared.length) error.value = `${fileName} shares ${shared.length} image(s) with a loaded file, so an edit to one moves both: ${shared.join(", ")}`;
  }

  async function loadFile(file: File) {
    error.value = "";
    const url = URL.createObjectURL(file);
    try {
      await loadText(await file.text(), file.name, url);
    } catch (err) {
      error.value = `${file.name}: ${err instanceof Error ? err.message : "could not load"}`;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** quiet: a failure isn't reported (the load at startup, of a file that may not be there) */
  async function loadUrl(url: string, quiet = false) {
    error.value = "";
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      await loadText(await response.text(), url.split(/[?#]/)[0].split("/").pop() || "index.wtml", url);
    } catch (err) {
      if (!quiet) error.value = `${url}: ${err instanceof Error ? err.message : "could not load"}`;
    }
  }

  /** A JPEG or PNG becomes a stack of one, put in the middle of the view at about 2/3 of its size. */
  function loadImage(file: File) {
    error.value = "";
    const image = new Image();
    // the engine re-reads this URL whenever the tiles are rebuilt, so it is never revoked
    image.src = URL.createObjectURL(file);
    image.onerror = () => (error.value = `${file.name}: could not read the image`);
    image.onload = async () => {
      const rc = WWTControl.singleton.renderContext;
      const fov = Math.min(rc.get_fovAngle(), (rc.get_fovAngle() * rc.width) / rc.height);
      const { naturalWidth: w, naturalHeight: h } = image;
      const iset = createStudyImageset(image.src, {
        raDeg: store.raRad * R2D,
        decDeg: store.decRad * R2D,
        rotationDeg: -store.rollRad * R2D,
        baseTileDegrees: fov / Math.max(w, h) / 1.5,
        name: file.name,
        creditsText: "Uploaded Image",
        creditsUrl: "localhost",
        // the reference pixel is the image center (y counts down from the top, so it's +height/2)
        offsetX: w / 2,
        offsetY: h / 2,
      });
      const layer = await useImagesetLoader(iset).ready;
      layer.set_enabled(true);
      addLayer(layer);
    };
  }

  /** A dropped image is a stack of one, already on the sky. */
  function addLayer(layer: ImageSetLayer) {
    const iset = layer.get_imageSet();
    const stack = add({
      fileName: `${iset.get_name().replace(/\.[^/.]+$/, "")}.wtml`,
      name: iset.get_name(),
      text: null,
      images: [{ name: iset.get_name(), url: iset.get_url(), thumbnail: "", zoom: 0, index: -1, original: alignmentOf(iset) }],
    });
    layers.set(stack.id, layer);
    applyOrder();
    updateActive();
  }

  function remove(stack: Stack) {
    stack.images.forEach((image) => linked.value.delete(image.url));
    removeLayer(stack);
    stacks.value = stacks.value.filter((s) => s !== stack);
    updateActive();
  }

  function move(stack: Stack, by: number) {
    const list = [...stacks.value];
    const from = list.indexOf(stack);
    const to = from + by;
    if (to < 0 || to >= list.length) return;
    list.splice(to, 0, ...list.splice(from, 1));
    stacks.value = list;
    applyOrder();
  }

  /** Unlocking one stack locks all the others. */
  function setLocked(stack: Stack, locked: boolean) {
    stacks.value.forEach((s) => (s.locked = locked ? s === stack || s.locked : s !== stack));
    updateActive();
  }

  function setLinked(image: WtmlImage, on: boolean) {
    if (on) linked.value.add(image.url);
    else linked.value.delete(image.url);
    resnap();
  }

  function setVisible(stack: Stack, visible: boolean) {
    stack.visible = visible;
    layers.get(stack.id)?.set_enabled(visible);
  }

  function setOpacity(stack: Stack, opacity: number) {
    stack.opacity = opacity;
    layers.get(stack.id)?.set_opacity(opacity);
  }

  /** Put the current image back where the file had it. */
  function revert(stack: Stack) {
    const image = stack.images[stack.current];
    const iset = image && imagesetFor(image);
    if (!iset) return;
    setAlignment(iset, image.original);
    tick.value++;
    // a new layer, so the positioner starts again from here
    select(stack, stack.current);
  }

  /** Download the stack's file with only its edited images' alignment attributes changed. */
  function exportStack(stack: Stack) {
    let text: string;
    if (stack.text === null) {
      const iset = imagesetFor(stack.images[0]);
      if (!iset) return;
      text = imagesetToWtml(iset);
    } else {
      text = patchWtml(stack.text, new Map(stack.images.map((image) => [image.index, changes(image)])));
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/xml" }));
    link.download = stack.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href));
  }

  return {
    stacks,
    error,
    setError: (message: string) => (error.value = message),
    activeLayer,
    touch: () => {
      follow();
      tick.value++;
    },
    linkedOthers,
    activeContext,
    activeName: () => activeImage()?.name ?? "",
    activeHidden,
    unlinkAll,
    isLinked,
    edited,
    editedCount,
    loadFile,
    loadUrl,
    loadImage,
    select,
    remove,
    move,
    goTo,
    goToActive,
    setLocked,
    setLinked,
    setVisible,
    setOpacity,
    revert,
    exportStack,
  };
}

import { ref } from "vue";
import { engineStore } from "@wwtelescope/engine-pinia";
import { D2R } from "@wwtelescope/astro";
import { TileCache, type ImageSetLayer, type Imageset } from "@wwtelescope/engine";
import { aligned, isMoved, noDelta, parseWtml, patchWtml, type Alignment, type Delta, type WtmlImage } from "../utils/wtmlEdit";
import { useLayerOrdering } from "./useLayerOrdering";

export interface StackImage extends WtmlImage {
  delta: Delta;
}

/** One loaded WTML. Its current image is the one on the sky; the others are just choices. */
export interface Stack {
  id: number;
  fileName: string;
  name: string;
  /** the file as it was loaded: exports patch this, so nothing but the alignment can change */
  text: string;
  images: StackImage[];
  current: number;
  /** a locked stack can't be adjusted; only one stack is unlocked at a time */
  locked: boolean;
  visible: boolean;
  opacity: number;
}

/** The engine caches tiles with their position baked in, so an edited imageset needs its tiles rebuilt. */
function purgeTiles(imageset: Imageset) {
  const prefix = `${imageset.get_imageSetID()}\\`;
  const cache = TileCache as unknown as {
    _tiles: Record<string, { cleanUp(removeFromParent: boolean): void }>;
    _queue: Record<string, unknown>;
  };
  for (const key of Object.keys(cache._tiles)) {
    if (!key.startsWith(prefix)) continue;
    try {
      cache._tiles[key].cleanUp(true);
    } catch {
      // already cleaned up along with its parent
    }
    Reflect.deleteProperty(cache._tiles, key);
    Reflect.deleteProperty(cache._queue, key);
  }
}

export function useAlignStacks() {
  const store = engineStore();
  const { setOrderForLayers } = useLayerOrdering();

  // newest first: the top stack is drawn on top
  const stacks = ref<Stack[]>([]);
  const error = ref("");
  const layers = new Map<number, ImageSetLayer>();
  let nextId = 1;

  const currentImage = (stack: Stack): StackImage | undefined => stack.images[stack.current];

  function applyOrder() {
    const ordered = [...stacks.value]
      .reverse()
      .map((s) => layers.get(s.id))
      .filter((l): l is ImageSetLayer => l !== undefined);
    if (ordered.length) setOrderForLayers(ordered);
  }

  /** Put the current image where its delta says. */
  function apply(stack: Stack) {
    const layer = layers.get(stack.id);
    const image = currentImage(stack);
    if (!layer || !image) return;
    const a = aligned(image.original, image.delta);
    const imageset = layer.get_imageSet();
    imageset.set_centerX(a.CenterX);
    imageset.set_centerY(a.CenterY);
    imageset.set_rotation(a.Rotation);
    imageset.set_baseTileDegrees(a.BaseDegreesPerTile);
    purgeTiles(imageset);
  }

  function goTo(image: StackImage, instant = false) {
    const a = aligned(image.original, image.delta);
    store.gotoRADecZoom({
      raRad: a.CenterX * D2R,
      decRad: a.CenterY * D2R,
      zoomDeg: image.zoom || a.BaseDegreesPerTile * 10,
      instant,
    });
  }

  function removeLayer(stack: Stack) {
    const layer = layers.get(stack.id);
    if (!layer) return;
    layers.delete(stack.id);
    store.deleteLayer(layer.id);
  }

  /** Show image i of the stack (replacing the one it showed), and fly there. */
  async function select(stack: Stack, i: number, fly = true) {
    const image = stack.images[i];
    if (!image) return;
    stack.current = i;
    removeLayer(stack);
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
      apply(stack);
      applyOrder();
      if (fly) goTo(image);
    } catch (err) {
      error.value = `${image.name}: ${err instanceof Error ? err.message : "could not be shown"}`;
    }
  }

  /** Load a WTML file into a new stack (on top, and the one unlocked). */
  async function load(file: File) {
    error.value = "";
    try {
      const text = await file.text();
      const parsed = parseWtml(text);
      // the engine reads blob: URLs as they are, and registers the imagesets so layers can be made
      const url = URL.createObjectURL(new Blob([text], { type: "application/xml" }));
      try {
        await store.loadImageCollection({ url, loadChildFolders: false });
      } finally {
        URL.revokeObjectURL(url);
      }
      const stack: Stack = {
        id: nextId++,
        fileName: file.name,
        name: parsed.name || file.name.replace(/\.(wtml|xml)$/i, ""),
        text,
        images: parsed.images.map((image) => ({ ...image, delta: noDelta() })),
        current: 0,
        locked: false,
        visible: true,
        opacity: 1,
      };
      stacks.value.forEach((s) => (s.locked = true));
      stacks.value.unshift(stack);
      await select(stacks.value[0], 0);
    } catch (err) {
      error.value = `${file.name}: ${err instanceof Error ? err.message : "could not load"}`;
    }
  }

  function remove(stack: Stack) {
    removeLayer(stack);
    stacks.value = stacks.value.filter((s) => s !== stack);
  }

  function move(stack: Stack, delta: number) {
    const list = [...stacks.value];
    const from = list.indexOf(stack);
    const to = from + delta;
    if (to < 0 || to >= list.length) return;
    list.splice(to, 0, ...list.splice(from, 1));
    stacks.value = list;
    applyOrder();
  }

  /** Unlocking one stack locks all the others. */
  function setLocked(stack: Stack, locked: boolean) {
    if (!locked) stacks.value.forEach((s) => (s.locked = s !== stack));
    else stack.locked = true;
  }

  function setVisible(stack: Stack, visible: boolean) {
    stack.visible = visible;
    layers.get(stack.id)?.set_enabled(visible);
  }

  function setOpacity(stack: Stack, opacity: number) {
    stack.opacity = opacity;
    layers.get(stack.id)?.set_opacity(opacity);
  }

  function setDelta(stack: Stack, key: keyof Delta, value: number) {
    const image = currentImage(stack);
    if (!image || stack.locked) return;
    image.delta[key] = Number.isFinite(value) ? value : 0;
    apply(stack);
  }

  function reset(stack: Stack) {
    const image = currentImage(stack);
    if (!image || stack.locked) return;
    image.delta = noDelta();
    apply(stack);
  }

  const movedCount = (stack: Stack) => stack.images.filter((i) => isMoved(i.delta)).length;

  /** Download the stack's file with only the moved images' alignment attributes changed. */
  function exportStack(stack: Stack) {
    const edits = new Map<number, Partial<Alignment>>();
    for (const image of stack.images) {
      if (!isMoved(image.delta)) continue;
      const a = aligned(image.original, image.delta);
      const changed: Partial<Alignment> = {};
      for (const key of Object.keys(a) as (keyof Alignment)[]) {
        if (a[key] !== image.original[key]) changed[key] = a[key];
      }
      edits.set(image.index, changed);
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([patchWtml(stack.text, edits)], { type: "application/xml" }));
    link.download = stack.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href));
  }

  return {
    stacks,
    error,
    currentImage,
    movedCount,
    load,
    select,
    remove,
    move,
    goTo,
    setLocked,
    setVisible,
    setOpacity,
    setDelta,
    reset,
    exportStack,
  };
}

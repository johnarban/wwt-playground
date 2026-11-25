<template>
  <div
    v-if="prop.wtmlUrl || prop.imageset"
    id="imageset-positioner-container"
  >
    <fieldset id="imageset-positioner">
      <legend>Imageset Position</legend>
      <div>
        X Offset (arcmin) {{ offsetXArcmin.toFixed(2) }}'
        <v-slider
          v-model="offsetXArcmin"
          aria-label="X offset (arcmin)"
          :min="-60"
          :max="60"
          :step="0.01"
          hide-details
        />
      </div>
      <div>
        Y Offset (arcmin) {{ offsetYArcmin.toFixed(2) }}'
        <v-slider
          v-model="offsetYArcmin"
          aria-label="Y offset (arcmin)"
          :min="-60"
          :max="60"
          :step="0.01"
          hide-details
        />
      </div>
      <div>
        Rotation (deg) {{ angle.toFixed(2) }}°
        <v-slider
          v-model="angle"
          aria-label="Rotation (deg)"
          :min="-180"
          :max="180"
          :step="0.01"
          hide-details
        />
      </div>
      <div>
        Scale {{ imagesetScale.toFixed(3) }}x
        <v-slider
          v-model="imagesetScale"
          aria-label="Scale"
          :min="0.1"
          :max="10"
          :step="0.001"
          hide-details
        />
      </div>
      <div>
        Opacity
        <v-slider
          v-model="opacity"
          aria-label="Opacity"
          :min="0.0"
          :max="1"
          :step="0.001"
          hide-details
        />
      </div>
      <!-- reset button -->
      <div class="ip-actions">
        <button
          class="ip--reset-button"
          @click="
            () => {
              offsetX = 0;
              offsetY = 0;
              angle = 0;
              imagesetScale = 1;
            }
          "
        >
          Reset
        </button>
        <button
          class="ip--reset-button"
          @click="commit"
        >
          Set &amp; Continue
        </button>
        <button
          class="ip--reset-button"
          :aria-pressed="flipped"
          @click="flipped = !flipped"
        >
          Flip
        </button>
        <button
          class="ip--reset-button wtml-export__button"
          @click="copyWtml"
        >
          {{ copyButtonLabel }}
        </button>
        <button
          class="ip--reset-button wtml-export__button"
          @click="downloadWtml"
        >
          Download WTML
        </button>
      </div>
      <!-- drag the image on the sky. with a locked point, a drag rotates + scales about it -->
      <div class="ip-actions">
        <label>
          <input
            v-model="dragMode"
            type="checkbox"
          />
          Drag image
        </label>
        <button
          class="ip--reset-button"
          :disabled="!pin && !lastDrop"
          @click="pin = pin ? null : lastDrop"
        >
          {{ pin ? "Unlock point" : "Lock point" }}
        </button>
      </div>
      <p
        v-if="dragMode"
        class="ip-hint"
      >
        Drag to move. Lock a point (the last drop, or shift-click one) and a drag rotates + scales about it.
      </p>
      <Teleport
        defer
        to="#main-content"
      >
        <div
          v-if="dragMode && lastDrop && !pin"
          class="ip-marker"
          :style="screenStyle(lastDrop)"
        />
        <div
          v-if="pin"
          class="ip-marker ip-marker--pin"
          :style="screenStyle(pin)"
        />
      </Teleport>
      <p
        v-if="sessionOnlyUrl"
        class="wtml-warning"
      >
        This image only exists in this browser tab (a blob: URL). Host the image and replace the ImageSet Url in the
        exported WTML before using it anywhere else.
      </p>
      <p
        v-if="flipped && !isSkyImage"
        class="wtml-warning"
      >
        A tiled imageset can't be flipped in WTML (the flip is baked into the tiles), so the exported WTML is not
        flipped.
      </p>
    </fieldset>
    <div class="updated-values-display">
      <!-- show the updated WTML values -->
      <!-- TODO - we want to show and allow a copy download of the WTML -->
      <p>Updated WTML Values:</p>
      <ul v-if="originalLayerSettings">
        <li>Center X: {{ originalLayerSettings.centerX + offsetX }}</li>
        <li>Center Y: {{ originalLayerSettings.centerY + offsetY }}</li>
        <li>Rotation: {{ originalLayerSettings.rotation + angle }}</li>
        <li>Scale: {{ originalLayerSettings.baseDegreesPerTile * imagesetScale }}</li>
      </ul>
      <div
        v-if="layer"
        class="wtml-export"
      >
        <textarea
          v-if="wtmlText"
          readonly
          aria-label="WTML"
          class="wtml-export__text"
          :value="wtmlText"
        />
      </div>
      <div
        v-if="layer"
        class="wtml-export"
      >
        <label for="wcs-original">Original WCS header (the one the image was tiled with)</label>
        <textarea
          id="wcs-original"
          v-model="originalWcs"
          class="wtml-export__text"
          placeholder="Paste the header as one string (e.g. astropy's header.tostring()), or one card per line"
        />
        <p
          v-if="wcs?.missing.length"
          class="wtml-warning"
        >
          The header needs {{ wcs.missing.join(", ") }}.
        </p>
        <template v-else-if="wcs">
          <p
            v-if="Math.abs(wcs.crpixShift[0]) > 0.01 || Math.abs(wcs.crpixShift[1]) > 0.01"
            class="wtml-warning"
          >
            The reference pixel moved {{ wcs.crpixShift.map((d) => d.toFixed(2)).join(", ") }} px from the original. It
            should not move for a WTML toasty made from this header (check NAXIS1/2 and the tile levels).
          </p>
          <textarea
            readonly
            aria-label="Corrected WCS header"
            class="wtml-export__text"
            :value="wcs.header"
          />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, shallowRef } from "vue";
import { type ImageSetLayer } from "@wwtelescope/engine";
import { engineStore } from "@wwtelescope/engine-pinia";
import { D2R, R2D } from "@wwtelescope/astro";
import { ProjectionType } from "@wwtelescope/engine-types";
import { useWtml } from "@/composables/useWtmlLoader";
import { useImageSetManipulation } from "@/imageset_manipulation";
import { imagesetToWtml, isSessionOnlyUrl } from "@/wtml";
import { correctedWcs } from "@/wcs";

// either a wtml url or an already loaded layer
const prop = defineProps<{
  wtmlUrl?: string | null;
  imageset?: ImageSetLayer | null;
}>();

const layer = shallowRef<ImageSetLayer | null>(null);
// the layer we loaded from wtmlUrl, so it can be removed when the url changes
let wtmlLayer: ImageSetLayer | null = null;

const store = engineStore();

function onFirstLayerLoad(newLayer: ImageSetLayer) {
  layer.value = newLayer;
  layer.value.set_opacity(opacity.value);
  const iset = newLayer.get_imageSet();
  store.gotoRADecZoom({
    raRad: (iset.get_centerX() * Math.PI) / 180,
    decRad: (iset.get_centerY() * Math.PI) / 180,
    zoomDeg: store.zoomDeg,
    instant: true,
  });
}

function loadWtml(url: string) {
  if (wtmlLayer) {
    store.deleteLayer(wtmlLayer.id);
    wtmlLayer = null;
  }
  useWtml(url, {
    onNewLayer: (newLayer) => {
      wtmlLayer = newLayer;
      onFirstLayerLoad(newLayer);
    },
    goTo: false,
  });
}

const opacity = ref(0.8);
watch(opacity, (newOpacity) => {
  if (layer.value) {
    layer.value.set_opacity(newOpacity);
  }
});

if (prop.wtmlUrl) {
  loadWtml(prop.wtmlUrl);
} else if (prop.imageset) {
  onFirstLayerLoad(prop.imageset);
}

const {
  angle,
  offsetX,
  offsetY,
  scale: imagesetScale,
  originalLayerSettings,
  commit,
  flipped,
} = useImageSetManipulation(layer, true);

// the corrected WCS needs the original header, for the image size and reference pixel
const originalWcs = ref("");
const wcs = computed(() => {
  // the imageset isn't reactive, so read what changes it
  void [offsetX.value, offsetY.value, angle.value, imagesetScale.value];
  if (!layer.value || !originalWcs.value.trim()) return null;
  return correctedWcs(layer.value.get_imageSet(), flipped.value, originalWcs.value);
});

const isSkyImage = computed(() => layer.value?.get_imageSet().get_projection() === ProjectionType.skyImage);

// drag the image on the sky. no locked point: a drag moves it.
// a locked point stays put: a drag rotates + scales the image about it
interface SkyPoint { ra: number; dec: number }
const dragMode = ref(false);
const pin = ref<SkyPoint | null>(null);
const lastDrop = ref<SkyPoint | null>(null);
let dragStart: SkyPoint | null = null;

watch(layer, () => {
  pin.value = null;
  lastDrop.value = null;
});

const wrap = (deg: number) => ((deg + 540) % 360) - 180;

function skyAt(e: PointerEvent): SkyPoint {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return store.findRADecForScreenPoint({ x: e.clientX - rect.left, y: e.clientY - rect.top });
}

function onPointerDown(e: PointerEvent) {
  if (!layer.value || e.button !== 0) return;
  // keep WWT from panning (preventDefault also stops the mousedown it pans on)
  e.stopPropagation();
  e.preventDefault();
  // shift-click locks a point directly (e.g. the image center, to rotate about it)
  if (e.shiftKey) {
    pin.value = skyAt(e);
    return;
  }
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  // start from the current position, so the sliders hold just this drag (and Reset undoes it)
  commit();
  dragStart = skyAt(e);
}

function onPointerMove(e: PointerEvent) {
  if (!dragStart || !originalLayerSettings.value) return;
  e.stopPropagation();
  const s0 = dragStart;
  const s1 = skyAt(e);
  const o = originalLayerSettings.value;

  if (!pin.value) {
    offsetX.value = wrap(s1.ra - s0.ra);
    offsetY.value = s1.dec - s0.dec;
    return;
  }

  // flat sky about the pin: x to the west (screen right when north is up), y to the north
  const p = pin.value;
  const cosDec = Math.cos(p.dec * D2R);
  const local = (s: SkyPoint) => [-wrap(s.ra - p.ra) * cosDec, s.dec - p.dec];
  const [x0, y0] = local(s0);
  const [x1, y1] = local(s1);
  const [cx, cy] = local({ ra: o.centerX, dec: o.centerY });
  const r0 = Math.hypot(x0, y0);
  if (r0 < 1e-6) return; // grabbed the pin itself

  const k = Math.hypot(x1, y1) / r0;
  const theta = Math.atan2(y1, x1) - Math.atan2(y0, x0);
  // rotate + scale the image center about the pin
  const nx = k * (cx * Math.cos(theta) - cy * Math.sin(theta));
  const ny = k * (cx * Math.sin(theta) + cy * Math.cos(theta));
  offsetX.value = wrap(p.ra - nx / cosDec - o.centerX);
  offsetY.value = p.dec + ny - o.centerY;
  // a positive imageset rotation turns the image counterclockwise on the sky
  angle.value = wrap(theta * R2D);
  imagesetScale.value = k;
}

function onPointerUp(e: PointerEvent) {
  if (!dragStart) return;
  e.stopPropagation();
  lastDrop.value = skyAt(e);
  dragStart = null;
}

watch(dragMode, (on) => {
  const el = document.querySelector<HTMLElement>(".wwtelescope-component");
  if (!el) return;
  if (on) {
    el.addEventListener("pointerdown", onPointerDown, true);
    el.addEventListener("pointermove", onPointerMove, true);
    el.addEventListener("pointerup", onPointerUp, true);
  } else {
    el.removeEventListener("pointerdown", onPointerDown, true);
    el.removeEventListener("pointermove", onPointerMove, true);
    el.removeEventListener("pointerup", onPointerUp, true);
  }
});

function screenStyle(p: SkyPoint) {
  // read the camera so the markers follow pans and zooms
  void [store.raRad, store.decRad, store.zoomDeg, store.rollRad];
  const { x, y } = store.findScreenPointForRADec(p);
  return { left: `${x}px`, top: `${y}px` };
}

const offsetXArcmin = computed({
  get: () => -offsetX.value * 60,
  set: (value) => {
    offsetX.value = -value / 60;
  },
});
const offsetYArcmin = computed({
  get: () => offsetY.value * 60,
  set: (value) => {
    offsetY.value = value / 60;
  },
});

const sessionOnlyUrl = computed(() => (layer.value ? isSessionOnlyUrl(layer.value.get_imageSet().get_url()) : false));

const copyButtonLabel = ref("Copy WTML");
const wtmlText = ref("");

function generateWtml() {
  const imageset = layer.value?.get_imageSet();
  wtmlText.value = imageset ? imagesetToWtml(imageset) : "";
  return wtmlText.value;
}

async function copyWtml() {
  const text = generateWtml();
  if (!text) {
    return;
  }

  await navigator.clipboard.writeText(text);
  copyButtonLabel.value = "Copied";

  window.setTimeout(() => {
    copyButtonLabel.value = "Copy WTML";
  }, 1500);
}

function downloadWtml() {
  const text = generateWtml();
  if (!text) {
    return;
  }

  const imagesetName = layer.value?.get_imageSet().get_name() ?? "imageset";
  // safeName - get rid of file extensions and other special characters
  const safeName =
    imagesetName
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-+|-+$/g, "") || "imageset";
  const blob = new Blob([text], { type: "application/xml" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${safeName}.wtml`;
  link.click();

  URL.revokeObjectURL(url);
}

watch(
  () => prop.imageset,
  (newImageset) => {
    if (newImageset) {
      wtmlText.value = "";
      onFirstLayerLoad(newImageset);
    }
  },
);

watch(
  () => prop.wtmlUrl,
  (newWtmlUrl) => {
    if (newWtmlUrl) {
      wtmlText.value = "";
      loadWtml(newWtmlUrl);
    }
  },
);
</script>

<style>
#imageset-positioner-container {
  width: min(500px, 45vw);
  max-height: 75svh;
  overflow-y: auto;
  pointer-events: auto;
}

#imageset-positioner {
  padding: 0.5rem;
  background-color: rgba(0, 0, 0, 0.5);
}

#imageset-positioner > legend {
  padding: 0 0.5rem;
}

.wtml-warning {
  color: #ffd180;
  font-size: 0.85rem;
}

.updated-values-display {
  margin-top: 1rem;
  font-size: 0.9rem;
}

.wtml-export {
  margin-top: 1rem;
}

.ip-marker {
  position: absolute;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border: 2px solid #ffd180;
  border-radius: 50%;
  pointer-events: none;
}

.ip-hint {
  font-size: 0.85rem;
}

.ip-marker--pin {
  background-color: #ff5252;
  border-color: white;
}

.ip-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.wtml-export__button {
  margin-top: 0;
}

.wtml-export__text {
  width: 100%;
  min-height: 14rem;
  padding: 0.75rem;
  color: white;
  background-color: rgba(0, 0, 0, 0.8);
  border: 1px solid white;
  border-radius: 4px;
  font-family: monospace;
  font-size: 0.8rem;
  line-height: 1.4;
  resize: vertical;
}

button.ip--reset-button {
  margin-top: 1rem;
  padding: 0.5rem 1rem;
  background-color: black;
  color: white;
  border: 1px solid white;
  border-radius: 4px;
  cursor: pointer;
}
button.ip--reset-button:hover {
  background-color: rgb(55, 55, 55);
}
</style>

<template>
  <section
    v-if="layer"
    id="imageset-positioner"
    class="tool-panel"
    aria-label="Adjust image"
  >
    <header class="tool-row ip-header">
      <span class="tool-muted">Adjusting</span>
      <span
        class="ip-name"
        :title="layer.get_imageSet().get_name()"
      >
        {{ layer.get_imageSet().get_name() }}
      </span>
      <span
        v-if="linked.length"
        class="ip-linked"
      >
        <v-icon
          icon="mdi-link-variant"
          size="14"
        />
        +{{ linked.length }}
      </span>
      <button
        class="tool-icon"
        aria-label="Go to image"
        title="Go to image"
        @click="emit('go-to')"
      >
        <v-icon
          icon="mdi-crosshairs-gps"
          size="16"
        />
      </button>
    </header>

    <div
      v-if="linked.length"
      class="tool-row ip-moves-with"
    >
      <span>
        <span class="tool-muted">Moves with: </span>
        <template
          v-for="(l, i) in linked"
          :key="i"
        >
          {{ i ? ", " : "" }}{{ l.name }}<span
            v-if="!l.shown"
            class="tool-warning"
          >
            (not shown)</span
          >
        </template>
      </span>
      <button
        class="tool-btn"
        @click="emit('unlink-all')"
      >
        Unlink all
      </button>
    </div>

    <button
      class="tool-btn ip-drag-toggle"
      :aria-pressed="dragMode"
      :title="dragMode ? 'Stop dragging (Esc)' : 'Drag the image on the sky'"
      @click="dragMode = !dragMode"
    >
      <v-icon
        icon="mdi-cursor-move"
        size="16"
      />
      {{ dragMode ? "Dragging on sky (Esc to stop)" : "Drag on sky" }}
    </button>

    <div class="tool-row">
      <button
        v-if="pin"
        class="tool-btn"
        @click="pin = null"
      >
        Remove pin
      </button>
      <button
        v-else
        class="tool-btn"
        :aria-pressed="dropping"
        title="Then click the sky where the pin goes"
        @click="dropping = !dropping"
      >
        Drop pin
      </button>
    </div>
    <p
      v-if="dropping"
      class="tool-muted ip-hint"
    >
      Click the sky to place the pin.
    </p>
    <p
      v-else-if="dragMode"
      class="tool-muted ip-hint"
    >
      {{ pin ? "A drag rotates + scales about the pin." : "A drag moves the image. Drop a pin (or shift-click) to rotate + scale about it." }}
    </p>

    <div class="tool-row ip-line">
      <span
        class="ip-readout"
        title="This drag (or the slider changes since the last one)"
      >
        Δ {{ offsetXArcmin.toFixed(2) }}′, {{ offsetYArcmin.toFixed(2) }}′ · {{ angle.toFixed(2) }}° · ×{{
          imagesetScale.toFixed(4)
        }}
      </span>
      <button
        class="tool-btn"
        title="Undo the last drag (and any slider changes since)"
        @click="undo"
      >
        <v-icon
          icon="mdi-undo"
          size="14"
        />
        Undo
      </button>
      <button
        class="tool-btn"
        :aria-pressed="flipped"
        :disabled="!isSkyImage"
        :title="isSkyImage ? 'Mirror the image' : 'A tiled imageset can\'t be mirrored (WTML has no way to say so)'"
        @click="flipped = !flipped"
      >
        <v-icon
          icon="mdi-flip-horizontal"
          size="14"
        />
        Flip
      </button>
    </div>

    <details class="ip-fine">
      <summary class="tool-muted">Fine adjust</summary>
      <label
        v-for="f in fields"
        :key="f.label"
        class="ip-field"
      >
        <span class="tool-muted">{{ f.label }}</span>
        <input
          :value="f.model.value"
          type="range"
          :min="f.min"
          :max="f.max"
          :step="f.step"
          :aria-label="f.label"
          @input="setField(f.model, $event)"
          @keydown.stop
        />
        <input
          :value="f.model.value"
          type="number"
          :step="f.step"
          :aria-label="`${f.label} value`"
          @input="setField(f.model, $event)"
          @keydown.stop
          @wheel="($event.target as HTMLInputElement).blur()"
        />
      </label>
      <button
        class="tool-btn"
        title="Make the current position the new zero, so the sliders get their full range back"
        @click="commit"
      >
        Set &amp; continue
      </button>
    </details>

    <Teleport
      defer
      to="#main-content"
    >
      <div
        v-if="pin"
        class="ip-marker ip-marker--pin"
        :style="screenStyle(pin)"
      />
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, toRef, onMounted, onBeforeUnmount } from "vue";
import { type ImageSetLayer, type Imageset } from "@wwtelescope/engine";
import { engineStore } from "@wwtelescope/engine-pinia";
import { D2R, R2D } from "@wwtelescope/astro";
import { ProjectionType } from "@wwtelescope/engine-types";
import { useImageSetManipulation } from "@/imageset_manipulation";

const props = withDefaults(
  defineProps<{ layer: ImageSetLayer | null; linked?: { name: string; shown: boolean }[] }>(),
  { linked: () => [] },
);
const emit = defineEmits<{ change: []; "go-to": []; "unlink-all": [] }>();
const layer = toRef(props, "layer");
const store = engineStore();

const {
  angle,
  offsetX,
  offsetY,
  scale: imagesetScale,
  originalLayerSettings,
  commit,
  flipped,
} = useImageSetManipulation(layer, true);
watch([angle, offsetX, offsetY, imagesetScale, flipped], () => emit("change"));

const isSkyImage = computed(() => layer.value?.get_imageSet().get_projection() === ProjectionType.skyImage);

// drag the image on the sky. no pinned point: a drag moves it.
// a pinned point stays put: a drag rotates + scales the image about it
interface SkyPoint { ra: number; dec: number }
const dragMode = ref(false);
const pin = ref<SkyPoint | null>(null);
// Drop pin was clicked: the next click on the sky places the pin
const dropping = ref(false);
let dragStart: SkyPoint | null = null;

watch(layer, () => {
  pin.value = null;
  dropping.value = false;
  dragStart = null;
});
// a different image: dragging stops, so the next drag can't move it by surprise. a new layer for
// the same image (a revert) keeps it, and so does the moment between the two layers
let lastImageset: Imageset | undefined;
watch(
  () => layer.value?.get_imageSet(),
  (iset) => {
    if (!iset || iset === lastImageset) return;
    if (lastImageset) dragMode.value = false;
    lastImageset = iset;
  },
  { immediate: true },
);

const wrap = (deg: number) => ((deg + 540) % 360) - 180;

function undo() {
  offsetX.value = 0;
  offsetY.value = 0;
  angle.value = 0;
  imagesetScale.value = 1;
}

function skyAt(e: PointerEvent): SkyPoint {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return store.findRADecForScreenPoint({ x: e.clientX - rect.left, y: e.clientY - rect.top });
}

function onPointerDown(e: PointerEvent) {
  if (!layer.value || e.button !== 0 || !(dropping.value || dragMode.value)) return;
  // keep WWT from panning (preventDefault also stops the mousedown it pans on)
  e.stopPropagation();
  e.preventDefault();
  // place the pin: after Drop pin, or a shift-click while dragging
  if (dropping.value || e.shiftKey) {
    pin.value = skyAt(e);
    dropping.value = false;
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
  dragStart = null;
}

// the drag ended without a pointerup we saw (another window, a menu): stop following the pointer
const endDrag = () => (dragStart = null);

// Esc cancels a drag in progress, or else stops dragging
function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (dropping.value) {
    dropping.value = false;
  } else if (dragStart) {
    undo();
    dragStart = null;
  } else {
    dragMode.value = false;
  }
}

// the handlers check dragMode/dropping themselves, so they stay attached while this is mounted
let canvas: HTMLElement | null = null;
onMounted(() => {
  canvas = document.querySelector<HTMLElement>(".wwtelescope-component");
  canvas?.addEventListener("pointerdown", onPointerDown, true);
  canvas?.addEventListener("pointermove", onPointerMove, true);
  canvas?.addEventListener("pointerup", onPointerUp, true);
  canvas?.addEventListener("lostpointercapture", endDrag, true);
  window.addEventListener("keydown", onKeyDown);
});
onBeforeUnmount(() => {
  canvas?.removeEventListener("pointerdown", onPointerDown, true);
  canvas?.removeEventListener("pointermove", onPointerMove, true);
  canvas?.removeEventListener("pointerup", onPointerUp, true);
  canvas?.removeEventListener("lostpointercapture", endDrag, true);
  window.removeEventListener("keydown", onKeyDown);
});

// the cursor over the sky says what a click will do
watch([dragMode, dropping, pin], ([drag, drop, p]) => {
  canvas?.classList.toggle("ip-dragging", drag && !drop);
  canvas?.classList.toggle("ip-pinned", drag && !!p);
  canvas?.classList.toggle("ip-dropping", drop);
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

// an empty or partial number leaves the value as it was
function setField(model: { value: number }, e: Event) {
  const v = parseFloat((e.target as HTMLInputElement).value);
  if (Number.isFinite(v)) model.value = v;
}

const fields = [
  { label: "X offset (′)", model: offsetXArcmin, min: -60, max: 60, step: 0.01 },
  { label: "Y offset (′)", model: offsetYArcmin, min: -60, max: 60, step: 0.01 },
  { label: "Rotation (°)", model: angle, min: -180, max: 180, step: 0.01 },
  { label: "Scale (×)", model: imagesetScale, min: 0.1, max: 10, step: 0.001 },
];

</script>
<style>
#imageset-positioner {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  border-color: var(--tool-accent);
}

.ip-header {
  min-width: 0;
}

.ip-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.ip-linked {
  display: inline-flex;
  align-items: center;
  gap: 0.125rem;
  color: var(--tool-accent);
}

.ip-moves-with {
  justify-content: space-between;
}

.ip-drag-toggle {
  justify-content: flex-start;
  padding: 0.375rem 0.625rem;
  font-size: 0.875rem;
}

.ip-line {
  flex-wrap: wrap;
}

.ip-hint {
  margin: 0;
}

.ip-readout {
  flex: 1;
  font-family: "Noto Sans Mono", monospace;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.ip-fine > summary {
  cursor: pointer;
}

.ip-field {
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr) 5.5rem;
  align-items: center;
  gap: 0.375rem;
  margin: 0.25rem 0;
}

.ip-field input[type="number"] {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.ip-marker {
  position: absolute;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border: 2px solid var(--tool-warn);
  border-radius: 50%;
  pointer-events: none;
}

.ip-marker--pin {
  background-color: #ff5252;
  border-color: white;
}

/* the sky while dragging */
.wwtelescope-component.ip-dragging {
  cursor: grab;
}

.wwtelescope-component.ip-dragging:active {
  cursor: grabbing;
}

.wwtelescope-component.ip-dragging.ip-pinned {
  cursor: move;
}

.wwtelescope-component.ip-dropping {
  cursor: crosshair;
}
</style>

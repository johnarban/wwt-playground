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
        v-if="linked"
        class="ip-linked"
        title="The linked stacks' images move with this one"
      >
        <v-icon
          icon="mdi-link-variant"
          size="14"
        />
        +{{ linked }}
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

    <div class="tool-row ip-line">
      <span class="ip-label tool-muted">Pin</span>
      <div
        class="tool-segmented"
        role="group"
        aria-label="Pin"
      >
        <button
          :aria-pressed="!pin"
          title="No pin: a drag moves the image"
          @click="pin = null"
        >
          None
        </button>
        <button
          :aria-pressed="!!pin && pinSource === 'center'"
          title="Pin the image center: a drag rotates/scales about it"
          @click="pinAt(centerPoint(), 'center')"
        >
          Center
        </button>
        <button
          :aria-pressed="!!pin && pinSource === 'drop'"
          :disabled="!lastDrop"
          title="Pin where the last drag ended"
          @click="lastDrop && pinAt(lastDrop, 'drop')"
        >
          Last drop
        </button>
      </div>
      <span class="tool-muted">or shift-click</span>
    </div>
    <div
      v-if="pin"
      class="tool-row ip-line"
    >
      <span class="ip-label tool-muted">About pin</span>
      <div
        class="tool-segmented"
        role="group"
        aria-label="A drag about the pin"
      >
        <button
          v-for="c in constraints"
          :key="c.value"
          :aria-pressed="constraint === c.value"
          @click="constraint = c.value"
        >
          {{ c.label }}
        </button>
      </div>
    </div>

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
        title="Mirror the image"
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
        />
        <input
          :value="f.model.value"
          type="number"
          :step="f.step"
          :aria-label="`${f.label} value`"
          @input="setField(f.model, $event)"
          @keydown.stop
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

    <p
      v-if="flipped && !isSkyImage"
      class="tool-warning"
    >
      A tiled imageset can't be flipped in WTML (the flip is baked into the tiles), so the exported WTML is not
      flipped.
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
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, toRef, onBeforeUnmount } from "vue";
import { type ImageSetLayer } from "@wwtelescope/engine";
import { engineStore } from "@wwtelescope/engine-pinia";
import { D2R, R2D } from "@wwtelescope/astro";
import { ProjectionType } from "@wwtelescope/engine-types";
import { useImageSetManipulation } from "@/imageset_manipulation";

const props = defineProps<{ layer: ImageSetLayer | null; linked?: number }>();
const emit = defineEmits<{ change: []; "go-to": [] }>();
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
const pinSource = ref<"center" | "drop" | "click">("click");
type Constraint = "both" | "rotate" | "scale";
const constraint = ref<Constraint>("both");
const constraints: { value: Constraint; label: string }[] = [
  { value: "both", label: "Rotate + scale" },
  { value: "rotate", label: "Rotate" },
  { value: "scale", label: "Scale" },
];
const lastDrop = ref<SkyPoint | null>(null);
let dragStart: SkyPoint | null = null;

watch(layer, () => {
  pin.value = null;
  lastDrop.value = null;
  if (!layer.value) dragMode.value = false;
});

const wrap = (deg: number) => ((deg + 540) % 360) - 180;

function pinAt(p: SkyPoint, source: "center" | "drop" | "click") {
  pin.value = p;
  pinSource.value = source;
}

function centerPoint(): SkyPoint {
  const iset = layer.value!.get_imageSet();
  return { ra: iset.get_centerX(), dec: iset.get_centerY() };
}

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
  if (!layer.value || e.button !== 0) return;
  // keep WWT from panning (preventDefault also stops the mousedown it pans on)
  e.stopPropagation();
  e.preventDefault();
  // shift-click locks a point directly (e.g. the image center, to rotate about it)
  if (e.shiftKey) {
    pinAt(skyAt(e), "click");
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

  const k = constraint.value === "rotate" ? 1 : Math.hypot(x1, y1) / r0;
  const theta = constraint.value === "scale" ? 0 : Math.atan2(y1, x1) - Math.atan2(y0, x0);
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

// Esc cancels a drag in progress, or else stops dragging
function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (dragStart) {
    undo();
    dragStart = null;
  } else {
    dragMode.value = false;
  }
}

function listen(on: boolean) {
  const el = document.querySelector<HTMLElement>(".wwtelescope-component");
  if (!el) return;
  el.classList.toggle("ip-dragging", on);
  if (on) {
    el.addEventListener("pointerdown", onPointerDown, true);
    el.addEventListener("pointermove", onPointerMove, true);
    el.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("keydown", onKeyDown);
  } else {
    el.removeEventListener("pointerdown", onPointerDown, true);
    el.removeEventListener("pointermove", onPointerMove, true);
    el.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("keydown", onKeyDown);
  }
}

watch(dragMode, listen);
watch([dragMode, pin], () => {
  document.querySelector(".wwtelescope-component")?.classList.toggle("ip-pinned", dragMode.value && !!pin.value);
});
onBeforeUnmount(() => dragMode.value && listen(false));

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

.ip-drag-toggle {
  justify-content: flex-start;
  padding: 0.375rem 0.625rem;
  font-size: 0.875rem;
}

.ip-line {
  flex-wrap: wrap;
}

.ip-label {
  width: 4.5rem;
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
  cursor: crosshair;
}
</style>

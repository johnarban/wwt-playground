<template>
  <section
    v-if="layer"
    id="imageset-positioner"
    class="tool-panel"
    aria-label="Adjust image"
  >
    <header class="tool-head">
      <span>Adjusting</span>
      <span class="tool-head-aside">{{ context }}</span>
    </header>
    <div class="tool-body">
      <div class="ip-name">{{ name || layer.get_imageSet().get_name() }}</div>
      <p
        v-if="!positionable"
        class="tool-warning"
      >
        An all-sky image (TOAST or Healpix) has no position to change.
      </p>
      <p
        v-if="hidden"
        class="tool-warning"
      >
        This image is hidden (SHOW is off), so a drag moves what you can't see.
      </p>

      <div class="tool-grid">
        <span class="tool-label">Click / drag</span>
        <span>
          <button
            :class="['tool-btn', 'tool-amber', { on: dragMode }]"
            :aria-pressed="dragMode"
            :disabled="!positionable"
            :title="dragMode ? 'Stop dragging (Esc)' : 'Drag the image on the sky'"
            @click="dragMode = !dragMode"
          >
            {{ dragMode ? "● Dragging on sky" : "Drag on sky" }}
          </button>
        </span>

        <span class="tool-label">Pin</span>
        <span>
          <button
            v-if="pin"
            class="tool-btn tool-red on"
            @click="pin = null"
          >
            ● Remove pin
          </button>
          <button
            v-else
            :class="['tool-btn', 'tool-red', { on: dropping }]"
            :aria-pressed="dropping"
            :disabled="!positionable"
            title="Then click the sky where the pin goes"
            @click="dropping = !dropping"
          >
            Drop pin
          </button>
        </span>

        <template v-if="dropping || dragMode">
          <span />
          <span class="tool-muted">{{ hint }}</span>
        </template>

        <span class="tool-label">This drag</span>
        <span
          class="tool-mono ip-readout"
          title="This drag (or the slider changes since the last one)"
        >
          <span class="tool-muted">x</span> {{ offsetXArcmin.toFixed(4) }}′&ensp;<span class="tool-muted">y</span>
          {{ offsetYArcmin.toFixed(4) }}′&ensp;<span class="tool-muted">rot</span> {{ angle.toFixed(4) }}°&ensp;<span
            class="tool-muted"
            >scale</span
          >
          ×{{ imagesetScale.toFixed(6) }}
        </span>

        <template v-if="linked.length">
          <span class="tool-label">Moves with</span>
          <span>
            <template
              v-for="(l, i) in linked"
              :key="i"
            >
              {{ i ? ", " : "" }}<span class="ip-linked">{{ l.name }}</span
              ><span
                v-if="!l.shown"
                class="tool-warning"
              >
                · not shown</span
              >
            </template>
          </span>
        </template>
      </div>

      <div class="tool-row">
        <button
          class="tool-btn"
          :disabled="!moved"
          title="Undo the last drag (and any slider changes since)"
          @click="undo"
        >
          Undo drag
        </button>
        <button
          :class="['tool-btn', 'tool-white', { on: flipped }]"
          :aria-pressed="flipped"
          :disabled="!isSkyImage"
          :title="isSkyImage ? 'Mirror the image' : 'A tiled imageset can\'t be mirrored (WTML has no way to say so)'"
          @click="flipped = !flipped"
        >
          Flip
        </button>
        <button
          v-if="linked.length"
          class="tool-btn"
          @click="emit('unlink-all')"
        >
          Unlink all
        </button>
        <button
          class="tool-btn"
          title="Center the view on the image"
          @click="emit('go-to')"
        >
          Go to
        </button>
      </div>

      <details
        v-if="positionable"
        class="ip-fine"
      >
        <summary>Fine adjust</summary>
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
    </div>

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
import { isPositionable } from "@/composables/useAlignStacks";

const props = withDefaults(
  defineProps<{
    layer: ImageSetLayer | null;
    name?: string;
    context?: string;
    hidden?: boolean;
    linked?: { name: string; shown: boolean }[];
  }>(),
  { name: "", context: "", hidden: false, linked: () => [] },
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

const positionable = computed(() => !!layer.value && isPositionable(layer.value.get_imageSet()));
// something to undo
const moved = computed(
  () => offsetX.value !== 0 || offsetY.value !== 0 || angle.value !== 0 || imagesetScale.value !== 1,
);

const isSkyImage = computed(() => layer.value?.get_imageSet().get_projection() === ProjectionType.skyImage);

// drag the image on the sky. no pinned point: a drag moves it.
// a pinned point stays put: a drag rotates + scales the image about it
interface SkyPoint { ra: number; dec: number }
const dragMode = ref(false);
const pin = ref<SkyPoint | null>(null);
// Drop pin was clicked: the next click on the sky places the pin
const dropping = ref(false);

const hint = computed(() => {
  if (dropping.value) return "Click the sky to place the pin.";
  return pin.value ? "A drag rotates + scales about the pin." : "A drag moves the image. Shift-click also drops a pin.";
});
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
.ip-name {
  font-size: 0.9375rem;
  font-weight: 700;
}

.ip-linked {
  color: var(--tool-blue);
}

.ip-readout {
  font-size: 0.6875rem;
}

.ip-fine {
  padding-top: 0.375rem;
  border-top: 1px solid var(--tool-rule);
}

.ip-field {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr) 5.5rem;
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
  border: 2px solid var(--tool-amber);
  border-radius: 50%;
  pointer-events: none;
}

.ip-marker--pin {
  background-color: var(--tool-red);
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

<template>
  <!-- One loaded WTML. Its current image is on the sky; expand to pick another. Only an unlocked stack can be adjusted. -->
  <section
    :class="['as ui-panel', { 'is-unlocked': !stack.locked }]"
    :aria-label="stack.name"
  >
    <header class="as-header ui-panel-header">
      <button
        class="as-title"
        :aria-expanded="open"
        :disabled="stack.images.length < 2"
        @click="open = !open"
      >
        <v-icon
          :icon="open ? 'mdi-chevron-down' : 'mdi-chevron-right'"
          size="16"
          :style="{ visibility: stack.images.length < 2 ? 'hidden' : 'visible' }"
        />
        <span class="as-name">{{ stack.name }}</span>
        <span class="ui-muted">{{ stack.images.length }}</span>
      </button>
      <div class="as-actions">
        <button
          class="as-btn"
          aria-label="Move stack up (drawn above)"
          title="Draw above"
          @click="emit('move', -1)"
        >
          <v-icon
            icon="mdi-chevron-up"
            size="16"
          />
        </button>
        <button
          class="as-btn"
          aria-label="Move stack down (drawn below)"
          title="Draw below"
          @click="emit('move', 1)"
        >
          <v-icon
            icon="mdi-chevron-down"
            size="16"
          />
        </button>
        <button
          class="as-btn"
          :aria-label="stack.visible ? 'Hide' : 'Show'"
          :title="stack.visible ? 'Hide' : 'Show'"
          @click="emit('visible', !stack.visible)"
        >
          <v-icon
            :icon="stack.visible ? 'mdi-eye-outline' : 'mdi-eye-off-outline'"
            size="16"
          />
        </button>
        <button
          :class="['as-btn as-lock', { unlocked: !stack.locked }]"
          :aria-pressed="stack.locked"
          :title="stack.locked ? 'Locked. Unlock to adjust (locks the others)' : 'Unlocked: adjusting this one'"
          @click="emit('lock', !stack.locked)"
        >
          <v-icon
            :icon="stack.locked ? 'mdi-lock-outline' : 'mdi-lock-open-variant-outline'"
            size="16"
          />
        </button>
        <button
          :class="['as-btn', { confirming }]"
          :aria-label="confirming ? 'Click again to close this file' : 'Close'"
          :title="confirming ? 'Click again to close, dropping its changes' : 'Close'"
          @click="close"
        >
          <v-icon
            icon="mdi-close"
            size="16"
          />
        </button>
      </div>
    </header>

    <!-- the image on the sky -->
    <div
      v-if="image"
      class="as-current"
    >
      <img
        class="as-thumb"
        :src="image.thumbnail"
        alt=""
      >
      <div class="as-text">
        <div
          class="as-image-name"
          :title="image.name"
        >
          {{ image.name }}
        </div>
        <div class="ui-muted">
          {{ isMoved(image.delta) ? "adjusted" : "original position" }}
        </div>
      </div>
      <button
        class="as-btn"
        aria-label="Go to"
        title="Go to"
        @click="emit('go-to', image)"
      >
        <v-icon
          icon="mdi-crosshairs-gps"
          size="16"
        />
      </button>
    </div>

    <!-- pick another image -->
    <div
      v-if="open && stack.images.length > 1"
      class="as-picker"
    >
      <input
        v-if="stack.images.length > 8"
        v-model="filter"
        class="ui-input as-filter"
        type="search"
        placeholder="Filter images"
        aria-label="Filter images"
        @keydown.stop
      >
      <ul class="as-list">
        <li
          v-for="entry in choices"
          :key="entry.i"
        >
          <button
            :class="['as-choice', { current: entry.i === stack.current }]"
            :aria-current="entry.i === stack.current"
            @click="emit('select', entry.i)"
          >
            <img
              class="as-thumb as-thumb--sm"
              :src="entry.image.thumbnail"
              alt=""
              loading="lazy"
            >
            <span class="as-image-name">{{ entry.image.name }}</span>
            <span
              v-if="isMoved(entry.image.delta)"
              class="as-dot"
              title="Adjusted"
            />
          </button>
        </li>
      </ul>
      <p
        v-if="hidden"
        class="ui-muted as-more"
      >
        {{ hidden }} more: filter to find them
      </p>
    </div>

    <!-- adjust the current image -->
    <fieldset
      v-if="image"
      class="as-controls"
      :disabled="stack.locked"
    >
      <div class="as-controls-head">
        <span class="ui-label">{{ stack.locked ? "Locked" : "Adjust" }}</span>
        <div
          class="ui-segmented"
          role="group"
          aria-label="Step size"
        >
          <button
            v-for="s in steps"
            :key="s.scale"
            :aria-pressed="stepScale === s.scale"
            @click="stepScale = s.scale"
          >
            {{ s.label }}
          </button>
        </div>
      </div>
      <div
        v-for="f in fields"
        :key="f.key"
        class="as-field"
      >
        <label
          class="as-field-label"
          :for="`as-${stack.id}-${f.key}`"
          :title="f.title"
        >{{ f.label }}</label>
        <button
          class="as-btn as-step"
          :aria-label="`Decrease ${f.label}`"
          @click="nudge(f, -1)"
        >
          <v-icon
            icon="mdi-minus"
            size="14"
          />
        </button>
        <input
          :id="`as-${stack.id}-${f.key}`"
          class="ui-input as-num"
          type="number"
          :step="f.step * stepScale"
          :value="image.delta[f.key]"
          @input="(e) => emit('delta', f.key, Number((e.target as HTMLInputElement).value))"
          @keydown.stop
        >
        <button
          class="as-btn as-step"
          :aria-label="`Increase ${f.label}`"
          @click="nudge(f, 1)"
        >
          <v-icon
            icon="mdi-plus"
            size="14"
          />
        </button>
        <span class="ui-muted as-unit">{{ f.unit }}</span>
      </div>
    </fieldset>

    <footer
      v-if="image"
      class="as-footer"
    >
      <label class="as-opacity">
        <span class="ui-muted">Opacity</span>
        <input
          class="ui-range"
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="stack.opacity"
          @input="(e) => emit('opacity', Number((e.target as HTMLInputElement).value))"
          @keydown.stop
        >
      </label>
      <button
        class="as-text-btn"
        :disabled="stack.locked || !isMoved(image.delta)"
        title="Put this image back where the file had it"
        @click="emit('reset')"
      >
        Reset
      </button>
      <button
        class="ui-btn"
        :title="`Downloads ${stack.fileName}: only the alignment of the ${moved} adjusted image${moved === 1 ? '' : 's'} changes`"
        @click="emit('export')"
      >
        <v-icon
          icon="mdi-download"
          size="15"
        />
        Export{{ moved ? ` (${moved})` : "" }}
      </button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { isMoved, type Delta } from "../utils/wtmlEdit";
import type { Stack, StackImage } from "../composables/useAlignStacks";

const props = defineProps<{ stack: Stack }>();
const emit = defineEmits<{
  select: [index: number];
  delta: [key: keyof Delta, value: number];
  opacity: [value: number];
  visible: [visible: boolean];
  lock: [locked: boolean];
  move: [delta: number];
  "go-to": [image: StackImage];
  reset: [];
  export: [];
  close: [];
}>();

const open = ref(false);
const filter = ref("");
const image = computed(() => props.stack.images[props.stack.current]);
const moved = computed(() => props.stack.images.filter((i) => isMoved(i.delta)).length);

// the picker shows at most this many at once; a big file needs the filter
const LIMIT = 100;
const matches = computed(() => {
  const word = filter.value.trim().toLowerCase();
  return props.stack.images
    .map((image, i) => ({ image, i }))
    .filter((e) => !word || e.image.name.toLowerCase().includes(word));
});
const choices = computed(() => matches.value.slice(0, LIMIT));
const hidden = computed(() => matches.value.length - choices.value.length);

interface Field {
  key: keyof Delta;
  label: string;
  unit: string;
  step: number;
  title: string;
}
const fields: Field[] = [
  { key: "ra", label: "RA", unit: "″", step: 1, title: "Move along RA, in arcseconds on the sky" },
  { key: "dec", label: "Dec", unit: "″", step: 1, title: "Move along Dec, in arcseconds" },
  { key: "rotation", label: "Rotate", unit: "°", step: 0.1, title: "Rotate, in degrees" },
  { key: "scale", label: "Scale", unit: "%", step: 0.1, title: "Resize about the center, in percent" },
];
const steps = [
  { label: "Fine", scale: 0.1 },
  { label: "Normal", scale: 1 },
  { label: "Coarse", scale: 10 },
];
const stepScale = ref(1);

function nudge(f: Field, direction: number) {
  const value = image.value.delta[f.key] + direction * f.step * stepScale.value;
  emit("delta", f.key, +value.toFixed(6));
}

// closing drops the unsaved changes: the first click arms it for 3 s, the second does it
const confirming = ref(false);
let timer: number | undefined;
function close() {
  if (!moved.value || confirming.value) return emit("close");
  confirming.value = true;
  clearTimeout(timer);
  timer = window.setTimeout(() => (confirming.value = false), 3000);
}
</script>

<style lang="less">
.as {
  display: flex;
  flex-direction: column;
  flex: none;
  overflow: hidden;

  // the stack being adjusted
  &.is-unlocked {
    border-color: var(--ui-accent-bright);
  }
}

.as-header {
  justify-content: flex-start;
  flex-wrap: nowrap;
  gap: 8px;
  padding: 4px 6px 4px 4px;
}

.as-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 3px 4px;
  border-radius: var(--ui-radius-sm);
  color: var(--ui-text);
  font-weight: 600;

  &:not(:disabled):hover {
    background: var(--ui-hover);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: -1px;
  }

  .ui-muted {
    font-weight: 400;
  }
}

.as-name,
.as-image-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.as-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
}

.as-btn {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  color: var(--ui-muted);

  &:hover:not(:disabled) {
    color: var(--ui-text);
    background: var(--ui-hover);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: -1px;
  }

  &:disabled {
    opacity: 0.3;
  }

  &.confirming {
    color: #fff;
    background: #a33a3a;
  }
}

// unlocked = the one that moves
.as-lock.unlocked {
  color: var(--ui-selected);
}

.as-current {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 10px;
}

.as-thumb {
  width: 44px;
  height: 28px;
  object-fit: cover;
  border-radius: 3px;
  display: block;
  background: var(--ui-field);
}

.as-thumb--sm {
  width: 32px;
  height: 20px;
}

.as-picker {
  border-top: 1px solid var(--ui-line);
  padding: 4px 0;
}

.as-filter {
  width: calc(100% - 20px);
  margin: 2px 10px 4px;
}

.as-list {
  max-height: 9.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.25) transparent;
}

.as-choice {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 3px 10px;
  color: var(--ui-text);
  text-align: left;

  &:hover {
    background: var(--ui-hover);
  }

  &.current {
    background: var(--ui-selected);
    background: color-mix(in srgb, var(--ui-selected) 22%, transparent);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: -1px;
  }
}

.as-dot {
  margin-left: auto;
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-selected);
}

.as-more {
  margin: 2px 10px;
}

.as-controls {
  display: grid;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 6px 10px;
  border: 0;
  border-top: 1px solid var(--ui-line);

  &:disabled {
    opacity: 0.45;
  }
}

.as-controls-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

// label | − input + unit
.as-field {
  display: grid;
  grid-template-columns: 3.25rem 22px minmax(0, 1fr) 22px 1.25rem;
  align-items: center;
  gap: 3px;
}

.as-field-label {
  color: var(--ui-muted);
  font-size: var(--ui-fs-sm);
}

.as-step {
  width: 22px;
  height: 22px;
  background: var(--ui-field);
}

.as-num {
  width: 100%;
  min-width: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.as-unit {
  text-align: center;
}

.as-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px 8px;
  border-top: 1px solid var(--ui-line);
}

.as-opacity {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;

  .ui-range {
    flex: 1;
    min-width: 0;
  }
}

.as-text-btn {
  padding: 4px 6px;
  border-radius: var(--ui-radius-sm);
  color: var(--ui-muted);
  font-size: var(--ui-fs);

  &:hover:not(:disabled) {
    color: var(--ui-text);
    background: var(--ui-hover);
  }

  &:disabled {
    opacity: 0.3;
  }
}
</style>

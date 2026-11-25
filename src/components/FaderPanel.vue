<template>
  <!-- Opacity sliders for the listed images that are shown (not hidden). -->
  <section
    class="fader ui-panel"
    aria-label="Opacity"
  >
    <button
      class="fader-header"
      :aria-expanded="open"
      aria-controls="fader-rows"
      @click="open = !open"
    >
      <span class="ui-label">Opacity <span class="ui-muted">{{ places.length }} shown</span></span>
      <v-icon
        :icon="open ? 'mdi-chevron-down' : 'mdi-chevron-up'"
        size="16"
      />
    </button>
    <div
      v-show="open"
      id="fader-rows"
      class="fader-rows"
    >
      <p
        v-if="!places.length"
        class="fader-empty"
      >
        Shown images appear here.
      </p>
      <div
        v-for="place in places"
        :key="placeKey(place)"
        :class="['fader-row', { 'is-off': valueOf(place) === 0 }]"
      >
        <!-- click: fade to 0, click again: back to where it was -->
        <button
          class="fader-toggle"
          :title="valueOf(place) === 0 ? `Restore ${place.get_name()}` : `Fade out ${place.get_name()}`"
          :aria-pressed="valueOf(place) === 0"
          @click="toggle(place)"
        >
          <img
            class="fader-thumb"
            :src="place.get_thumbnailUrl()"
            alt=""
          >
          <span class="fader-name">{{ place.get_name() }}</span>
        </button>
        <input
          class="ui-range"
          :aria-label="`Opacity of ${place.get_name()}`"
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="valueOf(place)"
          @input="(e) => emit('set-opacity', place, Number((e.target as HTMLInputElement).value))"
          @keydown.stop
        >
        <span class="fader-value">{{ Math.round(valueOf(place) * 100) }}%</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useLocalStorage } from "@vueuse/core";
import { Place } from "@wwtelescope/engine";
import { placeKey } from "../utils/places";

const props = defineProps<{ places: Place[]; opacity: Record<string, number> }>();
const emit = defineEmits<{ "set-opacity": [place: Place, opacity: number] }>();

const open = useLocalStorage("wwt-playground:fader-open", true);

const valueOf = (place: Place) => props.opacity[placeKey(place)] ?? 1;
// the level before fading out, per image (full if it was faded with the slider)
const before: Record<string, number> = {};
function toggle(place: Place) {
  const key = placeKey(place);
  if (valueOf(place) > 0) {
    before[key] = valueOf(place);
    emit("set-opacity", place, 0);
  } else {
    emit("set-opacity", place, before[key] ?? 1);
  }
}
</script>

<style lang="less">
/* compact rows: thumb | name (one line) | slider | % */
.fader {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.fader-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  color: var(--ui-text);
  text-align: left;

  &:hover {
    background: var(--ui-hover);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: -1px;
  }

  .ui-muted {
    margin-left: 4px;
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
  }
}

.fader-rows {
  min-height: 0;
  overflow-y: auto;
  padding: 2px 10px 8px;
  border-top: 1px solid var(--ui-line);
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.25) transparent;
}

.fader-empty {
  margin: 6px 0 0;
  color: var(--ui-muted);
  font-size: var(--ui-fs-sm);
}

.fader-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 7.5rem 2.75em;
  align-items: center;
  gap: 8px;
  min-height: 26px;

  // faded out: dim the thumbnail and name
  &.is-off .fader-toggle {
    opacity: 0.45;
  }
}

.fader-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 2px 4px;
  margin-left: -4px;
  border-radius: var(--ui-radius-sm);
  color: var(--ui-text);
  text-align: left;

  &:hover {
    background: var(--ui-hover);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: -1px;
  }
}

.fader-thumb {
  width: 28px;
  height: 18px;
  object-fit: cover;
  flex: none;
  border-radius: 2px;
  display: block;
}

.fader-name {
  font-size: var(--ui-fs-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fader-value {
  font-size: var(--ui-fs-sm);
  color: var(--ui-muted);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>

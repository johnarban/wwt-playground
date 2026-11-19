<template>
  <!-- Selected images: reorder (drag the grid handle, or the arrows), show/hide, go to, remove, export as WTML.
       The order is the draw order: the top row is drawn on top. -->
  <section
    class="sl ui-panel"
    aria-label="Selected images"
  >
    <header class="sl-header ui-panel-header">
      <span class="ui-label">Selected <span class="sl-count ui-muted">{{ places.length }}</span></span>
      <span
        v-if="places.length > 1"
        class="ui-muted"
      >top draws on top</span>
    </header>

    <p
      v-if="!places.length"
      class="sl-empty"
    >
      Click an image in the gallery, or a marker on the sky, to add it here.
    </p>

    <draggable
      v-else
      v-model="places"
      :item-key="placeKey"
      handle=".sl-handle"
      ghost-class="sl-ghost"
      class="sl-list"
    >
      <template #item="{ element: place, index }">
        <div :class="['sl-row', { 'is-hidden': !visible[placeKey(place)] }]">
          <v-icon
            class="sl-handle"
            icon="mdi-grid"
            size="14"
            aria-label="Drag to reorder"
          />
          <img
            class="sl-thumb"
            :src="place.get_thumbnailUrl()"
            alt=""
          >
          <div
            class="sl-text"
            :title="place.get_name()"
          >
            <div class="sl-name">{{ place.get_name() }}</div>
            <div
              v-if="imagesetFor(place)?.get_name() !== place.get_name()"
              class="sl-sub"
            >
              {{ imagesetFor(place)?.get_name() }}
            </div>
          </div>
          <div class="sl-actions">
            <div class="sl-order">
              <button
                class="sl-btn sl-btn--half"
                aria-label="Move up"
                :disabled="index === 0"
                @click="move(index, -1)"
              >
                <v-icon
                  icon="mdi-chevron-up"
                  size="14"
                />
              </button>
              <button
                class="sl-btn sl-btn--half"
                aria-label="Move down"
                :disabled="index === places.length - 1"
                @click="move(index, 1)"
              >
                <v-icon
                  icon="mdi-chevron-down"
                  size="14"
                />
              </button>
            </div>
            <button
              class="sl-btn sl-on-hover"
              aria-label="Go to"
              title="Go to"
              @click="emit('go-to', place)"
            >
              <v-icon
                icon="mdi-crosshairs-gps"
                size="15"
              />
            </button>
            <button
              class="sl-btn sl-on-hover"
              aria-label="Remove"
              title="Remove"
              @click="emit('remove', place)"
            >
              <v-icon
                icon="mdi-close"
                size="15"
              />
            </button>
            <button
              class="sl-btn sl-eye"
              :aria-label="visible[placeKey(place)] ? 'Hide' : 'Show'"
              :title="visible[placeKey(place)] ? 'Hide' : 'Show'"
              @click="emit('toggle-visible', place)"
            >
              <v-icon
                :icon="visible[placeKey(place)] ? 'mdi-eye-outline' : 'mdi-eye-off-outline'"
                size="15"
              />
            </button>
          </div>
        </div>
      </template>
    </draggable>

    <footer class="sl-export">
      <input
        id="sl-folder-name"
        v-model="wtmlName"
        class="ui-input"
        aria-label="WTML folder name"
        placeholder="Folder name"
        @keydown.stop
      >
      <button
        class="ui-btn"
        :disabled="!places.length"
        @click="exportWtml"
      >
        <v-icon
          icon="mdi-download"
          size="15"
        />
        Export WTML
      </button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import draggable from "vuedraggable";
import { Place } from "@wwtelescope/engine";
import { imagesetFor, placeKey } from "../utils/places";

// the order here is the layer order: top of the list is drawn on top
const places = defineModel<Place[]>({ required: true });
defineProps<{ visible: Record<string, boolean> }>();
const emit = defineEmits<{
  "toggle-visible": [place: Place];
  "go-to": [place: Place];
  remove: [place: Place];
}>();

function move(index: number, delta: number) {
  const list = [...places.value];
  const [place] = list.splice(index, 1);
  list.splice(index + delta, 0, place);
  places.value = list;
}

/* Export the selection as a WTML folder, using the engine's own Place writer (asXml). */
const wtmlName = ref("Comparison");
function exportWtml() {
  const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const xml = places.value.map((p) => p.asXml().replace(/^<\?xml[^>]*>\s*/, "")).join("\n");
  const wtml = `<?xml version='1.0' encoding='UTF-8'?>
<Folder Name="${attr(wtmlName.value)}" Group="Explorer" Searchable="True" Type="Sky" Browseable="True">
${xml}
</Folder>
`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([wtml], { type: "application/xml" }));
  a.download = `${wtmlName.value.trim().replace(/\s+/g, "_") || "selection"}.wtml`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href));
}
</script>

<style lang="less">
/* Compact layer list; panel, label, input and button styles are the shared ui-* ones (WwtPlayground.vue). */
.sl {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sl-header {
  justify-content: space-between;
}


.sl-count {
  margin-left: 4px;
}


.sl-empty {
  margin: 0;
  padding: 12px 10px;
  color: var(--ui-muted);
  line-height: 1.4;
}

.sl-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-block: 2px;
}

.sl-row {
  display: grid;
  grid-template-columns: 14px 44px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 4px 6px 4px 8px;
  min-height: 44px;

  &:hover,
  &:focus-within {
    background: var(--ui-hover);
  }

  /* hidden layers: dim the row so the state reads at a glance */
  &.is-hidden .sl-thumb,
  &.is-hidden .sl-text {
    opacity: 0.4;
  }
}

.sl-handle {
  cursor: grab;
  color: var(--ui-muted);
  opacity: 0.35;

  .sl-row:hover & {
    opacity: 0.9;
  }
}

.sl-thumb {
  width: 44px;
  height: 28px;
  object-fit: cover;
  border-radius: 3px;
  display: block;
}

.sl-text {
  min-width: 0;
}

.sl-name {
  line-height: 1.25;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.sl-sub {
  font-size: 0.6875rem;
  color: var(--ui-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sl-actions {
  display: flex;
  align-items: center;
  gap: 1px;
}

.sl-order {
  display: flex;
  flex-direction: column;
}

.sl-btn {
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
    opacity: 0.25;
  }
}

.sl-btn--half {
  height: 14px;
}

/* reorder / go to / remove only show on the row being pointed at (or focused); the eye always shows */
.sl-order,
.sl-on-hover {
  opacity: 0;
  transition: opacity 120ms ease-out;

  .sl-row:hover &,
  .sl-row:focus-within & {
    opacity: 1;
  }
}

.sl-eye {
  color: var(--ui-text);
}

.sl-ghost {
  opacity: 0.4;
  outline: 1px dashed var(--ui-accent-bright);
  outline-offset: -1px;
}

.sl-export {
  display: flex;
  gap: 6px;
  padding: 8px 10px;
  border-top: 1px solid var(--ui-line);
}



@media (prefers-reduced-motion: reduce) {
  .sl-order,
  .sl-on-hover {
    transition: none;
  }
}
</style>

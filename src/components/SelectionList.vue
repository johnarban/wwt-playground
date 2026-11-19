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
        v-if="inViewCount"
        class="sl-in-view-count ui-muted"
      ><span
        class="sl-dot"
        aria-hidden="true"
      />{{ inViewCount }} in view</span>
      <div
        v-if="places.length"
        class="sl-bulk"
      >
        <button
          class="sl-bulk-btn"
          @click="emit('set-all-visible', !anyVisible)"
        >
          <v-icon
            :icon="anyVisible ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
            size="14"
          />
          {{ anyVisible ? "Hide all" : "Show all" }}
        </button>
        <button
          :class="['sl-bulk-btn', { confirming }]"
          @click="clearAll"
        >
          <v-icon
            icon="mdi-delete-outline"
            size="14"
          />
          {{ confirming ? "Click again to clear" : "Clear all" }}
        </button>
      </div>
    </header>

    <p
      v-if="!places.length"
      class="sl-empty"
    >
      Click an image in the gallery, or a marker on the sky, to add it here.
    </p>

    <!-- a row's double-click (go there instantly) is a mouse shortcut; its Go to button is the keyboard path.
         No comments inside #item: vuedraggable needs exactly one child there. -->
    <!-- eslint-disable vuejs-accessibility/no-static-element-interactions -->
    <draggable
      v-else
      v-model="places"
      :item-key="placeKey"
      handle=".sl-handle"
      ghost-class="sl-ghost"
      class="sl-list"
      role="list"
    >
      <template #item="{ element: place, index }">
        <div
          :class="['sl-row', { 'is-hidden': !visible[placeKey(place)] }]"
          role="listitem"
          @dblclick="emit('go-to', place, true)"
        >
          <v-icon
            class="sl-handle"
            icon="mdi-grid"
            size="14"
            aria-label="Drag to reorder"
          />
          <div class="sl-thumb-wrap">
            <img
              class="sl-thumb"
              :src="place.get_thumbnailUrl()"
              alt=""
            >
            <span
              v-if="inView.has(placeKey(place))"
              class="sl-dot sl-thumb-dot"
              role="img"
              aria-label="In view"
              title="In view"
            />
          </div>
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
            <button
              class="sl-btn"
              aria-label="Move to top"
              title="Move to top"
              :disabled="index === 0"
              @click="moveTo(index, 0)"
            >
              <v-icon
                icon="mdi-arrow-collapse-up"
                size="15"
              />
            </button>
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
              class="sl-btn"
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
              class="sl-btn"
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
    <!-- eslint-enable vuejs-accessibility/no-static-element-interactions -->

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
import { computed, ref } from "vue";
import draggable from "vuedraggable";
import { Place } from "@wwtelescope/engine";
import { imagesetFor, placeKey } from "../utils/places";

// the order here is the layer order: top of the list is drawn on top
const places = defineModel<Place[]>({ required: true });
// inView: keys (placeKey) of the selected places whose centers are on screen
const props = defineProps<{ visible: Record<string, boolean>; inView: Set<string> }>();
const anyVisible = computed(() => places.value.some((p) => props.visible[placeKey(p)]));
const inViewCount = computed(() => places.value.filter((p) => props.inView.has(placeKey(p))).length);
const emit = defineEmits<{
  "toggle-visible": [place: Place];
  "go-to": [place: Place, instant?: boolean]; // double-clicking a row goes instantly
  remove: [place: Place];
  clear: [];
  "set-all-visible": [visible: boolean];
}>();

// clearing can't be undone: the first click arms it for 3 s, the second clears
const confirming = ref(false);
let confirmTimer: number | undefined;
function clearAll() {
  clearTimeout(confirmTimer);
  if (confirming.value) {
    confirming.value = false;
    emit("clear");
    return;
  }
  confirming.value = true;
  confirmTimer = window.setTimeout(() => (confirming.value = false), 3000);
}

function moveTo(from: number, to: number) {
  const list = [...places.value];
  const [place] = list.splice(from, 1);
  list.splice(to, 0, place);
  places.value = list;
}
const move = (index: number, delta: number) => moveTo(index, index + delta);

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
  justify-content: flex-start;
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
  /* keep a slim lane for the scrollbar so it never sits on the row buttons */
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.25) transparent;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.25);
    border-radius: 3px;
  }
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
  opacity: 0.6;

  .sl-row:hover & {
    opacity: 1;
  }
}

/* header bulk actions: small text buttons, right-aligned */
.sl-bulk {
  margin-left: auto;
  display: flex;
  gap: 2px;
}

.sl-bulk-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-fs-sm);
  color: var(--ui-muted);
  white-space: nowrap;

  &:hover {
    color: var(--ui-text);
    background: var(--ui-hover);
  }

  &.confirming {
    color: #fff;
    background: #a33a3a;
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: 1px;
  }
}


.sl-in-view-count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ui-text);
}

/* "in view": a small accent dot (on the thumbnail corner, and in the header count) */
.sl-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ui-accent-bright);
  box-shadow: 0 0 0 1.5px rgba(10, 14, 22, 0.9);
}

.sl-thumb-wrap {
  position: relative;
}

.sl-thumb-dot {
  position: absolute;
  top: -2px;
  right: -2px;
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



</style>

<template>
  <!-- Selected images: reorder (drag the grid handle, or the arrows), show/hide, go to, remove, export as WTML. -->
  <v-card
    class="selection-panel"
    density="compact"
  >
    <v-card-title class="text-subtitle-1">
      Selected ({{ places.length }})
    </v-card-title>
    <v-list
      density="compact"
      class="selection-list"
    >
      <draggable
        v-model="places"
        :item-key="placeKey"
        handle=".selection-handle"
      >
        <template #item="{ element: place, index }">
          <v-list-item
            :title="place.get_name()"
            :subtitle="imagesetFor(place)?.get_name() !== place.get_name() ? imagesetFor(place)?.get_name() : undefined"
          >
            <template #prepend>
              <v-icon
                class="selection-handle"
                icon="mdi-grid"
                size="small"
                aria-label="Drag to reorder"
              />
              <img
                class="selection-thumb"
                :src="place.get_thumbnailUrl()"
                alt=""
              >
            </template>
            <template #append>
              <v-btn
                icon="mdi-arrow-up"
                aria-label="Move up"
                size="x-small"
                variant="text"
                :disabled="index === 0"
                @click="move(index, -1)"
              />
              <v-btn
                icon="mdi-arrow-down"
                aria-label="Move down"
                size="x-small"
                variant="text"
                :disabled="index === places.length - 1"
                @click="move(index, 1)"
              />
              <v-btn
                :icon="visible[placeKey(place)] ? 'mdi-eye' : 'mdi-eye-off'"
                :aria-label="visible[placeKey(place)] ? 'Hide' : 'Show'"
                size="x-small"
                variant="text"
                @click="emit('toggle-visible', place)"
              />
              <v-btn
                icon="mdi-crosshairs-gps"
                aria-label="Go to"
                size="x-small"
                variant="text"
                @click="emit('go-to', place)"
              />
              <v-btn
                icon="mdi-close"
                aria-label="Remove"
                size="x-small"
                variant="text"
                @click="emit('remove', place)"
              />
            </template>
          </v-list-item>
        </template>
      </draggable>
    </v-list>
    <div class="selection-export">
      <v-text-field
        v-model="wtmlName"
        label="Folder name"
        density="compact"
        variant="outlined"
        hide-details
        @keydown.stop
      />
      <v-btn
        :disabled="!places.length"
        prepend-icon="mdi-download"
        @click="exportWtml"
      >
        WTML
      </v-btn>
    </div>
  </v-card>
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
.selection-panel {
  display: flex;
  flex-direction: column;
  pointer-events: auto;
  background: #000c;

  .selection-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    background: transparent;
  }

  /* full names, not truncated */
  .v-list-item-title,
  .v-list-item-subtitle {
    white-space: normal;
    -webkit-line-clamp: unset;
  }

  .selection-handle {
    cursor: grab;
    margin-right: 6px;
  }

  .selection-thumb {
    width: 48px;
    height: 24px;
    object-fit: cover;
    margin-right: 8px;
    border-radius: 2px;
  }

  .selection-export {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.5rem;
  }
}
</style>

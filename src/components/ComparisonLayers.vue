<template>
  <details
    id="comparison-layers"
    open
  >
    <summary>Comparison</summary>

    <label class="cl-row">
      Background
      <select
        v-model="background"
        @change="setBackground"
      >
        <option value="">(unchanged)</option>
        <option
          v-for="b in skyBackgroundImagesets"
          :key="b.imagesetName"
          :value="b.imagesetName"
        >
          {{ b.displayName }}
        </option>
      </select>
    </label>

    <div class="cl-row">
      <input
        v-model="url"
        type="text"
        aria-label="WTML URL"
        placeholder="WTML URL"
        @keydown.enter="addFromUrl"
      />
      <button
        class="cl-button"
        :disabled="!url.trim()"
        @click="addFromUrl"
      >
        Load/add comparison
      </button>
    </div>
    <!-- dropping is a pointer-only extra. the file input inside is the keyboard path -->
    <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
    <label
      class="cl-drop"
      :class="{ over: isOver }"
      @dragenter.prevent="isOver = true"
      @dragover.prevent="isOver = true"
      @dragleave="isOver = false"
      @drop.prevent="onDrop"
    >
      Drop a WTML file here, or click to choose one.
      <input
        class="visually-hidden"
        type="file"
        accept=".wtml,.xml"
        multiple
        @change="addFromFile"
      />
    </label>

    <details
      v-for="entry in entries"
      :key="entry.id"
      class="cl-entry"
      open
    >
      <summary>
        <span class="cl-name">{{ entry.name }}</span>
        <button
          class="cl-close"
          :aria-label="`remove ${entry.name}`"
          @click.prevent="remove(entry)"
        >
          ×
        </button>
      </summary>
      <label class="cl-row">
        Opacity {{ entry.opacity.toFixed(2) }}
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="entry.opacity"
          @input="setOpacity(entry, +($event.target as HTMLInputElement).value)"
        />
      </label>
    </details>
  </details>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { engineStore } from "@wwtelescope/engine-pinia";
import { skyBackgroundImagesets } from "@cosmicds/vue-toolkit";
import { type ImageSetLayer } from "@wwtelescope/engine";
import { useWtml } from "@/composables/useWtmlLoader";

interface Entry {
  id: string;
  name: string;
  opacity: number;
  layer: ImageSetLayer;
}

const store = engineStore();
const background = ref("");
const url = ref("");
const entries = ref<Entry[]>([]);
const isOver = ref(false);

function setBackground() {
  if (background.value) store.setBackgroundImageByName(background.value);
}

function load(wtmlUrl: string) {
  useWtml(wtmlUrl, {
    goTo: false,
    onNewLayer: (layer) => {
      const opacity = 0.5;
      layer.set_opacity(opacity);
      entries.value.push({
        id: `${layer.id}`,
        name: layer.get_name() || layer.get_imageSet().get_name(),
        opacity,
        layer,
      });
    },
  });
}

function addFromUrl() {
  if (!url.value.trim()) return;
  load(url.value.trim());
  url.value = "";
}

function addFiles(files: FileList | null | undefined) {
  Array.from(files ?? []).forEach((file) => load(URL.createObjectURL(file)));
}

function addFromFile(e: Event) {
  const input = e.target as HTMLInputElement;
  addFiles(input.files);
  input.value = "";
}

function onDrop(e: DragEvent) {
  isOver.value = false;
  addFiles(e.dataTransfer?.files);
}

function setOpacity(entry: Entry, opacity: number) {
  entry.opacity = opacity;
  entry.layer.set_opacity(opacity);
}

function remove(entry: Entry) {
  store.deleteLayer(entry.layer.id);
  entries.value = entries.value.filter((e) => e !== entry);
}
</script>

<style>
#comparison-layers {
  width: min(500px, 45vw);
  padding: 0.5rem;
  background-color: rgba(0, 0, 0, 0.5);
  pointer-events: auto;
}

#comparison-layers .cl-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.5rem 0;
}

#comparison-layers input[type="text"] {
  flex: 1;
  min-width: 0;
  padding: 0.25rem 0.5rem;
  color: white;
  border: 1px solid white;
  border-radius: 4px;
}

#comparison-layers select {
  flex: 1;
  color: white;
  background-color: black;
  border: 1px solid white;
  border-radius: 4px;
}

#comparison-layers input[type="range"] {
  flex: 1;
}

.cl-drop {
  display: block;
  margin: 0.5rem 0;
  padding: 0.75rem;
  text-align: center;
  border: 2px dashed white;
  border-radius: 4px;
  cursor: pointer;
}

/* still focusable, so the upload works from the keyboard */
.cl-drop .visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.cl-drop {
  position: relative;
}

.cl-drop.over {
  background-color: rgba(255, 255, 255, 0.25);
}

.cl-button,
.cl-close {
  color: white;
  background-color: black;
  border: 1px solid white;
  border-radius: 4px;
  cursor: pointer;
}

.cl-button {
  padding: 0.25rem 0.75rem;
}

.cl-entry > summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cl-close {
  padding: 0 0.5rem;
  line-height: 1.4;
}
</style>

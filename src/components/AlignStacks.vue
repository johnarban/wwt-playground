<template>
  <details
    id="align-stacks"
    open
  >
    <summary>Stacks</summary>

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
        @keydown.stop
      />
      <button
        class="cl-button"
        :disabled="!url.trim()"
        @click="addFromUrl"
      >
        Load/add WTML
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

    <p
      v-if="align.error.value"
      class="wtml-warning"
      role="alert"
    >
      {{ align.error.value }}
    </p>
    <AlignStack
      v-for="stack in align.stacks.value"
      :key="stack.id"
      :stack="stack"
      :align="align"
    />
  </details>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { engineStore } from "@wwtelescope/engine-pinia";
import { skyBackgroundImagesets } from "@cosmicds/vue-toolkit";
import AlignStack from "./AlignStack.vue";
import type { useAlignStacks } from "@/composables/useAlignStacks";

const props = defineProps<{ align: ReturnType<typeof useAlignStacks> }>();

const store = engineStore();
const background = ref("");
const url = ref("");
const isOver = ref(false);

function setBackground() {
  if (background.value) store.setBackgroundImageByName(background.value);
}

function addFromUrl() {
  if (!url.value.trim()) return;
  props.align.loadUrl(url.value.trim());
  url.value = "";
}

function addFiles(files: FileList | null | undefined) {
  Array.from(files ?? []).forEach((file) => props.align.loadFile(file));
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
</script>

<style>
#align-stacks {
  width: min(500px, 45vw);
  padding: 0.5rem;
  background-color: rgba(0, 0, 0, 0.5);
  pointer-events: auto;
}

#align-stacks .cl-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.5rem 0;
}

#align-stacks input[type="text"] {
  flex: 1;
  min-width: 0;
  padding: 0.25rem 0.5rem;
  color: white;
  border: 1px solid white;
  border-radius: 4px;
}

#align-stacks select {
  flex: 1;
  color: white;
  background-color: black;
  border: 1px solid white;
  border-radius: 4px;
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

.cl-button {
  padding: 0.25rem 0.75rem;
  color: white;
  background-color: black;
  border: 1px solid white;
  border-radius: 4px;
  cursor: pointer;
}

#align-stacks .align-stack {
  margin-top: 0.5rem;
}
</style>

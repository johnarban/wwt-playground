<template>
  <!-- dropping is a pointer-only extra: Add WTML is the keyboard path -->
  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
  <section
    id="align-stacks"
    :class="['tool-panel', { 'stacks--over': dragDepth > 0 }]"
    aria-label="Stacks"
    @dragenter.prevent="dragDepth++"
    @dragover.prevent
    @dragleave="dragDepth--"
    @drop.prevent="onDrop"
  >
    <header class="tool-row">
      <button
        class="tool-icon"
        :aria-expanded="open"
        :aria-label="open ? 'Collapse stacks' : 'Expand stacks'"
        @click="open = !open"
      >
        <v-icon
          :icon="open ? 'mdi-chevron-down' : 'mdi-chevron-right'"
          size="16"
        />
      </button>
      <span class="stacks-title">Stacks</span>
      <span class="tool-muted">{{ align.stacks.value.length || "" }}</span>
      <label
        class="tool-btn stacks-add"
        title="Load WTML files, each into its own stack (or drop them on this panel)"
      >
        <v-icon
          icon="mdi-plus"
          size="14"
        />
        Add WTML
        <input
          class="stacks-file"
          type="file"
          accept=".wtml,.xml"
          multiple
          @change="addFromFile"
        />
      </label>
    </header>

    <div
      v-show="open"
      class="stacks-body"
    >
      <div class="tool-row">
        <input
          v-model="url"
          class="stacks-url"
          type="text"
          aria-label="WTML URL"
          placeholder="or a WTML URL"
          @keydown.enter="addFromUrl"
          @keydown.stop
        />
        <button
          class="tool-btn"
          :disabled="!url.trim()"
          @click="addFromUrl"
        >
          Load
        </button>
      </div>
      <label class="tool-row">
        <span class="tool-muted">Background</span>
        <select
          v-model="background"
          class="stacks-background"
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

      <p
        v-if="align.error.value"
        class="tool-warning"
        role="alert"
      >
        {{ align.error.value }}
      </p>
      <p
        v-if="!align.stacks.value.length"
        class="tool-muted stacks-empty"
      >
        Drop .wtml files here. Each becomes a stack; unlock one to adjust it.
      </p>
      <AlignStack
        v-for="stack in align.stacks.value"
        :key="stack.id"
        :stack="stack"
        :align="align"
      />
    </div>
  </section>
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
const open = ref(true);
// dragenter/leave fire for every child, so count them
const dragDepth = ref(0);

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
  dragDepth.value = 0;
  addFiles(e.dataTransfer?.files);
}
</script>
<style>
#align-stacks {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

#align-stacks.stacks--over {
  outline: 2px dashed var(--tool-accent);
  outline-offset: -2px;
}

.stacks-title {
  font-weight: 600;
}

.stacks-add {
  position: relative;
  margin-left: auto;
  cursor: pointer;
}

.stacks-add:focus-within {
  outline: 2px solid white;
}

/* still focusable, so the upload works from the keyboard */
.stacks-file {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.stacks-body {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.stacks-url,
.stacks-background {
  flex: 1;
}

.stacks-empty {
  margin: 0;
  padding: 0.75rem;
  border: 1px dashed var(--tool-line);
  border-radius: 5px;
  text-align: center;
}
</style>

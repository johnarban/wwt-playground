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
    <header class="tool-head stacks-head">
      <span>Stacks</span>
      <span class="tool-head-aside">{{ align.stacks.value.length }} loaded</span>
      <button
        class="tool-icon"
        :aria-expanded="open"
        :aria-label="open ? 'Collapse stacks' : 'Expand stacks'"
        @click="open = !open"
      >
        <v-icon
          :icon="open ? 'mdi-chevron-up' : 'mdi-chevron-down'"
          size="14"
        />
      </button>
    </header>

    <div v-show="open">
      <div class="tool-body">
        <div class="tool-row stacks-load">
          <label
            class="tool-btn stacks-add"
            title="WTML files, or a JPEG / PNG to place on the sky. Each becomes a stack (or drop them on this panel)"
          >
            + Add WTML / image
            <input
              class="stacks-file"
              type="file"
              accept=".wtml,.xml,image/png,image/jpeg"
              multiple
              @change="addFromFile"
            />
          </label>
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
        <label class="tool-grid">
          <span class="tool-label">Background</span>
          <select
            :value="background"
            @change="setBackground"
          >
            <option
              v-for="b in backgrounds"
              :key="b.name"
              :value="b.name"
            >
              {{ b.label }}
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
          Drop WTML files or a JPEG / PNG here. Each becomes a stack; EDIT one to adjust it.
        </p>
      </div>
      <div
        v-if="align.stacks.value.length"
        class="stacks-list"
      >
        <AlignStack
          v-for="stack in align.stacks.value"
          :key="stack.id"
          :stack="stack"
          :align="align"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { engineStore } from "@wwtelescope/engine-pinia";
import { skyBackgroundImagesets } from "@cosmicds/vue-toolkit";
import AlignStack from "./AlignStack.vue";
import type { useAlignStacks } from "@/composables/useAlignStacks";

const props = defineProps<{ align: ReturnType<typeof useAlignStacks> }>();

const store = engineStore();
const url = ref("");
const open = ref(true);
// dragenter/leave fire for every child, so count them
const dragDepth = ref(0);

// backgrounds beyond the toolkit's. all but GLIMPSE are registered from public/backgrounds.wtml
const extraBackgrounds = [
  { name: "ROSAT Broad Band Count Map (X-Ray)", label: "X-Ray (ROSAT broad band)" },
  { name: "CXC HiPS (Chandra)", label: "X-Ray (Chandra CXC HiPS)" },
  { name: "XMM-Newton EPIC camera RGB composition", label: "X-Ray (XMM-Newton EPIC RGB)" },
  // built into WWT already
  { name: "GLIMPSE 360", label: "Infrared (Spitzer GLIMPSE 360)" },
];
store.waitForReady().then(() =>
  store.loadImageCollection({ url: new URL("backgrounds.wtml", document.baseURI).href, loadChildFolders: false }),
);

// the background on the sky now, which may not be one of the list's
const background = computed(() => store.backgroundImageset?.get_name() ?? "");
const backgrounds = computed(() => {
  const list = [
    ...skyBackgroundImagesets.map((b) => ({ name: b.imagesetName, label: b.displayName })),
    ...extraBackgrounds,
  ];
  return list.some((b) => b.name === background.value) || !background.value
    ? list
    : [{ name: background.value, label: background.value }, ...list];
});

function setBackground(e: Event) {
  store.setBackgroundImageByName((e.target as HTMLSelectElement).value);
}

function addFromUrl() {
  if (!url.value.trim()) return;
  props.align.loadUrl(url.value.trim());
  url.value = "";
}

function addFiles(files: FileList | null | undefined) {
  for (const file of Array.from(files ?? [])) {
    if (/\.(wtml|xml)$/i.test(file.name)) props.align.loadFile(file);
    else if (/^image\/(png|jpeg)$/.test(file.type)) props.align.loadImage(file);
    else props.align.setError(`${file.name}: only WTML files and JPEG or PNG images can be added`);
  }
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
  --mark: var(--tool-blue);
}

#align-stacks.stacks--over {
  outline: 2px dashed var(--tool-blue);
  outline-offset: -2px;
}

.stacks-head {
  padding-right: 0.25rem;
}

.stacks-load {
  flex-wrap: nowrap;
}

.stacks-add {
  position: relative;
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

.stacks-url {
  flex: 1;
}

.stacks-empty {
  margin: 0;
  padding: 0.75rem;
  border: 1px dashed var(--tool-off);
  text-align: center;
}

.stacks-list {
  padding: 0 0.625rem 0.25rem 0.25rem;
  border-top: 1px solid var(--tool-rule);
}
</style>

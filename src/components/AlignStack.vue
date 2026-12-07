<template>
  <section
    :class="['as', { 'as--editing': !stack.locked }]"
    :aria-label="stack.name"
  >
    <div class="as-row">
      <span
        class="as-name as-file"
        :title="stack.fileName"
      >
        {{ stack.name }}
      </span>
      <button
        :class="['tool-lamp', 'tool-amber', { on: !stack.locked }]"
        :aria-pressed="!stack.locked"
        :title="stack.locked ? 'Edit this stack\'s image (locks the others)' : 'Editing. Click to lock'"
        @click="align.setLocked(stack, !stack.locked)"
      >
        EDIT
      </button>
      <button
        v-if="image"
        :class="['tool-lamp', 'tool-blue', { on: align.isLinked(image) }]"
        :aria-pressed="align.isLinked(image)"
        :title="align.isLinked(image) ? 'Linked: moves with the other linked images. Click to unlink' : 'Link: linked images move together'"
        @click="align.setLinked(image, !align.isLinked(image))"
      >
        LINK
      </button>
      <button
        :class="['tool-lamp', 'tool-white', { on: stack.visible }]"
        :aria-pressed="stack.visible"
        :title="stack.visible ? 'Hide' : 'Show'"
        @click="align.setVisible(stack, !stack.visible)"
      >
        SHOW
      </button>
      <button
        class="tool-icon"
        aria-label="Draw above"
        title="Draw above"
        @click="align.move(stack, -1)"
      >
        <v-icon
          icon="mdi-arrow-up"
          size="14"
        />
      </button>
      <button
        class="tool-icon"
        aria-label="Draw below"
        title="Draw below"
        @click="align.move(stack, 1)"
      >
        <v-icon
          icon="mdi-arrow-down"
          size="14"
        />
      </button>
      <button
        :class="['tool-icon', { 'as-confirm': confirming }]"
        :aria-label="confirming ? 'Click again to close, dropping its edits' : 'Close'"
        :title="confirming ? 'Click again to close, dropping its edits' : 'Close'"
        @click="close"
      >
        <v-icon
          icon="mdi-close"
          size="14"
        />
      </button>
    </div>

    <div
      v-if="image"
      class="as-row"
    >
      <!-- the image on the sky. a file with more than one: click to pick another -->
      <button
        class="as-current"
        :disabled="stack.images.length < 2"
        :aria-expanded="open"
        :title="stack.images.length < 2 ? image.name : open ? 'Close the list' : 'Pick another image from this file'"
        @click="open = !open"
      >
        <img
          v-if="image.thumbnail"
          class="as-thumb"
          :src="image.thumbnail"
          alt=""
        />
        <span
          v-else
          class="as-thumb"
        />
        <span class="as-name">{{ image.name }}</span>
        <span
          v-if="align.edited(image)"
          class="as-dot"
          title="Moved from where the file has it"
        />
        <span
          v-if="stack.images.length > 1"
          class="tool-muted"
        >
          {{ stack.current + 1 }}/{{ stack.images.length }} {{ open ? "▴" : "▾" }}
        </span>
      </button>
      <button
        class="tool-icon"
        aria-label="Go to image"
        title="Go to image"
        @click="align.goTo(image)"
      >
        <v-icon
          icon="mdi-crosshairs-gps"
          size="14"
        />
      </button>
    </div>

    <div
      v-if="open"
      class="as-picker"
    >
      <input
        v-if="stack.images.length > 8"
        v-model="filter"
        class="as-filter"
        type="search"
        placeholder="Filter images"
        aria-label="Filter images"
        @keydown.stop
      />
      <ul class="as-list">
        <li
          v-for="{ entry, i } in choices"
          :key="i"
        >
          <button
            :class="['as-choice', { 'as-choice--current': i === stack.current }]"
            :aria-current="i === stack.current"
            @click="align.select(stack, i)"
          >
            <img
              v-if="entry.thumbnail"
              class="as-thumb"
              :src="entry.thumbnail"
              alt=""
              loading="lazy"
            />
            <span
              v-else
              class="as-thumb"
            />
            <span class="as-name">{{ entry.name }}</span>
            <span
              v-if="align.edited(entry)"
              class="as-dot"
              title="Moved"
            />
          </button>
          <button
            :class="['tool-lamp', 'tool-blue', { on: align.isLinked(entry) }]"
            :aria-pressed="align.isLinked(entry)"
            :aria-label="`Link ${entry.name}`"
            :title="align.isLinked(entry) ? 'Linked. Click to unlink' : 'Link: linked images move together'"
            @click="align.setLinked(entry, !align.isLinked(entry))"
          >
            LINK
          </button>
        </li>
      </ul>
      <p
        v-if="hidden"
        class="tool-muted as-more"
      >
        {{ hidden }} more: filter to find them
      </p>
    </div>

    <div class="as-row">
      <span class="tool-muted">Opacity</span>
      <input
        class="as-opacity"
        type="range"
        min="0"
        max="1"
        step="0.01"
        aria-label="Opacity"
        :value="stack.opacity"
        @input="align.setOpacity(stack, +($event.target as HTMLInputElement).value)"
        @keydown.stop
      />
      <span class="tool-muted as-percent">{{ Math.round(stack.opacity * 100) }}%</span>
      <button
        class="tool-btn"
        :disabled="!image || !align.edited(image)"
        title="Put this image back where the file has it"
        @click="align.revert(stack)"
      >
        Revert
      </button>
      <button
        :class="['tool-btn', 'tool-green', { on: edits > 0 }]"
        :title="`Download ${stack.fileName}, changing only the alignment of moved images`"
        @click="align.exportStack(stack)"
      >
        Export{{ edits ? ` ${edits}` : "" }}
      </button>
    </div>
    <p
      v-if="sessionOnly"
      class="tool-warning"
    >
      This image only exists in this browser tab (a blob: URL). Host it and replace the ImageSet Url in the exported
      WTML.
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { Stack, useAlignStacks } from "@/composables/useAlignStacks";
import { isSessionOnlyUrl } from "@/wtml";

const props = defineProps<{
  stack: Stack;
  align: ReturnType<typeof useAlignStacks>;
}>();

const open = ref(false);
const filter = ref("");
const matches = computed(() => {
  const word = filter.value.trim().toLowerCase();
  return props.stack.images
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => !word || entry.name.toLowerCase().includes(word));
});
// a big file shows the first 100, and the filter finds the rest
const choices = computed(() => matches.value.slice(0, 100));
const hidden = computed(() => matches.value.length - choices.value.length);
const image = computed(() => props.stack.images[props.stack.current]);
const edits = computed(() => props.align.editedCount(props.stack));
const sessionOnly = computed(() => props.stack.text === null && !!image.value && isSessionOnlyUrl(image.value.url));

// closing drops the edits: with any, the first click arms it for 3 s and the second closes
const confirming = ref(false);
let timer: number | undefined;
function close() {
  if (!edits.value || confirming.value) return props.align.remove(props.stack);
  confirming.value = true;
  clearTimeout(timer);
  timer = window.setTimeout(() => (confirming.value = false), 3000);
}
</script>

<style>
.as {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.375rem 0 0.5rem 0.5rem;
  border-bottom: 1px solid var(--tool-rule);
}

.as:last-of-type {
  border-bottom: 0;
}

/* the stack being edited */
.as--editing::before {
  content: "";
  position: absolute;
  inset: 0.25rem auto 0.25rem 0;
  width: 3px;
  background: var(--tool-amber);
}

.as-row {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.as-current {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.125rem 0.25rem;
  margin-left: -0.25rem;
  border-radius: 3px;
  color: var(--tool-text);
  text-align: left;
}

.as-current:hover:not(:disabled) {
  background: #262626;
}

.as-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.as-file {
  font-weight: 700;
}

.as-confirm {
  background: var(--tool-red);
  color: white;
}

.as-thumb {
  flex: none;
  width: 2rem;
  height: 1.25rem;
  border: 1px solid var(--tool-off);
  object-fit: cover;
}

.as-dot {
  flex: none;
  width: 0.4375rem;
  height: 0.4375rem;
  border-radius: 50%;
  background: var(--tool-amber);
}

.as-picker {
  padding-top: 0.25rem;
  border-top: 1px solid var(--tool-rule);
}

.as-filter {
  width: 100%;
  margin-bottom: 0.25rem;
}

.as-list {
  max-height: 12rem;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  scrollbar-width: thin;
}

.as-list > li {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding-right: 0.25rem;
}

.as-choice {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.125rem 0.25rem;
  color: var(--tool-text);
  text-align: left;
}

.as-choice:hover {
  background: #262626;
}

.as-choice--current {
  box-shadow: inset 3px 0 0 var(--tool-amber);
  background: #1c1c1c;
}

.as-more {
  margin: 0.25rem 0 0;
}

.as-opacity {
  flex: 1;
}

.as-percent {
  width: 2.25rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>

<template>
  <section
    :class="['as', { 'as--unlocked': !stack.locked }]"
    :aria-label="stack.name"
  >
    <header class="tool-row">
      <button
        class="tool-icon"
        :aria-expanded="open"
        :disabled="stack.images.length < 2"
        :aria-label="open ? 'Hide images' : 'Pick an image'"
        :title="open ? 'Hide images' : 'Pick an image'"
        @click="open = !open"
      >
        <v-icon
          :icon="open ? 'mdi-chevron-down' : 'mdi-chevron-right'"
          size="16"
        />
      </button>
      <span
        class="as-name"
        :title="stack.fileName"
      >
        {{ stack.name }}
      </span>
      <span class="tool-muted">{{ stack.current + 1 }}/{{ stack.images.length }}</span>
      <button
        class="tool-icon"
        aria-label="Draw above"
        title="Draw above"
        @click="align.move(stack, -1)"
      >
        <v-icon
          icon="mdi-arrow-up"
          size="16"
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
          size="16"
        />
      </button>
      <button
        class="tool-icon"
        :aria-label="stack.visible ? 'Hide' : 'Show'"
        :title="stack.visible ? 'Hide' : 'Show'"
        @click="align.setVisible(stack, !stack.visible)"
      >
        <v-icon
          :icon="stack.visible ? 'mdi-eye-outline' : 'mdi-eye-off-outline'"
          size="16"
        />
      </button>
      <button
        :class="['tool-icon', { 'as-on': !stack.locked }]"
        :aria-pressed="!stack.locked"
        aria-label="Adjust this stack"
        :title="stack.locked ? 'Locked. Click to adjust this one (locks the others)' : 'Adjusting this one. Click to lock'"
        @click="align.setLocked(stack, !stack.locked)"
      >
        <v-icon
          :icon="stack.locked ? 'mdi-lock-outline' : 'mdi-lock-open-variant-outline'"
          size="16"
        />
      </button>
      <button
        :class="['tool-icon', { 'as-close--confirm': confirming }]"
        :aria-label="confirming ? 'Click again to close, dropping its edits' : 'Close'"
        :title="confirming ? 'Click again to close, dropping its edits' : 'Close'"
        @click="close"
      >
        <v-icon
          icon="mdi-close"
          size="16"
        />
      </button>
    </header>

    <div
      v-if="image"
      class="tool-row as-current"
    >
      <img
        v-if="image.thumbnail"
        class="as-thumb"
        :src="image.thumbnail"
        alt=""
      />
      <span
        class="as-name"
        :title="image.name"
      >
        {{ image.name }}
      </span>
      <span
        v-if="align.edited(image)"
        class="as-dot"
        title="Moved from where the file has it"
      />
      <button
        :class="['tool-icon', { 'as-on': align.isLinked(image) }]"
        :aria-pressed="align.isLinked(image)"
        :aria-label="`Link ${image.name}`"
        :title="align.isLinked(image) ? 'Linked: moves with the other linked images. Click to unlink' : 'Link: linked images move together'"
        @click="align.setLinked(image, !align.isLinked(image))"
      >
        <v-icon
          :icon="align.isLinked(image) ? 'mdi-link-variant' : 'mdi-link-variant-off'"
          size="16"
        />
      </button>
      <button
        class="tool-icon"
        aria-label="Go to image"
        title="Go to image"
        @click="align.goTo(image)"
      >
        <v-icon
          icon="mdi-crosshairs-gps"
          size="16"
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
            :class="['tool-icon', { 'as-on': align.isLinked(entry) }]"
            :aria-pressed="align.isLinked(entry)"
            :aria-label="`Link ${entry.name}`"
            :title="align.isLinked(entry) ? 'Linked: moves with the other linked images. Click to unlink' : 'Link: linked images move together'"
            @click="align.setLinked(entry, !align.isLinked(entry))"
          >
            <v-icon
              :icon="align.isLinked(entry) ? 'mdi-link-variant' : 'mdi-link-variant-off'"
              size="16"
            />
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

    <div class="tool-row as-footer">
      <v-icon
        class="tool-muted"
        icon="mdi-circle-half-full"
        size="14"
        aria-hidden="true"
      />
      <input
        class="as-opacity"
        type="range"
        min="0"
        max="1"
        step="0.01"
        aria-label="Opacity"
        :value="stack.opacity"
        @input="align.setOpacity(stack, +($event.target as HTMLInputElement).value)"
      />
      <span class="tool-muted as-opacity-value">{{ Math.round(stack.opacity * 100) }}%</span>
      <button
        class="tool-btn"
        :disabled="!image || !align.edited(image)"
        title="Put this image back where the file has it"
        @click="align.revert(stack)"
      >
        Revert
      </button>
      <button
        class="tool-btn"
        :title="`Download ${stack.fileName}, changing only the alignment of moved images`"
        @click="align.exportStack(stack)"
      >
        <v-icon
          icon="mdi-download"
          size="14"
        />
        Export{{ edits ? ` (${edits})` : "" }}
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
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.25rem 0.375rem 0.375rem;
  border: 1px solid var(--tool-line);
  border-radius: 5px;
}

/* the one being adjusted */
.as--unlocked {
  border-color: var(--tool-accent);
  box-shadow: inset 3px 0 0 var(--tool-accent);
}

.as-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

header .as-name {
  font-weight: 600;
}

.tool-icon.as-on {
  color: var(--tool-accent);
}

.as-close--confirm {
  background: #a33a3a;
  color: white;
}

.as-current {
  padding-left: 0.25rem;
}

.as-thumb {
  flex: none;
  width: 2.25rem;
  height: 1.5rem;
  border-radius: 3px;
  background: var(--tool-field);
  object-fit: cover;
}

.as-dot {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--tool-accent);
}

.as-picker {
  border-top: 1px solid var(--tool-line);
  padding-top: 0.25rem;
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
}

.as-choice {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.125rem 0.25rem;
  border-radius: 3px;
  color: white;
  text-align: left;
}

.as-choice:hover {
  background: var(--tool-hover);
}

.as-choice--current {
  background: color-mix(in srgb, var(--tool-accent) 25%, transparent);
}

.as-more {
  margin: 0.25rem 0 0;
}

.as-footer {
  padding-left: 0.25rem;
}

.as-opacity {
  flex: 1;
}

.as-opacity-value {
  width: 2.5rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>

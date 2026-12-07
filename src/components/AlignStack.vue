<template>
  <section
    :class="['align-stack', { unlocked: !stack.locked }]"
    :aria-label="stack.name"
  >
    <header class="align-stack__row">
      <button
        :aria-expanded="open"
        :disabled="stack.images.length < 2"
        :aria-label="open ? 'Hide images' : 'Pick an image'"
        @click="open = !open"
      >
        <v-icon
          :icon="open ? 'mdi-chevron-down' : 'mdi-chevron-right'"
          size="16"
        />
      </button>
      <span
        class="align-stack__name"
        :title="stack.fileName"
      >
        {{ stack.name }}
      </span>
      <button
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
        :aria-pressed="stack.locked"
        :title="stack.locked ? 'Locked. Unlock to move it (locks the others)' : 'Unlocked: this one moves'"
        @click="align.setLocked(stack, !stack.locked)"
      >
        <v-icon
          :icon="stack.locked ? 'mdi-lock-outline' : 'mdi-lock-open-variant-outline'"
          size="16"
        />
      </button>
      <button
        :aria-label="confirming ? 'Click again to close, dropping its edits' : 'Close'"
        :title="confirming ? 'Click again to close, dropping its edits' : 'Close'"
        @click="close"
      >
        <v-icon
          :icon="confirming ? 'mdi-alert' : 'mdi-close'"
          size="16"
        />
      </button>
    </header>

    <div
      v-if="image"
      class="align-stack__row"
    >
      <span class="align-stack__name">{{ image.name }}{{ align.edited(image) ? " (edited)" : "" }}</span>
      <span>{{ stack.current + 1 }}/{{ stack.images.length }}</span>
      <button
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

    <input
      v-if="open && stack.images.length > 8"
      v-model="filter"
      type="search"
      placeholder="Filter images"
      aria-label="Filter images"
      @keydown.stop
    />
    <ul
      v-if="open"
      class="align-stack__list"
    >
      <li
        v-for="{ entry, i } in choices"
        :key="i"
      >
        <button
          :aria-current="i === stack.current"
          :class="{ current: i === stack.current }"
          @click="align.select(stack, i)"
        >
          <img
            v-if="entry.thumbnail"
            :src="entry.thumbnail"
            alt=""
            loading="lazy"
          />
          {{ entry.name }}{{ align.edited(entry) ? " •" : "" }}
        </button>
      </li>
    </ul>

    <p v-if="open && hidden">{{ hidden }} more: filter to find them</p>
    <div class="align-stack__row">
      <label class="align-stack__opacity">
        Opacity {{ stack.opacity.toFixed(2) }}
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="stack.opacity"
          @input="align.setOpacity(stack, +($event.target as HTMLInputElement).value)"
        />
      </label>
      <button
        :disabled="!image || !align.edited(image)"
        title="Put this image back where the file had it"
        @click="align.revert(stack)"
      >
        Revert
      </button>
      <button
        :title="`Download ${stack.fileName}, changing only the alignment of edited images`"
        @click="align.exportStack(stack)"
      >
        Export{{ edits ? ` (${edits})` : "" }}
      </button>
    </div>
    <p
      v-if="sessionOnly"
      class="wtml-warning"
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
.align-stack {
  padding: 0.25rem 0.5rem;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
}

.align-stack.unlocked {
  border-color: #ffd180;
}

.align-stack__row {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.align-stack__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.align-stack__list {
  max-height: 12rem;
  overflow-y: auto;
  list-style: none;
  padding: 0;
}

.align-stack__list button {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  text-align: left;
}

.align-stack__list button.current {
  background-color: rgba(255, 255, 255, 0.2);
}

.align-stack__list img {
  width: 32px;
  height: 20px;
  object-fit: cover;
}

.align-stack__opacity {
  display: flex;
  flex: 1;
  gap: 0.25rem;
}
</style>

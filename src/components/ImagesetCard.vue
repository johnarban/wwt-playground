<template>
  <!-- One gallery card: thumbnail + full name. Selected = outline in --highlight-color. -->
  <div
    :class="['ic', { selected }]"
    tabindex="0"
    role="button"
    :aria-label="item.get_name()"
    :aria-pressed="selected"
    @click="emit('select', 'click')"
    @dblclick="emit('select', 'dblclick')"
    @keydown.enter="emit('select', 'keyup')"
    @mouseenter="(e) => emit('preview', e.currentTarget as HTMLElement)"
    @mouseleave="emit('preview', null)"
    @focus="(e) => emit('preview', e.currentTarget as HTMLElement)"
    @blur="emit('preview', null)"
  >
    <img
      :src="item.get_thumbnailUrl() || defaultThumbnail"
      alt=""
      loading="lazy"
    >
    <span class="ic-name">{{ item.get_name() }}</span>
    <v-icon
      v-if="item instanceof Folder"
      class="ic-folder"
      icon="mdi-folder-outline"
      size="14"
    />
  </div>
</template>

<script setup lang="ts">
import { Folder } from "@wwtelescope/engine";
import type { Thumbnail } from "@wwtelescope/engine-types";
import type { ItemSelectionType } from "@cosmicds/vue-toolkit";

withDefaults(defineProps<{ item: Thumbnail; selected?: boolean; defaultThumbnail?: string }>(), {
  selected: false,
  defaultThumbnail: "https://web.wwtassets.org/engine/assets/thumb_star.jpg",
});
const emit = defineEmits<{
  select: [type: ItemSelectionType];
  // the card element on hover/focus, null when it ends (FolderView shows one shared tooltip)
  preview: [el: HTMLElement | null];
}>();
</script>

<style scoped lang="less">
.ic {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 3px 3px 5px;
  color: var(--text-color, var(--ui-text));
  background: var(--thumbnail-color, var(--ui-field));
  border: 1px solid var(--ui-line);
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
  pointer-events: auto;
  font-size: var(--ui-fs-sm);
  transition: border-color 120ms ease-out, background 120ms ease-out;

  img {
    width: 100%;
    aspect-ratio: 12 / 5;
    max-width: 100%;
    object-fit: cover;
    border-radius: 2px;
    display: block;
  }

  &:hover {
    border-color: rgba(255, 255, 255, 0.35);
    background: var(--ui-hover);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: 1px;
  }

  &.selected {
    border-color: var(--highlight-color, var(--ui-selected));
    box-shadow: inset 0 0 0 1px var(--highlight-color, var(--ui-selected));
  }
}

.ic-name {
  padding-inline: 2px;
  /* at most 2 lines; the full name is in the tooltip */
  overflow-wrap: anywhere;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.ic-folder {
  position: absolute;
  top: 6px;
  right: 6px;
  color: var(--ui-text);
}

@media (prefers-reduced-motion: reduce) {
  .ic {
    transition: none;
  }
}
</style>

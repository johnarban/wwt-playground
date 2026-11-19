<template>
  <nav
    v-if="items !== null"
    class="fv-root"
    :style="cssVars"
    aria-label="Folder View"
  >
    <div
      class="fv-header-container"
    >
      <slot
        name="header"
        :expanded="expanded"
        :toggle-expanded="toggleExpanded"
      />
    </div>
    <div
      v-show="expanded"
      :class="['fv-content', `fv-${layout}`]"
    >
      <div
        v-for="item of shownItems"
        :key="keyOf(item)"
        class="fv-item"
      >
        <slot
          name="item"
          :item="item"
          :last-selected-item="lastSelectedItem"
          :select-item="selectItem"
        >
          <ImagesetCard
            :item="item"
            :selected="isSelected(item)"
            :default-thumbnail="defaultThumbnail"
            @select="(type) => selectItem(item, type)"
            @preview="(el) => onHover(item, el)"
          />
        </slot>
      </div>
    </div>
    <!-- one shared tooltip (not one per item: there can be thousands) -->
    <v-tooltip
      :model-value="hover !== null"
      :activator="hover?.el"
      location="bottom"
      max-width="360"
      content-class="ui-tooltip"
    >
      <template v-if="hover">
        <div class="fv-tooltip-name">{{ hover.item.get_name() }}</div>
        <div v-if="imagesetName(hover.item) && imagesetName(hover.item) !== hover.item.get_name()">
          Imageset: {{ imagesetName(hover.item) }}
        </div>
        <div
          v-if="hover.item instanceof Place && hover.item.htmlDescription"
          class="fv-tooltip-description"
        >
          {{ hover.item.htmlDescription }}
        </div>
      </template>
    </v-tooltip>
    <div
      v-if="loading"
      class="fv-loading"
    >
      <v-progress-circular
        indeterminate
        size="14"
        width="2"
      />
      <span>Loading folder contents. Please wait...</span>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch, type Ref } from "vue";
import { VProgressCircular } from "vuetify/components";
import { Folder, FolderUp, Imageset, Place } from "@wwtelescope/engine";
import { Thumbnail } from "@wwtelescope/engine-types";
import type { FolderViewProps, ItemSelectionType } from "@cosmicds/vue-toolkit";
import { engineStore } from "@wwtelescope/engine-pinia";
import ImagesetCard from "./ImagesetCard.vue";


const items: Ref<Thumbnail[] | null> = ref<Thumbnail[]>([]);
const lastSelectedItem: Ref<Thumbnail | null> = ref(null);
// filter is applied live (and inside subfolders); the up arrow is always kept
const shownItems = computed(() => items.value?.filter((item) => item instanceof FolderUp || !props.filter || props.filter(item)) ?? null);


// flatten: show every place in the tree (child folders loaded too) as one list
// selected: highlight these items (multi-select) instead of only the last one clicked
// layout: "strip" scrolls sideways in `rows` rows; "grid" wraps and scrolls down
const props = withDefaults(defineProps<Omit<FolderViewProps, "orientation"> & {
  flatten?: boolean;
  selected?: Thumbnail[];
  layout?: "strip" | "grid";
  rows?: number;
}>(), {
  layout: "strip",
  rows: 1,
  gap: "5px",
  highlightColor: "#1671e0",
  thumbnailColor: "white",
  backgroundColor: "black",
  textColor: "white",
  startExpanded: true,
  selectFirst: true,
  lazy: true,
  flatten: false,
  defaultThumbnail: "https://web.wwtassets.org/engine/assets/thumb_star.jpg",
});

if (!(props.rootFolder || props.rootUrl)) {
  throw new Error("Either one of rootFolder or rootUrl must be specified!");
}

const store = engineStore();
const folder = ref<Folder | null>(null);
let currentFolder: Folder | null = null;
const loading = ref(false);

if (props.rootFolder != null) {
  folder.value = props.rootFolder; 
} else if (props.rootUrl != null) {
  const url = props.rootUrl;
  store.waitForReady().then(() => {
    loading.value = true;
    store.loadImageCollection({ url, loadChildFolders: !props.lazy })
      .then(loadedFolder => {
        folder.value = loadedFolder;
        loading.value = false;
      });
  });
}

const emit = defineEmits<{
  (event: "select", data: { item: Thumbnail, type: ItemSelectionType }): void;
  (event: "items", items: Thumbnail[]): void;
}>();

const expanded = ref(props.startExpanded);
function toggleExpanded() {
  expanded.value = !expanded.value;
}

// Every non-folder item under `folder`, loading child folders that have a Url (each Url once).
async function allItems(folder: Folder, visited: Set<string>): Promise<Thumbnail[]> {
  const lists = await Promise.all((folder.get_children() ?? []).map(async (child) => {
    if (!(child instanceof Folder)) return child instanceof FolderUp ? [] : [child];
    const url = child.get_url();
    if (!url) return allItems(child, visited);
    if (visited.has(url)) return [];
    visited.add(url);
    return allItems(await store.loadImageCollection({ url, loadChildFolders: false }), visited);
  }));
  return ([] as Thumbnail[]).concat(...lists); // not .flat(): lib is ES2017 (legacy build)
}

// Dedup on get_url. A Place's own Url is usually empty, so use its imageset's.
function itemUrl(item: Thumbnail): string {
  const imageset = item instanceof Place ? (item.get_studyImageset() ?? item.get_backgroundImageset()) : null;
  const ownUrl = item instanceof Folder || item instanceof Imageset ? item.get_url() : ""; // Thumbnail's type has no get_url
  return imageset?.get_url() || ownUrl || item.get_name();
}

// stable per-object keys, so filtering removes items instead of re-patching every one by index
const ids = new WeakMap<Thumbnail, number>();
let nextId = 0;
function keyOf(item: Thumbnail): number {
  if (!ids.has(item)) ids.set(item, nextId++);
  return ids.get(item)!;
}

// the shared tooltip: opens after a short hover on an item
const hover = shallowRef<{ item: Thumbnail; el: HTMLElement } | null>(null);
let hoverTimer: number | undefined;
function onHover(item: Thumbnail, el: HTMLElement | null) {
  clearTimeout(hoverTimer);
  if (!el) {
    hover.value = null;
    return;
  }
  hoverTimer = window.setTimeout(() => (hover.value = { item, el }), 400);
}

function isSelected(item: Thumbnail): boolean {
  return props.selected ? props.selected.includes(item) : lastSelectedItem.value === item;
}

function imagesetName(item: Thumbnail): string | undefined {
  return item instanceof Place ? (item.get_studyImageset() ?? item.get_backgroundImageset())?.get_name() : undefined;
}

async function flattenFolder(folder: Folder): Promise<Thumbnail[]> {
  const seen = new Set<string>();
  return (await allItems(folder, new Set([folder.get_url()]))).filter((item) => {
    const url = itemUrl(item);
    if (seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

async function updateFolder(folder: Folder) {
  if (props.flatten) loading.value = true;
  items.value = props.flatten ? await flattenFolder(folder) : (folder.get_children() ?? []);
  loading.value = false;
  emit("items", items.value);
  currentFolder = folder;
  const firstItem = shownItems.value?.find((item) => (!(item instanceof Folder) || (item instanceof FolderUp)));
  if (props.selectFirst && firstItem) {
    selectItem(firstItem, "folder");
  }
}

function folderItems(folder: Folder, includeUp=true): Thumbnail[] {
  const items = [] as Thumbnail[];
  if (includeUp) {
    const up = new FolderUp();
    if (currentFolder) {
      up.parent = currentFolder;
    }
    items.push(up);
  }
  const children = (folder.get_children() ?? []).filter((item) => (!(item instanceof FolderUp)));
  return items.concat(children);
}

function selectItem(item: Thumbnail, type: ItemSelectionType) {
  lastSelectedItem.value = item;
  if (item instanceof Folder) {
    // inline folders (no Url) already have their children; only fetch folders that point elsewhere
    if (props.lazy && item.get_url()) {
      loading.value = true;
      store.loadImageCollection({
        url: item.get_url(),
        loadChildFolders: !props.lazy,
      }).then(loadedFolder => {
        items.value = folderItems(loadedFolder);
        currentFolder = loadedFolder;
        loading.value = false;
      });
    } else {
      items.value = folderItems(item);
      currentFolder = item;
    }
  } else if (item instanceof FolderUp) {
    currentFolder = item.parent;
    items.value = folderItems(item.parent, item.parent != folder.value);
  }

  emit("select", { item, type });
}

onMounted(() => {
  if (folder.value) {
    updateFolder(folder.value);
  }
});

watch(() => props.rootFolder, (propFolder: Folder | undefined) => {
  if (propFolder != undefined) {
    folder.value = propFolder;
  }
});

watch(() => props.rootUrl, async (url: string | undefined) => {
  if (url != undefined) {
    folder.value = await store.loadImageCollection({ url, loadChildFolders: false });
  }
});

watch(folder, (newFolder: Folder | null) => {
  if (newFolder != null) {
    updateFolder(newFolder);
  }
});

const cssVars = computed(() => ({
  "--rows": props.rows,
  "--background-color": props.backgroundColor,
  "--thumbnail-color": props.thumbnailColor,
  "--highlight-color": props.highlightColor,
  "--text-color": props.textColor,
  "--gap": props.gap,
}));
</script>

<style scoped lang="less">
/* card layout container: strip (rows, sideways) or grid (wraps, scrolls down); cards are ImagesetCard */
.fv-root {
  width: auto;
  height: 100%;
  overflow: auto;
  background: var(--background-color);
  padding: 6px 8px 8px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.25) transparent;

  &::-webkit-scrollbar {
    height: 6px;
    width: 6px;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.25);
    border-radius: 3px;
  }
}

.fv-header-container {
  pointer-events: auto;
  user-select: none;
}

.fv-content {
  --card-width: ~"min(116px, 22vw)";
  display: grid;
  gap: var(--gap);
}

/* sideways, in --rows rows (cards in a row share the tallest height) */
.fv-strip {
  grid-auto-flow: column;
  grid-template-rows: repeat(var(--rows), auto);
  grid-auto-columns: var(--card-width);
}

/* wraps to the panel width, scrolls down */
.fv-grid {
  grid-template-columns: repeat(auto-fill, minmax(var(--card-width), 1fr));
}

/* thousands of cards: skip rendering the ones scrolled out of view */
.fv-item {
  display: flex;
  content-visibility: auto;
  contain-intrinsic-size: auto 116px auto 96px;
}



.fv-tooltip-name {
  font-weight: 600;
}

.fv-tooltip-description {
  margin-top: 4px;
  color: var(--ui-muted, #aaa);
}


.fv-loading {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  color: var(--ui-text, #fff);
  background: var(--ui-panel, #000c);
  border: 1px solid var(--ui-line, #444);
  border-radius: var(--ui-radius-sm, 4px);
  font-size: var(--ui-fs-sm, 0.6875rem);
}

</style>

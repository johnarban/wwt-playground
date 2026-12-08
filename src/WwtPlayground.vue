<template>
  <v-app
    id="app"
    :style="cssVars"
    :class="[smallSize ? 'app-is-small' : '', sidePanel ? 'app-side-panel' : '']"
  >
    <div id="main-content">
      <WorldWideTelescope :wwt-namespace="wwtNamespace"></WorldWideTelescope>
      <wwt-loader v-model="isLoading" />
      <!-- A marker at every source; hover for a preview, click to select.
           Off = the wrapper is display: none (out of layout) and tracking is paused (no per-frame work). -->
      <div
        v-show="markersOn"
        class="sky-markers"
      >
      <WWTTrackedContent
        v-for="place in allPlaces"
        :key="placeKey(place)"
        :place="place"
        :label="place.get_name()"
      >
        <div
          :class="['sky-marker', { selected: activeKeys.has(placeKey(place)) }]"
          :data-key="placeKey(place)"
          role="button"
          tabindex="-1"
          :aria-label="place.get_name()"
          @click="toggleSelect(place, false)"
          @keydown.enter="toggleSelect(place, false)"
        >
          <div class="sky-preview">
            <img
              :src="place.get_thumbnailUrl()"
              alt=""
              loading="lazy"
            >
            <div>{{ place.get_name() }}</div>
          </div>
        </div>
      </WWTTrackedContent>
      </div>

      <!-- This contains the splash screen content -->
      <SplashScreen
        v-model="showSplashScreen"
        :color="accentColor"
        :highlight-color="accentColor2"
        fullscreen-on-small
        :disabled="!ready"
      >
        <div class="splash-content">
          <p>Welcome to the</p>
          <p class="highlight">WWT Playground</p>
        </div>
      </SplashScreen>

      <!-- This block contains the elements (e.g. icon buttons displayed at/near the top of the screen -->
      <!-- Overlay: everything that sits on top of the WWT canvas. -->
      <div
        v-show="!showSplashScreen"
        id="wwt-overlay"
      >
        <div
          id="top-content"
          ref="topContent"
        >
          <!-- Gallery: search and the view filter apply to every WTML below -->
          <section
            v-show="mode === 'lists'"
            class="ui-panel gallery-panel"
            aria-label="Imagesets"
          >
            <header class="ui-panel-header">
              <span class="ui-label">Imagesets</span>
              <div class="ui-search">
                <v-icon
                  icon="mdi-magnify"
                  size="15"
                />
                <input
                  id="imageset-search"
                  v-model="searchInput"
                  class="ui-input"
                  type="search"
                  placeholder="Search names and descriptions"
                  aria-label="Search imagesets"
                  @keydown.stop
                >
              </div>
              <label class="ui-toggle">
                <input
                  id="only-in-view"
                  v-model="spatialFilter"
                  type="checkbox"
                >
                <span
                  class="ui-toggle-track"
                  aria-hidden="true"
                />
                Only in view
              </label>
              <button
                class="ui-btn"
                :disabled="!addableInView.length"
                :title="inViewHint || 'Add every image with a marker on screen'"
                @click="addAllInView"
              >
                <v-icon
                  icon="mdi-plus-box-multiple-outline"
                  size="15"
                />
                {{ addInViewLabel }}
              </button>
              <div class="gallery-layout">
                <div
                  v-if="galleryLayout === 'strip'"
                  class="ui-segmented"
                  role="group"
                  aria-label="Rows"
                >
                  <button
                    v-for="n in [1, 2, 3]"
                    :key="n"
                    :aria-pressed="galleryRows === n"
                    :title="`${n} row${n > 1 ? 's' : ''}`"
                    @click="galleryRows = n"
                  >
                    {{ n }}
                  </button>
                </div>
                <div
                  class="ui-segmented"
                  role="group"
                  aria-label="Layout"
                >
                  <button
                    :aria-pressed="galleryLayout === 'strip'"
                    title="Strip"
                    @click="galleryLayout = 'strip'"
                  >
                    <v-icon
                      icon="mdi-view-column-outline"
                      size="15"
                    />
                  </button>
                  <button
                    :aria-pressed="galleryLayout === 'grid'"
                    title="Grid"
                    @click="galleryLayout = 'grid'"
                  >
                    <v-icon
                      icon="mdi-view-grid-outline"
                      size="15"
                    />
                  </button>
                </div>
              </div>
            </header>
            <div
              v-for="wtml in wtmlUrls"
              :key="wtml"
              class="folder-viewer"
            >
              <div class="folder-viewer-label">
                <span>{{ wtmlLabel(wtml) }}</span>
                <span class="ui-muted">{{ wtmlCount(wtml) }}</span>
              </div>
              <FolderView
                :root-url="wtml"
                :layout="galleryLayout"
                :rows="galleryRows"
                background-color="transparent"
                thumbnail-color="var(--ui-field)"
                highlight-color="var(--ui-selected)"
                text-color="var(--ui-text)"
                :filter="searchFilter"
                :lazy="false"
                :selected="gallerySelected"
                :select-first="false"
                flatten
                @select="({ item, type }) => onSelect(item, type)"
                @items="(items) => onItems(wtml, items)"
              />
            </div>
          </section>
        </div>

        <!-- Selection lists: each one builds a WTML. New picks go into the active list. -->
        <div
          v-if="isLists"
          class="selection-stack"
          :style="{ '--gallery-height': `${galleryHeight}px` }"
        >
          <div class="ui-panel selection-toolbar">
            <span class="ui-label">Lists</span>
            <div
              class="ui-segmented"
              role="group"
              aria-label="Mode"
            >
              <button
                :aria-pressed="mode === 'lists'"
                @click="mode = 'lists'"
              >
                Lists
              </button>
              <button
                :aria-pressed="mode === 'align'"
                @click="mode = 'align'"
              >
                Align
              </button>
            </div>
            <span
              v-if="loadError"
              class="load-error"
              role="alert"
            >{{ loadError }}</span>
            <button
              class="ui-btn"
              @click="newList()"
            >
              <v-icon
                icon="mdi-playlist-plus"
                size="15"
              />
              New list
            </button>
            <button
              class="ui-btn"
              title="Load a WTML file into a new list"
              @click="wtmlFileInput?.click()"
            >
              <v-icon
                icon="mdi-folder-open-outline"
                size="15"
              />
              Load WTML
            </button>
            <input
              ref="wtmlFileInput"
              type="file"
              accept=".wtml,.xml"
              aria-label="WTML file"
              hidden
              @change="onWtmlFile"
            >
            <!-- collapsed lists: one small chip each; click to open -->
            <div
              v-if="collapsedLists.length"
              class="list-chips"
            >
              <button
                v-for="list in collapsedLists"
                :key="list.id"
                :class="['list-chip', { 'is-active': list.id === activeId }]"
                :title="`Open ${list.name || 'Untitled'}${list.id === activeId ? ' (adding here)' : ''}`"
                @click="list.open = true"
              >
                <span class="list-chip-name">{{ list.name || "Untitled" }}</span>
                <span class="ui-muted">{{ list.places.length }}</span>
              </button>
            </div>
          </div>
          <SelectionList
            v-for="list in openLists"
            :key="list.id"
            v-model="list.places"
            v-model:name="list.name"
            v-model:open="list.open"
            :active="list.id === activeId"
            :visible="visible"
            :in-view="selectedInView"
            @activate="activeId = list.id"
            @toggle-visible="(place) => setVisible(place, !visible[placeKey(place)])"
            @go-to="(place, instant) => goTo(place, instant)"
            @remove="(place) => (list.places = list.places.filter((p) => p !== place))"
            @clear="list.places = []"
            @delete="deleteList(list.id)"
            @set-all-visible="(show) => list.places.forEach((place) => setVisible(place, show))"
          />
        </div>

        <!-- Align: each loaded WTML is a stack with one image on the sky; the unlocked stack can be adjusted. -->
        <div
          v-else
          class="selection-stack"
        >
          <div class="ui-panel selection-toolbar">
            <span class="ui-label">Align</span>
            <span
              v-if="align.error.value"
              class="load-error"
              role="alert"
            >{{ align.error.value }}</span>
            <div
              class="ui-segmented"
              role="group"
              aria-label="Mode"
            >
              <button
                :aria-pressed="mode === 'lists'"
                @click="mode = 'lists'"
              >
                Lists
              </button>
              <button
                :aria-pressed="mode === 'align'"
                @click="mode = 'align'"
              >
                Align
              </button>
            </div>
            <button
              class="ui-btn"
              title="Load a WTML file into a new stack"
              @click="alignFileInput?.click()"
            >
              <v-icon
                icon="mdi-folder-open-outline"
                size="15"
              />
              Load WTML
            </button>
            <input
              ref="alignFileInput"
              type="file"
              accept=".wtml,.xml"
              aria-label="WTML file"
              multiple
              hidden
              @change="onAlignFiles"
            >
          </div>
          <AlignStack
            v-for="stack in align.stacks.value"
            :key="stack.id"
            :stack="stack"
            @select="(i) => align.select(stack, i)"
            @delta="(key, value) => align.setDelta(stack, key, value)"
            @opacity="(value) => align.setOpacity(stack, value)"
            @visible="(show) => align.setVisible(stack, show)"
            @lock="(locked) => align.setLocked(stack, locked)"
            @move="(delta) => align.move(stack, delta)"
            @go-to="(image) => align.goTo(image)"
            @reset="align.reset(stack)"
            @export="align.exportStack(stack)"
            @close="align.remove(stack)"
          />
        </div>

        <!-- Bottom row: project / funder logos. -->
        <div id="bottom-content">
          <div class="left-stack">
          <FaderPanel
            v-if="mode === 'lists' && selected.length"
            :places="fadeable"
            :opacity="opacity"
            @set-opacity="setOpacity"
          />
          <section
            class="ui-panel sky-panel"
            aria-label="Sky"
          >
            <SimbadResolver />
            <div class="markers-row">
            <label class="ui-toggle">
              <input
                id="show-markers"
                v-model="showMarkers"
                type="checkbox"
              >
              <span
                class="ui-toggle-track"
                aria-hidden="true"
              />
              Markers
            </label>
            <label
              class="ui-inline-field"
              for="marker-max-fov"
            >
              at fov ≤
              <input
                id="marker-max-fov"
                v-model.number="markerMaxFov"
                class="ui-input ui-input--num"
                type="number"
                min="0"
                step="1"
                @keydown.stop
              >
              °
            </label>
            <span
              v-if="markersWaiting"
              class="ui-muted"
            >zoom in to show</span>
            </div>
          </section>
          </div>
          <div
            id="body-logos"
            :class="{ 'small-logos': smallSize }"
          >
            <CreditLogos
              :default-logos="['cosmicds', 'wwt']"
              :logo-size="smallSize ? '1em' : '2.5em'"
              :extra-logos="[
                {
                  alt: 'Windowpane Production.',
                  href: 'https://johnarban.github.io',
                  src: 'windowpane.png',
                } as never,
              ]"
            />
          </div>
        </div>
      </div>
    </div>
    <!-- Degrade gracefully if WebGL2 is unavailable. -->
    <WebGlTest @webgl2-disabled="webglDisabled = true" />

    <!--
    This contains the informational content that is displayed when the book icon is clicked.
    It's an in-flow flex sibling of #main-content, so opening it shrinks the WWT view
    (from the side normally, from the bottom on small screens) instead of covering it.
  -->
    <!-- #drawer is providing the positioning in the flex-layout -->
    <div
      v-show="!showSplashScreen"
      id="drawer"
      :class="[sidePanel ? 'info-side' : 'info-bottom', showInfoSheet ? 'drawer-open' : 'drawer-closed']"
    >
      <tabbed-sheet
        v-show="showInfoSheet"
        id="side-panel-sheet"
        v-focus-toggle="showInfoSheet"
        align-tabs="start"
        @close="showInfoSheet = false"
      >
        <tab-page title="Information">
          <p>The WWT Playground — a clean, reusable starting point for WorldWideTelescope based projects.</p>
          <p>This is built with Vue 3, Vuetify 3 on Vite 7 with TS 6. Hass LESS for styling</p>
        </tab-page>

        <tab-page title="User Guide" value="user-guide">
          <user-guide />
        </tab-page>
      </tabbed-sheet>
    </div>
  </v-app>
</template>

<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-unused-vars */
import { ref, reactive, computed, onMounted, nextTick, watch, shallowRef, markRaw, type Ref } from "vue";
import { useDisplay } from "vuetify";
import { watchThrottled, watchDebounced, useLocalStorage, useElementSize } from "@vueuse/core";

/* WWT imports */
import { GotoRADecZoomParams, engineStore } from "@wwtelescope/engine-pinia";
import {
  BackgroundImageset,
  skyBackgroundImagesets,
  supportsTouchscreen,
  blurActiveElement,
  useWWTKeyboardControls,
  useFullscreen,
  WWTEngineStore,
  CreditLogos,
  IconButton,
  type ItemSelectionType,
} from "@cosmicds/vue-toolkit";
import { D2R, R2D, H2D, R2H, H2R, D2H } from "@wwtelescope/astro";
import { AstroCalc, WWTControl, SpaceTimeController, Settings, Place, ImageSetLayer } from "@wwtelescope/engine";
import { SolarSystemObjects, type Thumbnail } from "@wwtelescope/engine-types";

import FolderView from "./components/FolderView.vue";
import SelectionList from "./components/SelectionList.vue";
import SimbadResolver from "./components/SimbadResolver.vue";
import FaderPanel from "./components/FaderPanel.vue";
import AlignStack from "./components/AlignStack.vue";
import { useAlignStacks } from "./composables/useAlignStacks";
import { useLayerOrdering } from "./composables/useLayerOrdering";
import WWTTrackedContent from "./components/WWTTrackedContent.vue";
import { useTrackedElements } from "./composables/useTrackedElements";
import { imagesetFor, placeKey, placeCenter, angularDistance, toWtml } from "./utils/places";
import { watchWwtContainerSize } from "./utils/wwtContainerSize.ts";
// watchWwtContainerSize('.wwtelescope-component', '#main-content');

type CameraParams = Omit<GotoRADecZoomParams, "instant">;
export interface WwtPlaygroundProps {
  wwtNamespace?: string;
  initialCameraParams?: CameraParams;
}

const { smAndDown } = useDisplay();

const props = withDefaults(defineProps<WwtPlaygroundProps>(), {
  wwtNamespace: "wwt-playground",
  initialCameraParams: () => {
    const galacticCenter = AstroCalc.galacticToJ2000(0, 0);
    return {
      raRad: galacticCenter.RA * H2R,
      decRad: galacticCenter.dec * D2R,
      zoomDeg: 360,
    };
  },
});

const store = engineStore();
useWWTKeyboardControls(store);
// the tracked-elements singleton is owned here, so markers coming and going don't tear it down
const trackedElements = useTrackedElements(store);

/* URL params: ?kiosk=true hides outbound links; ?splash=false skips the splash. */
const searchParams = new URLSearchParams(window.location.search);
const kiosk = searchParams.get("kiosk")?.toLowerCase() === "true";
if (kiosk) {
  document.body.classList.add("kiosk");
}
const fullscreen = useFullscreen();

/* Device / screen characteristics */
const touchscreen = supportsTouchscreen();
const { width: viewportWidth, height: viewportHeight } = useDisplay();
const smallSize = computed(() => smAndDown.value);
const isVertical = computed(() => viewportHeight.value > viewportWidth.value);
const isLandscape = computed(() => viewportWidth.value > viewportHeight.value * 1.25);
// show side panel if clearly landscape, or a large screen must be just not portrait (it can be barely landscape).
// if we're even close to vertical on a small screen, push up instead of from the side.
const sidePanel = computed(() => isLandscape.value || (!smallSize.value && !isVertical.value));

const webglDisabled = ref(false);
const showSplashScreen = ref(true);
const backgroundImagesets = reactive<BackgroundImageset[]>([]);
const showInfoSheet = ref(false);
const layersLoaded = ref(false);
const positionSet = ref(false);
const accentColor = ref("#306C9F");
const accentColor2 = ref("#FC9954");
const buttonColor = ref("#ffffff");

// Lists: pick images from the gallery and export them. Align: load WTML files and adjust their images.
const mode = useLocalStorage<"lists" | "align">("wwt-playground:mode", "align");
const isLists = computed(() => mode.value === "lists");
const align = useAlignStacks();
const alignFileInput = ref<HTMLInputElement>();
async function onAlignFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = ""; // so the same file can be loaded again
  for (const file of files) await align.load(file);
}

const wtmlUrls = ref<string[]>([]);

wtmlUrls.value = [
  "./all_studies.wtml",
];

onMounted(() => {
  // Boilerplate to disable WWT and let the WebGlTest warning show if WebGL2 is not supported.
  if (webglDisabled.value) {
    showSplashScreen.value = false;
    // @ts-expect-error `canvas` is defined
    WWTControl.singleton.canvas.setAttribute("hidden", "true");
    WWTControl.singleton.renderOneFrame = function () {};
    return;
  }

  store.waitForReady().then(async () => {
    skyBackgroundImagesets.forEach((iset) => backgroundImagesets.push(iset));
    // store.setBackgroundImageByName("SDSS");
    store
      .gotoRADecZoom({
        ...props.initialCameraParams,
        instant: true,
      })
      .then(() => (positionSet.value = true));
    // If there are layers to set up, do that here!
    layersLoaded.value = true;
    restoreLists();
  });
});

// FolderView already loaded the WTML into the engine, so its places' imagesets are registered.
// Folders (and FolderUp) are handled inside FolderView; we only act on places.
// Search: keep places whose name, description, or imageset name contains the word. Folders always show.
// Spatial: keep places whose imageset center is within fov/2 + 0.5 deg of the view center (fov = zoomDeg / 6).
// the filter runs over thousands of items, so apply the typed text after a short pause
const searchInput = ref("");
const search = ref("");
let searchTimer: number | undefined;
watch(searchInput, (text) => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => (search.value = text ?? ""), 250);
});
const spatialFilter = ref(false);

// gallery layout (remembered per browser): a sideways strip of 1-3 rows, or a wrapping grid
const galleryLayout = useLocalStorage<"strip" | "grid">("wwt-playground:gallery-layout", "strip");
const galleryRows = useLocalStorage("wwt-playground:gallery-rows", 1);

// the search word: name, description, or imageset name
const matchesSearch = computed(() => {
  const word = search.value.trim().toLowerCase();
  return (place: Place) =>
    !word || `${place.get_name()} ${place.htmlDescription} ${imagesetFor(place)?.get_name() ?? ""}`.toLowerCase().includes(word);
});

// gallery filter: search word, plus "Only in view" = the places whose markers are shown. Folders always show.
const searchFilter = computed(() => {
  const matches = matchesSearch.value;
  const inView = spatialFilter.value ? new Set(shownMarkerPlaces.value) : null;
  return (item: Thumbnail) => !(item instanceof Place) || (matches(item) && (!inView || inView.has(item)));
});

/* All places from every folder view (deduped), for the sky markers. */
const placesByWtml = shallowRef<Record<string, Place[]>>({});
function onItems(wtml: string, items: Thumbnail[]) {
  placesByWtml.value = { ...placesByWtml.value, [wtml]: items.filter((i): i is Place => i instanceof Place) };
}
// gallery labels: "carina_all", "47 images" (or "12 of 47" while filtering)
function wtmlLabel(wtml: string) {
  return wtml.split("/").pop()?.replace(/\.wtml$/, "") ?? wtml;
}
function wtmlCount(wtml: string) {
  const all = placesByWtml.value[wtml];
  if (!all) return "loading…";
  if (spatialFilter.value && inViewHint.value) return inViewHint.value;
  const shown = all.filter(searchFilter.value).length;
  return shown === all.length ? `${all.length} images` : `${shown} of ${all.length}`;
}

const allPlaces = computed(() => {
  const seen = new Set<string>();
  return ([] as Place[]).concat(...Object.values(placesByWtml.value)).filter((p) => {
    const key = placeKey(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
});
const showMarkers = ref(true);
// only when zoomed in (fov = zoomDeg / 6 at most 10 deg): wider views have too many markers
const markerMaxFov = ref(10);
// markers are on but the view is too wide for them
const markersWaiting = computed(() => showMarkers.value && store.zoomDeg / 6 > markerMaxFov.value);
const markersOn = computed(
  () => mode.value === "lists" && showMarkers.value && !showSplashScreen.value && store.zoomDeg / 6 <= markerMaxFov.value,
);

/* "In view" = the places whose markers are on screen right now (the tracked-elements composable shows
   those with display: block). Read after camera moves and active-set changes, at most every 500 ms. */
const shownMarkerPlaces = shallowRef<Place[]>([]);
const placesByKey = computed(() => new Map(allPlaces.value.map((p) => [placeKey(p), p])));
function readShownMarkers() {
  if (!markersOn.value) {
    shownMarkerPlaces.value = [];
    return;
  }
  const shown: Place[] = [];
  for (const el of trackedElements.trackedElements.value) {
    if (el.style.display !== "block") continue;
    const key = el.querySelector<HTMLElement>(".sky-marker")?.dataset.key;
    const place = key ? placesByKey.value.get(key) : undefined;
    if (place) shown.push(place);
  }
  shownMarkerPlaces.value = shown;
}
watchThrottled(
  () => [store.raRad, store.decRad, store.zoomDeg, store.rollRad, markersOn.value, trackedElements.active.value],
  () => nextTick(readShownMarkers), // after the composable has placed the markers for this frame
  { throttle: 500, leading: true, trailing: true },
);

// why there's no in-view list right now (markers off, or zoomed out past the marker limit)
const inViewHint = computed(() => {
  if (!showMarkers.value) return "turn on markers to list what's in view";
  if (store.zoomDeg / 6 > markerMaxFov.value) return `zoom in below ${markerMaxFov.value}° to list what's in view`;
  return "";
});
watch(markersOn, (on) => (trackedElements.paused.value = !on), { immediate: true });

// Only markers near the view are moved each frame. The set is recomputed at most once a second,
// over 1.5x the fov (fov = zoomDeg / 6) so a second of panning stays covered.
watchThrottled(
  () => [store.raRad, store.decRad, store.zoomDeg, markersOn.value, trackedElements.trackedElements.value.length],
  () => {
    if (!markersOn.value) return;
    const ra0 = store.raRad * R2D;
    const dec0 = store.decRad * R2D;
    const maxDist = Math.min((store.zoomDeg / 6) * 1.5, 180) * D2R;
    trackedElements.active.value = new Set(
      trackedElements.trackedElements.value.filter(
        (el) => angularDistance(el.trackedData.ra, el.trackedData.dec, ra0, dec0) <= maxDist,
      ),
    );
  },
  { throttle: 1000, leading: true, trailing: true },
);

/* Selection lists: each one builds a WTML. New picks go into the active list. An image can be in several
   lists but has one layer, so shown/hidden and opacity are per image (shared by its lists).
   Places are markRaw so Vue doesn't proxy the WWT objects; lists match images by placeKey. */
interface ImageList { id: number; name: string; places: Place[]; open: boolean }
const lists = ref<ImageList[]>([]);
const activeId = ref(0);
let nextId = 1;
const activeList = computed(() => lists.value.find((l) => l.id === activeId.value));
const openLists = computed(() => lists.value.filter((l) => l.open));
const collapsedLists = computed(() => lists.value.filter((l) => !l.open));
// the lists panel may grow up to just under the gallery, whose height changes with its layout
const topContent = ref<HTMLElement>();
const { height: galleryHeight } = useElementSize(topContent);
const activeKeys = computed(() => new Set(activeList.value?.places.map(placeKey)));
// the gallery highlights the active list's images (as its own objects)
const gallerySelected = computed(() => allPlaces.value.filter((p) => activeKeys.value.has(placeKey(p))));
// every listed image once, in draw order: the first list's top row is on top
const selected = computed(() => {
  const seen = new Set<string>();
  return ([] as Place[]).concat(...lists.value.map((l) => l.places)).filter((p) => {
    const key = placeKey(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
});
const selectedKeys = computed(() => new Set(selected.value.map(placeKey)));

// a new list goes on top and becomes the active one
function newList(name = `List ${lists.value.length + 1}`, places: Place[] = []) {
  lists.value.unshift({ id: nextId, name, places: places.map((p) => markRaw(p)), open: true });
  activeId.value = nextId++;
  return lists.value[0];
}
function deleteList(id: number) {
  lists.value = lists.value.filter((l) => l.id !== id);
  if (activeId.value === id) activeId.value = lists.value[0]?.id ?? 0;
}

// per image (placeKey): shown/hidden, opacity (0-1), and its layer
const visible = reactive<Record<string, boolean>>({});
const opacity = reactive<Record<string, number>>({});
const layers = new Map<string, ImageSetLayer>();
const loadingLayers = new Set<string>();

// draw order follows the lists: top of the first list is drawn on top
const { setOrderForLayers } = useLayerOrdering();
function applyLayerOrder() {
  const ordered = [...selected.value]
    .reverse()
    .map((p) => layers.get(placeKey(p)))
    .filter((l): l is ImageSetLayer => l !== undefined);
  if (ordered.length) setOrderForLayers(ordered);
}

// one layer per listed image: add the new ones, delete the ones no list has any more
watch(selected, (places) => {
  for (const [key, layer] of layers) {
    if (selectedKeys.value.has(key)) continue;
    store.deleteLayer(layer.id);
    layers.delete(key);
  }
  for (const place of places) {
    const key = placeKey(place);
    const imageset = imagesetFor(place);
    if (layers.has(key) || loadingLayers.has(key) || !imageset) continue;
    loadingLayers.add(key);
    visible[key] ??= true;
    store.addImageSetLayer({ url: imageset.get_url(), mode: "preloaded", name: imageset.get_name(), goto: false })
      .then((layer) => {
        loadingLayers.delete(key);
        if (!selectedKeys.value.has(key)) return store.deleteLayer(layer.id); // removed while loading
        layers.set(key, layer);
        layer.set_enabled(visible[key] && mode.value === "lists");
        layer.set_opacity(opacity[key] ?? 1);
        applyLayerOrder();
      });
  }
  applyLayerOrder();
});

// which listed places have their center on screen (same rule as the markers), every 500 ms at most;
// computed directly (lists are small) so it also works when markers are off
const selectedInView = shallowRef(new Set<string>());
// the fader lists every shown image, on screen or not
const fadeable = computed(() => selected.value.filter((p) => visible[placeKey(p)]));
function readSelectedInView() {
  const canvas = document.querySelector(".wwtelescope-component canvas");
  const w = canvas?.clientWidth ?? 0;
  const h = canvas?.clientHeight ?? 0;
  const ra0 = store.raRad * R2D;
  const dec0 = store.decRad * R2D;
  const keys = new Set<string>();
  try {
    for (const place of selected.value) {
      const { ra, dec } = placeCenter(place);
      if (angularDistance(ra, dec, ra0, dec0) > Math.PI / 2) continue; // far side of the sky
      const { x, y } = store.findScreenPointForRADec({ ra, dec });
      if (x >= 0 && y >= 0 && x <= w && y <= h) keys.add(placeKey(place));
    }
  } catch {
    // not in sky mode (findScreenPointForRADec throws): nothing is "in view"
  }
  selectedInView.value = keys;
}
watchThrottled(() => [store.raRad, store.decRad, store.zoomDeg, store.rollRad, selected.value], readSelectedInView, {
  throttle: 500,
  leading: true,
  trailing: true,
});

// Not store.gotoTarget: it also makes the place's imageset the foreground, which then shows
// even when that image's layer is hidden. Fly to the place's position and its own zoom instead.
function goTo(place: Place, instant = false) {
  const zoomDeg = place.get_zoomLevel() || 6; // a 1 deg view if the WTML has no ZoomLevel
  store.gotoRADecZoom({ raRad: place.get_RA() * H2R, decRad: place.get_dec() * D2R, zoomDeg, instant });
}

function setVisible(place: Place, show: boolean) {
  visible[placeKey(place)] = show;
  layers.get(placeKey(place))?.set_enabled(show);
}

// per-image layer opacity (0-1), set from the fader
function setOpacity(place: Place, value: number) {
  opacity[placeKey(place)] = value;
  layers.get(placeKey(place))?.set_opacity(value);
}

// add to / remove from the active list (making one if there is none);
// fly: go to the place when added (not from the sky markers, which are already in view)
function toggleSelect(place: Place, fly = true) {
  const list = activeList.value ?? newList();
  const key = placeKey(place);
  if (activeKeys.value.has(key)) {
    list.places = list.places.filter((p) => placeKey(p) !== key);
    return;
  }
  list.places = [markRaw(place), ...list.places]; // newest on top
  setVisible(place, true);
  if (fly) goTo(place);
}

/* "Add all in view": the places not in the active list whose markers are shown (and match the search). */
const addableInView = computed(() => {
  const matches = matchesSearch.value;
  return shownMarkerPlaces.value.filter((p) => matches(p) && !activeKeys.value.has(placeKey(p)));
});
const addInViewLabel = computed(() => {
  if (inViewHint.value) return "Add all in view";
  return `Add all in view (${addableInView.value.length})`;
});
function addAllInView() {
  readShownMarkers(); // the markers shown at the click
  const toAdd = addableInView.value;
  if (!toAdd.length) return;
  const list = activeList.value ?? newList();
  toAdd.forEach((place) => setVisible(place, true));
  list.places = [...toAdd.map((p) => markRaw(p)), ...list.places]; // on top, in the gallery's order
}

function onSelect(item: Thumbnail, type: ItemSelectionType) {
  if (!(item instanceof Place)) return;
  // double-click just flies there (its two clicks toggled the selection off and back on)
  if (type === "dblclick") return goTo(item, true);
  toggleSelect(item);
}

/* Load a WTML into a new list. The engine's loader reads blob: URLs as they are, and registers the
   imagesets (so their layers can be made). Only the folder's own places are read, not child folders. */
async function loadWtml(text: string): Promise<{ name: string; places: Place[] }> {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  // checked first: the engine never settles its promise for a file it can't parse
  if (doc.querySelector("parsererror") || !doc.querySelector("Folder")) throw new Error("not a WTML file");
  const url = URL.createObjectURL(new Blob([text], { type: "application/xml" }));
  try {
    const folder = await store.loadImageCollection({ url, loadChildFolders: false });
    const places = (folder.get_children() ?? []).filter((c): c is Place => c instanceof Place);
    if (!places.length) throw new Error("no images in its top folder");
    // the folder's name: the engine's top folder is a proxy whose own name stays empty
    return { name: doc.querySelector("Folder")?.getAttribute("Name") ?? "", places };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const wtmlFileInput = ref<HTMLInputElement>();
const loadError = ref("");
async function onWtmlFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ""; // so the same file can be loaded again
  if (!file) return;
  loadError.value = "";
  try {
    const { name, places } = await loadWtml(await file.text());
    newList(name || file.name.replace(/\.(wtml|xml)$/i, ""), places);
  } catch (err) {
    loadError.value = `${file.name}: ${err instanceof Error ? err.message : "could not load"}`;
  }
}

/* Saved in localStorage: each list as its own WTML (so images from loaded files come back too), and each
   image's shown/opacity state. Restored once WWT is ready; nothing is saved before that. */
interface SavedList { name: string; open: boolean; active: boolean; wtml: string }
const savedLists = useLocalStorage<SavedList[]>("wwt-playground:lists", []);
const savedLayerState = useLocalStorage("wwt-playground:layer-state", {
  visible: {} as Record<string, boolean>,
  opacity: {} as Record<string, number>,
});
const restored = ref(false);

async function restoreLists() {
  Object.assign(visible, savedLayerState.value.visible);
  Object.assign(opacity, savedLayerState.value.opacity);
  const saved = savedLists.value;
  const loaded = await Promise.all(saved.map((s) => (s.wtml ? loadWtml(s.wtml).catch(() => null) : null)));
  lists.value = saved.map((s, i) => ({
    id: nextId++,
    name: s.name,
    open: s.open,
    places: (loaded[i]?.places ?? []).map((p) => markRaw(p)),
  }));
  activeId.value = lists.value[saved.findIndex((s) => s.active)]?.id ?? lists.value[0]?.id ?? 0;
  restored.value = true;
}

watchDebounced(
  () =>
    restored.value &&
    lists.value.map((l) => ({ name: l.name, open: l.open, active: l.id === activeId.value, places: l.places })),
  (state) => {
    if (!state) return;
    savedLists.value = state.map(({ places, ...s }) => ({ ...s, wtml: places.length ? toWtml(s.name, places) : "" }));
  },
  { debounce: 300 },
);

watchDebounced(
  () => restored.value && selected.value.map((p) => placeKey(p)).map((key) => [key, visible[key], opacity[key]] as const),
  (entries) => {
    if (!entries) return;
    const state = { visible: {} as Record<string, boolean>, opacity: {} as Record<string, number> };
    for (const [key, show, fade] of entries) {
      if (show !== undefined) state.visible[key] = show;
      if (fade !== undefined) state.opacity[key] = fade;
    }
    savedLayerState.value = state;
  },
  { debounce: 300 },
);

// one-time: the old single selection (image keys only) becomes a list, once the gallery has loaded
const legacyKey = "wwt-playground:selection";
watch([allPlaces, restored], ([places, done]) => {
  const legacy = localStorage.getItem(legacyKey);
  if (!legacy || !done || !places.length) return;
  localStorage.removeItem(legacyKey);
  const byKey = new Map(places.map((p) => [placeKey(p), p]));
  const entries = (JSON.parse(legacy) as { key: string; visible: boolean; opacity?: number }[]).filter((e) =>
    byKey.has(e.key),
  );
  for (const e of entries) {
    visible[e.key] = e.visible;
    if (e.opacity != null) opacity[e.key] = e.opacity;
  }
  if (entries.length) newList("Comparison", entries.map((e) => byKey.get(e.key)!));
});

// the lists' images only show in Lists mode
watch(mode, (m) => layers.forEach((layer, key) => layer.set_enabled(m === "lists" && visible[key])));

const ready = computed(() => layersLoaded.value && positionSet.value);

/* `isLoading` is a bit redundant here, but it could potentially have independent logic */
const isLoading = computed(() => !ready.value);

/* This lets us inject component data into element CSS */
const cssVars = computed(() => {
  return {
    "--accent-color": accentColor.value,
    "--accent-color-2": accentColor2.value,
  };
});
</script>

<style lang="less">
// #app is a column flex container with two children:
// #main-content and #drawer.
// #main-content contains the WWT display and the overlay content.

html {
  height: 100%;
  margin: 0;
  padding: 0;
  background-color: #000;
  overflow: hidden;

  -ms-overflow-style: none;
  // scrollbar-width: none;
}

body {
  position: fixed;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
}

#app {
  width: 100%;
  height: 100%;
  margin: 0;
  overflow: hidden;
  overscroll-behavior: none;
}

#main-content {
  // containing block for the absolutely positioned WWT host and overlay
  position: relative;
  display: block;
  // shrinkable with no min-size floor, so an open drawer takes its share of the space
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

/* The WWT host is out of flow so its measured size does not affect #main-content. */
// by using inset: 0, .wwttelescope-component fills #main-content and automatically resizes with it,
// without needing a height width set. this allows main-content to be more freely sizes.
/*
WWT can size itself from CSS alone here because #main-content has a real layout size (from the flex layout in .v-application__wrap)
and `.wwtelescope-component` is absolutely positioned to fill it.

This breaks if #main-content stops having a definite size from layout. Common failure modes:
  - `#main-content` loses `flex-grow`/flex sizing, so in a column layout it can collapse to zero height.
  - An ancestor no longer has a definite height, so percentage or flex-based heights stop resolving.
  - `#main-content` is changed to content-sized sizing (`auto`, `fit-content`, certain grid/flex min-content cases),
    so its size starts depending on descendants instead of the outer layout.
  - `.wwtelescope-component` is put back in normal flow, letting WWT's continuously resized canvas feed back into layout
    and recreate the growth loop.
  - Padding or other box-model changes are applied to the measured WWT host instead of an outer wrapper, which can
    reintroduce resize feedback.

If any of those happen, the ResizeObserver composable may be needed again to push the resolved size from
`#main-content` onto the WWT host explicitly.
*/
.wwtelescope-component {
  position: absolute; // putting this to relative will cause the growth loop, and will require the composable to prevent that
  top: 0;
  left: 0;
  bottom: 0;
  right: 0;
  // The composable sets the host element's inline width/height from #main-content.
  transition: height 0.2s ease-in-out;
  opacity: 1;
}

.wwtelescope-component > canvas {
  display: block;
}

/*
#wwt-overlay is positioned against #main-content, not the viewport.
`position: absolute` makes it fill #main-content.
`position: fixed` would anchor it to the viewport instead.
The overlay itself is out of flow, but its children can use normal flex layout inside it.
you can also do position: relative, height: 100%. (and remove the inset: 0)
- absolute + inset: 0 says “this is a layer pinned to the container”
- relative + height: 100% says “this is a normal child trying to be as tall as its parent”
we use the absolute variant to stay more independent of the which can interact weirdly with WWT's resizing. 
and the relative still requires the parent to have a definite size.
and remember, position:absolute is still a positioned parent, so children can be absolute against it
*/
#wwt-overlay {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  right: 0;
  padding-inline: 1rem;
  padding-top: 1rem;
  padding-bottom: 0.5rem;
  pointer-events: none;

  display: flex;
  flex-direction: column;
  justify-content: space-between; // pushes top and bottom content apart
}

#wwt-overlay > * {
  // give each overlay child its own stacking context, so they layer in DOM order
  isolation: isolate;
}

#top-content {
  width: 100%; // 100% of the overlay less the padding
  pointer-events: none;
  display: flex;
  justify-content: space-between; // keeps left, center, and right buttons spread
  align-items: flex-start;
}

#left-buttons {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-start;
}

#center-buttons {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
}
#right-buttons {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-end;
  height: auto;
}

// override the styles from the @cosmicds/vue-toolkit for the icon-button wrapper
.icon-wrapper {
  pointer-events: auto !important;
  background-color: transparent !important;
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
}

#bottom-content {
  display: flex;
  pointer-events: none;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
}

#bottom-content {
  #body-logos {
    align-self: flex-end;
  }

  #body-logos.small-logos {
    margin-top: 0.5em;
  }
  // img[alt="Windowpane Production."] {
  //   background-color: rgba(255, 255, 255, 0.3);
  // }
}

#app.app-is-small #bottom-content {
  padding: 0;
}

/** ====== Define our standard Side/Bottom panel layout
The default DOM structure is basically
<div #app>
  <div .v-application__wrap>
    <div #main-content>
      <WorldWideTelescope />
      <div #wwt-overlay />
    </div>
    <div #drawer />
  </div>
</div>
======== */

// Default is the column/bottom-panel layout; a side panel opts in with .app-side-panel
#app > .v-application__wrap {
  // default, but specify anyway
  flex-direction: column;
  max-height: 100svh;
}

#app.app-side-panel > .v-application__wrap {
  flex-direction: row;
}

// side-panel layout: #drawer follows #main-content in the DOM,
// so flipping the order is what puts the panel on the left of the view
// order sets the order of the children of a flex container
#app.app-side-panel {
  #main-content {
    order: 1; // on the right
  }

  #drawer {
    order: 0; // on the left
  }
}

// in-flow flex sibling of #main-content, so opening it shrinks the WWT view
// instead of covering it. Default is the bottom panel: full width, growing in height.
#drawer {
  flex: 0 0 auto;
  overflow: hidden;
  width: 100%;
  height: 0;
  border-radius: 5px 5px 0 0;

  &.drawer-open {
    height: 34%;
  }
}

// side panel: full height, growing in width
.app-side-panel #drawer {
  width: 0;
  height: 100%;
  border-radius: 0 5px 5px 0;

  &.drawer-open {
    width: 34%;
  }
}

/** ===================== */

// Basic text styling for the TabbedSheet's content
// it is better to set in the main app than to set things in the component
// since the component may end up being imported from the toolkit.
.cds-info-sheet .tab-page {
  h3 {
    color: steelblue;
  }

  padding: 1rem;
  display: flex;
  flex-direction: column;
}

// From Sara Soueidan (https://www.sarasoueidan.com/blog/focus-indicators/) & Erik Kroes (https://www.erikkroes.nl/blog/the-universal-focus-state/)
:focus-visible,
.focus-visible,
.v-selection-control--focus-visible .v-selection-control__input {
  /* Keep this override outside Vuetify's layers so it wins without !important. */
  outline: 6px double white;
  box-shadow: 0 0 0 3px black;
  border-radius: 0.025rem;
}

// Add the `layout-debug` class to #app to outline the overlay regions.
.layout-debug {
  #main-content {
    border: 2px solid red;
  }
  #main-content,
  #top-content,
  #left-buttons,
  #center-buttons,
  #right-buttons,
  #bottom-content {
    outline: 1px solid white;
    min-width: 1px;
    min-height: 1px;
  }
  #wwt-overlay {
    border: 3px solid aqua;
  }
}

#bottom-drawer {
  position: relative;
  // height: 200px;
  // flex: 0 0 200px;
  overflow: auto;
}

/* ===== Imageset browser layout (shared ui-* tokens and classes are in styles/main.css) =====
   Gallery strip across the top, markers controls bottom-left, selection panel bottom-right. */

/* --- Layout --- */

/* the gallery fills the top and scrolls sideways; #top-content may shrink below its content */
#top-content {
  min-height: 0;
  max-height: 50%; // the grid layout can be tall: keep half the sky clear
  flex-direction: column;
}

.gallery-panel {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
}

.gallery-layout {
  display: flex;
  gap: 6px;
  margin-left: auto;
}

.folder-viewer {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.folder-viewer + .folder-viewer {
  border-top: 1px solid var(--ui-line);
}

.folder-viewer .fv-root {
  height: auto;
  min-height: 0;
  flex: 0 1 auto;
  pointer-events: auto;
}

.folder-viewer-label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 10px 0;
}

/* bottom row: markers controls on the left, logos on the right */
// bottom-left column: the opacity fader above the sky panel (go to + markers)
.left-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: ~"min(24rem, 100%)";
  max-height: 100%;
  pointer-events: none;

  .fader {
    max-height: 40vh;
  }
}

.sky-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
}

.markers-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

/* Selection lists (SelectionList): right side, above the logos; the stack scrolls when long */
.selection-stack {
  position: absolute;
  right: 1rem;
  bottom: 4.5rem;
  width: ~"min(24rem, calc(100% - 2rem))";
  // up to just under the gallery: overlay padding (1rem) + gallery + a 0.5rem gap, above the logos (4.5rem)
  max-height: calc(100% - 6rem - var(--gallery-height, 0px));
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  pointer-events: none;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.25) transparent;
}

.selection-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex: none;
  gap: 6px;
  padding: 6px 8px 6px 10px;

  .ui-label {
    margin-right: auto;
  }
}

.list-chips {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-top: 6px;
  border-top: 1px solid var(--ui-line);
}

.list-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  max-width: 100%;
  padding: 2px 8px;
  color: var(--ui-text);
  background: var(--ui-field);
  border: 1px solid var(--ui-line);
  border-radius: 999px;
  font-size: var(--ui-fs-sm);

  &:hover {
    background: var(--ui-hover);
  }

  // the list new selections go into (same cue as an open list)
  &.is-active {
    border-color: var(--ui-accent-bright);
  }

  &:focus-visible {
    outline: 1px solid var(--ui-accent-bright);
    outline-offset: 1px;
  }
}

.list-chip-name {
  max-width: 12rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.load-error {
  flex-basis: 100%;
  order: 1;
  color: #f19a9a;
  font-size: var(--ui-fs-sm);
}

/* --- Sky markers (WWTTrackedContent): a dot on the source, preview card on hover --- */

/* holds the sky markers; same box as the WWT canvas, so their screen positions line up */
.sky-markers {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.sky-marker {
  position: relative;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ui-accent-bright);
  border: 1px solid rgba(0, 0, 0, 0.6);
  transform: translate(-50%, -50%);
}

.sky-marker.selected {
  width: 11px;
  height: 11px;
  background: var(--ui-selected);
}

.sky-preview {
  display: none;
  position: absolute;
  left: 14px;
  top: 14px;
  width: 200px;
  padding: 4px;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: 1px solid var(--ui-line);
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-fs-sm);
  line-height: 1.3;
  pointer-events: none;
}

.sky-preview img {
  width: 100%;
  display: block;
  margin-bottom: 4px;
  border-radius: 2px;
}

.sky-marker:hover .sky-preview {
  display: block;
}
</style>

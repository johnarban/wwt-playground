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
          :class="['sky-marker', { selected: selected.includes(place) }]"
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
        <div id="top-content">
          <!-- Gallery: search and the view filter apply to every WTML below -->
          <section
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
                :selected="selected"
                :select-first="false"
                flatten
                @select="({ item, type }) => onSelect(item, type)"
                @items="(items) => onItems(wtml, items)"
              />
            </div>
          </section>
        </div>

        <SelectionList
          id="selection-panel"
          v-model="selected"
          :visible="visible"
          @toggle-visible="(place) => setVisible(place, !visible[placeKey(place)])"
          @go-to="(place) => goTo(place)"
          @remove="(place) => toggleSelect(place)"
        />

        <!-- Bottom row: project / funder logos. -->
        <div id="bottom-content">
          <section
            class="ui-panel markers-panel"
            aria-label="Sky markers"
          >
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
          </section>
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
import { ref, reactive, computed, onMounted, nextTick, watch, shallowRef, type Ref } from "vue";
import { useDisplay } from "vuetify";
import { watchThrottled, useLocalStorage } from "@vueuse/core";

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
import { useLayerOrdering } from "./composables/useLayerOrdering";
import WWTTrackedContent from "./components/WWTTrackedContent.vue";
import { useTrackedElements } from "./composables/useTrackedElements";
import { imagesetFor, placeKey, placeCenter, angularDistance } from "./utils/places";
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

const searchFilter = computed(() => {
  const word = search.value.trim().toLowerCase();
  const spatial = spatialFilter.value;
  // read the camera only when "Only in view" is on, or every pan frame re-filters (and re-renders) everything
  const ra0 = spatial ? store.raRad * R2D : 0;
  const dec0 = spatial ? store.decRad * R2D : 0;
  const maxDist = spatial ? (store.zoomDeg / 6 / 2 + 0.5) * D2R : 0;
  return (item: Thumbnail) => {
    if (!(item instanceof Place)) return true;
    if (word) {
      const text = `${item.get_name()} ${item.htmlDescription} ${imagesetFor(item)?.get_name() ?? ""}`;
      if (!text.toLowerCase().includes(word)) return false;
    }
    if (spatial) {
      const { ra, dec } = placeCenter(item);
      if (angularDistance(ra, dec, ra0, dec0) > maxDist) return false;
    }
    return true;
  };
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
  const shown = all.filter(searchFilter.value).length;
  return shown === all.length ? `${all.length} images` : `${shown} of ${all.length}`;
}

const allPlaces = computed(() => {
  const seen = new Set<string>();
  return Object.values(placesByWtml.value).flat().filter((p) => {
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
const markersOn = computed(() => showMarkers.value && !showSplashScreen.value && store.zoomDeg / 6 <= markerMaxFov.value);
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

/* Selection: each selected place gets an imageset layer that can be shown/hidden without deselecting. */
const selected = shallowRef<Place[]>([]);
const visible = reactive<Record<string, boolean>>({});
const layers = new Map<string, ImageSetLayer>();

// draw order follows the list: top of the list is drawn on top
const { setOrderForLayers } = useLayerOrdering();
function applyLayerOrder() {
  const ordered = [...selected.value]
    .reverse()
    .map((p) => layers.get(placeKey(p)))
    .filter((l): l is ImageSetLayer => l !== undefined);
  if (ordered.length) setOrderForLayers(ordered);
}
watch(selected, applyLayerOrder);

function goTo(place: Place, instant = false) {
  store.gotoTarget({ place, noZoom: false, instant, trackObject: true });
}

function setVisible(place: Place, show: boolean) {
  visible[placeKey(place)] = show;
  layers.get(placeKey(place))?.set_enabled(show);
}

// fly: go to the place when it is selected (not from the sky markers, which are already in view)
function toggleSelect(place: Place, fly = true) {
  const key = placeKey(place);
  if (selected.value.includes(place)) {
    selected.value = selected.value.filter((p) => p !== place);
    const layer = layers.get(key);
    if (layer) store.deleteLayer(layer.id);
    layers.delete(key);
    return;
  }
  selected.value = [place, ...selected.value]; // newest on top
  visible[key] = true;
  if (fly) goTo(place);
  const imageset = imagesetFor(place);
  if (!imageset) return;
  store.addImageSetLayer({ url: imageset.get_url(), mode: "preloaded", name: imageset.get_name(), goto: false })
    .then((layer) => {
      // deselected while loading
      if (!selected.value.includes(place)) return store.deleteLayer(layer.id);
      layers.set(key, layer);
      layer.set_enabled(visible[key]);
      applyLayerOrder();
    });
}

function onSelect(item: Thumbnail, type: ItemSelectionType) {
  if (!(item instanceof Place)) return;
  // double-click just flies there (its two clicks toggled the selection off and back on)
  if (type === "dblclick") return goTo(item, true);
  toggleSelect(item);
}

/* Keep the selection (order + visibility) in localStorage. On reload, saved entries are restored
   lazily: whenever more places finish loading (their imagesets registered), matching entries are
   re-selected. Ones not found yet stay saved, so a slow WTML doesn't lose them. */
interface SavedSelection { key: string; visible: boolean }
const savedSelection = useLocalStorage<SavedSelection[]>("wwt-playground:selection", []);
let pending = [...savedSelection.value]; // top of the list first

watch(allPlaces, (places) => {
  const byKey = new Map(places.map((p) => [placeKey(p), p]));
  const found = pending.filter((e) => byKey.has(e.key));
  if (!found.length) return;
  pending = pending.filter((e) => !byKey.has(e.key));
  // toggleSelect puts each new one on top, so add bottom-up to keep the saved order
  for (const { key, visible: show } of found.reverse()) {
    const place = byKey.get(key)!;
    if (selected.value.includes(place)) continue;
    toggleSelect(place, false);
    setVisible(place, show);
  }
}, { immediate: true });

// a getter over just the keys/visibility (a deep watch would walk the WWT objects)
watch(
  () => selected.value.map((p) => ({ key: placeKey(p), visible: visible[placeKey(p)] ?? true })),
  (entries) => (savedSelection.value = [...entries, ...pending]),
);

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
.markers-panel {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 6px 10px;
}

/* Selected images panel (SelectionList): right side, above the logos; scrolls when long */
#selection-panel {
  position: absolute;
  right: 1rem;
  bottom: 4.5rem;
  width: ~"min(22rem, calc(100% - 2rem))";
  max-height: 45%;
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

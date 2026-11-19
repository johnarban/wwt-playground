// from the asteroids / hyg-tables branches (src/trackedElements), newer than rubin-first-look's
import { ref, shallowRef, watch, onUnmounted, onMounted, type Ref } from "vue";
import { WWTControl } from "@wwtelescope/engine";
import type { engineStore } from "@wwtelescope/engine-pinia";
import { ImageSetType } from "@wwtelescope/engine-types";
import { waitForWWTReady } from "../wwt-hacks";

type WWTEngineStore = ReturnType<typeof engineStore>;
export type Degree = number;

// screen points from the engine are relative to the canvas, so only the rect's size matters
export function checkPointContainedByDiv(point: { x: number; y: number }, divRect: DOMRect | null = null): boolean {
  if (divRect) {
    return point.x >= 0 && point.x <= divRect.width && point.y >= 0 && point.y <= divRect.height;
  }
  return point.x >= 0 && point.x <= window.innerWidth && point.y >= 0 && point.y <= window.innerHeight;
}

// Element Creation
function resolveElement(el: HTMLElement | string | null): HTMLElement | null {
  if (el === null || el === "") return null;
  if (typeof el === "string") {
    const foundElement = document.getElementById(el);
    if (foundElement) {
      return foundElement;
    } else {
      console.warn(`Element with ID '${el}' not found.`);
      return null;
    }
  }
  if (el instanceof HTMLElement) {
    return el;
  }
  console.warn("Provided element is not a valid HTMLElement or string ID.");
  return null;
}

interface LocationDegrees {
  ra: Degree;
  dec: Degree;
}

interface ScreenPosition {
  x: number;
  y: number;
}

type TrackedElementData = LocationDegrees & Record<string, string | number>;

export interface TrackedHTMLElement extends HTMLElement {
  trackedData: TrackedElementData;
  move: (pt: LocationDegrees) => void;
}

export interface UseTrackedElementsReturn {
  trackedElements: Ref<TrackedHTMLElement[]>;
  createTrackedElement: (pt: TrackedElementData, tag?: string, name?: string) => TrackedHTMLElement;
  removeTrackedElement: (el: TrackedHTMLElement) => void;
  updateElements: () => void;
  addTrackedElement: (element: TrackedHTMLElement) => void;
  updateOffScreenElements: Ref<boolean>;
  /** skip all position updates (e.g. while the markers are hidden); catches up when unpaused */
  paused: Ref<boolean>;
  /** if set, only these elements are updated each frame; the rest are hidden (null = all) */
  active: Ref<Set<TrackedHTMLElement> | null>;
  getScreenPositionAndVisibility: (el: TrackedHTMLElement) => [ScreenPosition, boolean];
  placeElement: (_el: HTMLElement | string | null, pt: TrackedElementData, name: string) => TrackedHTMLElement;
  getMarkerLayer: () => HTMLElement | null;
  hideElementByName: (name: string) => void;
  showElementByName: (name: string) => void;
  moveElementByName: (name: string, pt: LocationDegrees) => void;
}

/**
 * Sets up and manages tracked HTML elements that move with the WWT frame.
 */
let instance: UseTrackedElementsReturn | null = null;
export function useTrackedElements(store: WWTEngineStore): UseTrackedElementsReturn {
  if (instance) {
    return instance as UseTrackedElementsReturn;
  }
  // WWT setup
  const parentElement = ref<HTMLElement | null>(null);
  const ready = ref(false);
  const trackedElements = ref<TrackedHTMLElement[]>([]);
  const parentElementRect = ref(null as DOMRect | null);
  const resizeObserver = ref(null as ResizeObserver | null);
  const updateOffScreenElements = ref(false);
  const paused = ref(false);
  const active = shallowRef<Set<TrackedHTMLElement> | null>(null);

  const elementVisibilityCache = new Map<string, "hidden" | "visible">();
  const observer = new MutationObserver(() => {
    elementVisibilityCache.forEach((visibility, name) => {
      const el = getElementByName(name);
      if (el) {
        el.style.visibility = visibility;
        elementVisibilityCache.delete(name);
      }
    });
  });

  function initializeParentElement() {
    parentElement.value = (WWTControl.singleton as unknown as { canvas: HTMLCanvasElement }).canvas;
  }

  function getMarkerLayer(): HTMLElement | null {
    return (parentElement.value as HTMLElement) ?? null;
  }

  const addTrackedElement = (element: TrackedHTMLElement) => {
    trackedElements.value.push(element);
  };

  function applyUniformStyles(el: TrackedHTMLElement) {
    el.style.position = "absolute";
    el.move = (pt: LocationDegrees) => {
      if (!ready.value) {
        console.warn("WWT Engine is not ready yet.");
        return;
      }
      el.trackedData.ra = pt.ra;
      el.trackedData.dec = pt.dec;
      const screenPos = store.findScreenPointForRADec(pt);
      updateElementScreenPosition(el as TrackedHTMLElement, screenPos);
    };
  }

  /**
   * Places an HTML element at a specified RA/Dec location.
   * @param _el {HTMLElement | string | null} The ID for the element (or the element itself).
   * @param pt {ra: Degree, dec: Degree, ....} Other values will be added to the elements trackedData attribute
   */
  function placeElement(_el: HTMLElement | string | null, pt: TrackedElementData, name: string): TrackedHTMLElement {
    const el = resolveElement(_el) as TrackedHTMLElement;
    if (el === null) {
      console.warn("Element is null, cannot place it.");
      return null as unknown as TrackedHTMLElement;
    }

    applyUniformStyles(el);

    el.classList.add("tracked-element");
    el.trackedData = pt as TrackedElementData;
    el.dataset.name = name;
    el.dataset.originalRa = pt.ra.toString();
    el.dataset.originalDe = pt.dec.toString();

    addTrackedElement(el);

    return el;
  }

  function _createElement(pt: { x: number; y: number }, tag = "div"): HTMLElement {
    const marker = document.createElement(tag);
    applyUniformStyles(marker as TrackedHTMLElement);
    marker.style.left = `${pt.x}px`;
    marker.style.top = `${pt.y}px`;
    return marker;
  }

  /**
   * Creates a new tracked HTML element at a specified RA/Dec location.
   * @param pt {ra: Degree, dec: Degree, ...} The RA/Dec location of the element.
   * @param tag {string} The HTML tag to use for the element (default is 'div').
   * @param name {string} An optional name for the element, used to create a custom CSS class.
   */
  function createTrackedElement(pt: TrackedElementData, tag = "div", name = ""): TrackedHTMLElement {
    const element = _createElement({ x: 0, y: 0 }, tag) as TrackedHTMLElement;
    element.classList.add("tracked-element");

    if (name) {
      element.dataset.name = name;
      const validName = name.replace(/[^a-zA-Z0-9-_]/g, ""); // sanitize name for CSS class usage

      element.classList.add(`tracked-element__${validName}`);
    }

    element.trackedData = pt;

    addTrackedElement(element);
    return element;
  }

  // Element Updating

  /**
   * Updates the screen position of a tracked element.
   */
  function updateElementScreenPosition(el: TrackedHTMLElement, screenPos: ScreenPosition) {
    el.style.left = `${screenPos.x}px`;
    el.style.top = `${screenPos.y}px`;
    el.dataset.screenX = screenPos.x.toString();
    el.dataset.screenY = screenPos.y.toString();
  }

  /**
   * Checks if a tracked element is visible on the screen and returns its screen position.
   */
  function getScreenPositionAndVisibility(el: TrackedHTMLElement): [ScreenPosition, boolean] {
    const screen = store.findScreenPointForRADec({ ra: el.trackedData.ra, dec: el.trackedData.dec });
    const visible = checkPointContainedByDiv(screen, parentElementRect.value);
    return [screen, visible];
  }

  /**
   * Updates the screen positions of all tracked elements, hiding those that are off-screen.
   */
  function updateElements() {
    if (paused.value) return;
    if (!ready.value || parentElement.value === null) {
      console.warn("WWT Engine is not ready or parent element is not set.");
      return;
    }
    // findScreenPointForRADec throws until the background is a sky imageset (it is unset at startup)
    if (store.backgroundImageset?.get_dataSetType() !== ImageSetType.sky) return;

    (active.value ?? trackedElements.value).forEach((el) => {
      const [screenPos, onscreen] = getScreenPositionAndVisibility(el as TrackedHTMLElement);

      if (onscreen || updateOffScreenElements.value) {
        updateElementScreenPosition(el as TrackedHTMLElement, screenPos);
      }
      // only write when it changes: thousands of elements, every frame
      const display = onscreen ? "block" : "none";
      if (el.style.display !== display) el.style.display = display;
    });
  }

  /**
   * Removes a tracked element from the list and from the DOM.
   */
  function removeTrackedElement(el: TrackedHTMLElement) {
    const index = trackedElements.value.indexOf(el);
    if (index > -1) {
      trackedElements.value.splice(index, 1);
    }
    el.remove();
  }

  function getElementByName(name: string): TrackedHTMLElement | null {
    return (trackedElements.value.find((el) => el.dataset.name === name) as TrackedHTMLElement) || null;
  }

  function hideElementByName(name: string) {
    const el = getElementByName(name);
    if (el) {
      el.style.visibility = "hidden";
    } else {
      elementVisibilityCache.set(name, "hidden");
    }
  }

  function showElementByName(name: string) {
    const el = getElementByName(name);
    if (el) {
      el.style.visibility = "visible";
    } else {
      elementVisibilityCache.set(name, "visible");
    }
  }

  function moveElementByName(name: string, pt: LocationDegrees) {
    const el = getElementByName(name);
    if (el) {
      const screenPos = store.findScreenPointForRADec(pt);
      updateElementScreenPosition(el, screenPos);
    } else {
      console.warn(`Element with name '${name}' not found.`);
    }
  }

  // Watchers, Lifecycle, and Cleanup

  watch(parentElement, (newElement) => {
    if (newElement) {
      parentElementRect.value = newElement.getBoundingClientRect();
    }
  });

  watch(ready, updateElements);
  watch(() => store.backgroundImageset, updateElements);
  watch(() => [store.raRad, store.decRad, store.zoomDeg, store.rollRad], updateElements);
  watch(parentElementRect, updateElements);
  watch(updateOffScreenElements, updateElements);
  watch(paused, updateElements);
  // hide everything outside the new active set, then place the ones inside it
  watch(active, (now) => {
    if (now) {
      trackedElements.value.forEach((el) => {
        if (!now.has(el) && el.style.display !== "none") el.style.display = "none";
      });
    }
    updateElements();
  });

  onMounted(() => {
    waitForWWTReady(store).then(() => {
      // 1. Make sure we have a parent element
      initializeParentElement();

      // 2. Set up the Resize Observer
      if (parentElement.value !== null) {
        resizeObserver.value = new ResizeObserver(() => {
          if (parentElement.value === null) return;
          parentElementRect.value = parentElement.value.getBoundingClientRect();
        });
        if (resizeObserver.value) {
          resizeObserver.value.observe(parentElement.value as HTMLElement);
        }
        ready.value = true;
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  });

  onUnmounted(() => {
    resizeObserver.value?.disconnect();
    trackedElements.value.forEach((el) => el.remove());
    observer.disconnect();
    // the next caller sets things up again instead of getting this dead instance
    instance = null;
  });

  instance = {
    trackedElements: trackedElements as Ref<TrackedHTMLElement[]>,
    createTrackedElement,
    removeTrackedElement,
    updateElements,
    addTrackedElement,
    updateOffScreenElements,
    paused,
    active,
    getScreenPositionAndVisibility,
    placeElement,
    getMarkerLayer,
    hideElementByName,
    showElementByName,
    moveElementByName,
  };

  return instance;
}

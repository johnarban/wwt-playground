<template>
  <!-- Go to an object (resolved by Sesame: SIMBAD, NED, VizieR) or to typed coordinates. -->
  <form
    class="go-to"
    @submit.prevent="search"
  >
    <div class="ui-search">
      <v-icon
        :icon="state === 'searching' ? 'mdi-loading mdi-spin' : 'mdi-crosshairs'"
        size="15"
      />
      <input
        id="go-to-target"
        v-model="query"
        class="ui-input"
        type="search"
        placeholder="Go to: M42, NGC 3372, or 83.82 -5.39"
        aria-label="Go to an object name or coordinates"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        @keydown.stop
      >
    </div>
    <p
      v-if="message"
      :class="['go-to-status', state]"
      aria-live="polite"
    >
      {{ message }}
    </p>
  </form>
</template>

<script lang="ts" setup>
import { ref } from "vue";
import { engineStore } from "@wwtelescope/engine-pinia";
import { D2R } from "@wwtelescope/astro";
import { resolveName, parseCoordinates, NotFoundError, type ResolvedObject } from "@/name_resolution";

const props = withDefaults(defineProps<{ goto?: boolean }>(), { goto: true });
const emit = defineEmits<{ resolved: [value: ResolvedObject] }>();

const store = engineStore();
const query = ref("");
const state = ref<"idle" | "searching" | "found" | "error">("idle");
const message = ref("");

const fmt = (v: number) => v.toFixed(4);

// frame the object: twice its size when Sesame/SIMBAD knows it, otherwise a 1 deg view (fov = zoomDeg / 6)
function goTo(o: ResolvedObject) {
  const fovDeg = o.size ? Math.min(Math.max(o.size * 2, 0.05), 60) : 1;
  store.gotoRADecZoom({ raRad: o.raDeg! * D2R, decRad: o.decDeg! * D2R, zoomDeg: fovDeg * 6, instant: false });
}

async function search() {
  const text = query.value.trim();
  if (!text) return;

  const coords = parseCoordinates(text);
  if (coords) {
    state.value = "found";
    message.value = `RA ${fmt(coords.raDeg)}°, Dec ${fmt(coords.decDeg)}°`;
    emit("resolved", coords);
    if (props.goto) goTo(coords);
    return;
  }

  state.value = "searching";
  message.value = `Looking up “${text}”…`;
  try {
    const o = await resolveName(text);
    state.value = "found";
    message.value = [o.oname, o.otype, `${fmt(o.raDeg!)}°, ${fmt(o.decDeg!)}°`, o.source && `via ${o.source}`].filter(Boolean).join(" · ");
    emit("resolved", o);
    if (props.goto) goTo(o);
  } catch (e) {
    state.value = "error";
    message.value =
      e instanceof NotFoundError
        ? `No object named “${text}”. Check the spelling, or type coordinates (RA Dec in degrees, or hh:mm:ss ±dd:mm:ss).`
        : "Couldn’t reach the CDS name service or its mirrors. Check your connection and try again.";
  }
}
</script>

<style lang="less">
.go-to {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;

  .ui-search {
    flex: 1 1 auto;
  }
}

.go-to-status {
  margin: 0;
  font-size: var(--ui-fs-sm);
  color: var(--ui-muted);
  line-height: 1.35;
  overflow-wrap: anywhere;

  &.found {
    color: var(--ui-text);
  }

  &.error {
    color: #f2a7a7;
  }
}
</style>

// copied from bubbling-galaxies (src/composables/useLayerOrdering.ts), with types added
import { engineStore } from "@wwtelescope/engine-pinia";
import { LayerManager, Place, ImageSetLayer } from "@wwtelescope/engine";

export function useLayerOrdering() {
  const store = engineStore();

  function getImageSetLayerOrder(id: string): number | null {
    const layer = LayerManager.get_layerList()[id];
    const layers = LayerManager.get_allMaps()[layer.get_referenceFrame()].layers;
    const order = layers.indexOf(layer);
    return order > -1 ? order : null;
  }

  function setImagesetLayerOrder(id: string, order: number) {
    store.setImageSetLayerOrder({
      id: id,
      order: order,
    });
  }

  function getPlaceImageSetLayer(place: Place): ImageSetLayer | null {
    const imgset = place.get_backgroundImageset() ?? place.get_studyImageset();
    if (!imgset) {
      return null;
    }
    for (const layerState of store.activeImagesetLayerStates) {
      const iset = store.imagesetForLayer(layerState.getGuid()); // just returns the Imageset not the layer
      if (iset && iset.get_imageSetID() === imgset.get_imageSetID()) {
        return store.imagesetLayerById(layerState.getGuid()); // returns plain, non-reactive ImageSetLayer
      }
    }
    return null;
  }

  function setPlaceImagesetOrder(place: Place, order: number) {
    const layer = getPlaceImageSetLayer(place);
    if (!layer) {
      return;
    }
    setImagesetLayerOrder(layer.id.toString(), order);
  }

  /** Give the layers consecutive draw slots, in this order (later = drawn on top). */
  function setOrderForLayers(layers: ImageSetLayer[]) {
    const currentOrders = layers.map((layer) => getImageSetLayerOrder(layer.id.toString()));
    const min = currentOrders.reduce<number>((pre, curr) => Math.min(pre, curr ?? Infinity), Infinity);
    const start = Number.isFinite(min) ? min : 0;
    layers.forEach((layer, index) => setImagesetLayerOrder(layer.id.toString(), start + index));
  }

  function getOrderForLayers(layers: ImageSetLayer[]) {
    return layers.map((layer) => getImageSetLayerOrder(layer.id.toString()));
  }

  function getOrderForPlaces(places: Place[]) {
    const layers = places.map((place) => getPlaceImageSetLayer(place)).filter((layer) => layer !== null);
    return getOrderForLayers(layers);
  }

  function setOrderForPlaces(places: Place[]) {
    const layers = places.map((place) => getPlaceImageSetLayer(place)).filter((layer) => layer !== null);
    setOrderForLayers(layers);
  }

  return {
    setOrderForLayers,
    setPlaceImagesetOrder,
    getPlaceImageSetLayer,
    setOrderForPlaces,
    getOrderForLayers,
    getOrderForPlaces,
  };
}

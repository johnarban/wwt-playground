import { TileCache, WWTControl, type Imageset } from "@wwtelescope/engine";

// export function getTileKey(imageset, level, x, y, parent) {
//   if (imageset.get_projection() === 7 && parent != null) {
//     const ipix = (parent).ipix * 4 + y * 2 + x;
//     return imageset.get_imageSetID().toString() + '\\' + level.toString() + '\\' + ipix.toString();
//   }

//   return imageset.get_imageSetID().toString() + '\\' + level.toString() + '\\' + y.toString() + '_' + x.toString();
// }

/**
 * Make an imageset's cached tiles rebuild their geometry (set_centerX/set_rotation/... only affect
 * geometry built afterwards). The textures are kept, so nothing is re-downloaded and nothing blinks.
 * Every level is covered, so tiled (WTML) pyramids move too. Same idea as bubbling-galaxies.
 * Relies on untyped engine internals (see shims-wwt.d.ts).
 */
export function resetTileGeometry(imageset: Imageset) {
  const gl = WWTControl.singleton.renderContext.gl;
  // tile keys are `${imageSetID}\${level}\${y}_${x}` (getTileKey in the engine)
  const prefix = `${imageset.get_imageSetID()}\\`;
  for (const [key, tile] of Object.entries(TileCache._tiles)) {
    if (!key.startsWith(prefix)) continue;
    // a SkyImageTile (single image) caches its scale in the constructor
    if (tile.scaleX !== undefined) {
      tile.scaleY = imageset.get_baseTileDegrees();
      tile.scaleX = imageset.get_bottomsUp() ? tile.scaleY : -tile.scaleY;
    }
    // the bounding sphere (used for culling) is only computed in the constructor
    tile.computeBoundingSphere();
    // createGeometry makes new buffers without freeing the old ones
    tile._indexBuffers.forEach((buf) => gl.deleteBuffer(buf));
    gl.deleteBuffer(tile._vertexBuffer);
    tile.geometryCreated = false;
  }
}

import * as THREE from 'three';

const SCAN_TIME = 1.5;
const _dir = new THREE.Vector3();

/** Finds the specimen under the reticle and tracks scan progress. */
export class Scanner {
  constructor({ camera, terrain, player, specimens }) {
    this.camera = camera;
    this.terrain = terrain;
    this.player = player;
    this.specimens = specimens;
    this.target = null;
    this.progress = 0;
    this.scanning = false;
  }

  /** Nearest specimen whose bounding sphere the view ray hits within its scan range. */
  pick(origin, dir) {
    let best = null;
    let bestT = Infinity;
    for (const s of this.specimens) {
      const ox = s.x - origin.x;
      const oy = s.y - origin.y;
      const oz = s.z - origin.z;
      const tca = ox * dir.x + oy * dir.y + oz * dir.z;
      if (tca < 0) continue;
      const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
      if (d2 > s.r * s.r) continue;
      const t = tca - Math.sqrt(s.r * s.r - d2);
      if (t > s.range || t >= bestT) continue;
      // The ground must not hide the target.
      let blocked = false;
      for (let k = 1; k <= 4; k++) {
        const f = (t * k) / 4;
        if (this.terrain.heightAt(origin.x + dir.x * f, origin.z + dir.z * f) > origin.y + dir.y * f + 0.35) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      best = s;
      bestT = t;
    }
    return best;
  }

  /**
   * @param holding whether the scan input is held
   * @param canScan whether the current target still needs scanning
   * @returns true on the frame a scan completes
   */
  update(dt, holding, canScan) {
    const s = this.pick(this.camera.position, this.player.forward(_dir));
    if (s !== this.target) {
      this.target = s;
      this.progress = 0;
    }
    if (s && holding && canScan) {
      this.scanning = true;
      this.progress = Math.min(1, this.progress + dt / SCAN_TIME);
      return this.progress >= 1;
    }
    this.scanning = false;
    this.progress = Math.max(0, this.progress - dt * 2.5);
    return false;
  }
}

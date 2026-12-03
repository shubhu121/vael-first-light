import * as THREE from 'three';
import { WATER_LEVEL, BOUNDARY } from '../world/terrain.js';

const EYE = 1.68;
const WALK = 4.4;
const SPRINT = 8.4;
const GRAVITY = 17;
const JUMP = 5.8;

/** First-person walker: heightfield collision, wall sliding, wading and swimming. */
export class Player {
  constructor(camera, terrain) {
    this.camera = camera;
    this.terrain = terrain;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = true;
    this.waterDepth = 0;
    this.swimming = false;
    this.speed = 0;
    this.camY = 0;
    this.bobPhase = 0;
    this.stride = 0;
    this.keys = new Set();
    this.enabled = false;
    this.sensitivity = 1;
    this.colliders = null;
    this.onStep = null;
    camera.rotation.order = 'YXZ';
  }

  place(x, z, yawDeg = 0, pitchDeg = 0) {
    this.pos.set(x, this.terrain.heightAt(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = (-yawDeg * Math.PI) / 180;
    this.pitch = (pitchDeg * Math.PI) / 180;
    this.camY = this.pos.y + EYE;
    this.syncCamera(0);
  }

  look(dx, dy) {
    const k = 0.0021 * this.sensitivity;
    this.yaw -= dx * k;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy * k));
  }

  /** Compass heading in degrees (0 = north, 90 = east). */
  get heading() {
    return (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
  }

  forward(out) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  canStand(x, z, sx, sz) {
    const dist = Math.hypot(sx, sz);
    if (dist < 1e-6) return true;
    const h0 = Math.max(this.terrain.heightAt(this.pos.x, this.pos.z), this.pos.y);
    const h1 = this.terrain.heightAt(x, z);
    if ((h1 - h0) / dist > 1.2) return false;
    if (Math.hypot(x, z) > BOUNDARY) return false;
    return true;
  }

  tryMove(dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.3));
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      const nx = this.pos.x + sx;
      const nz = this.pos.z + sz;
      if (this.canStand(nx, nz, sx, sz)) {
        this.pos.x = nx;
        this.pos.z = nz;
      } else if (this.canStand(nx, this.pos.z, sx, 0)) {
        this.pos.x = nx;
      } else if (this.canStand(this.pos.x, nz, 0, sz)) {
        this.pos.z = nz;
      } else {
        break;
      }
    }
    this.resolveColliders();
  }

  resolveColliders() {
    if (!this.colliders) return;
    const r = 0.38;
    this.colliders.near(this.pos.x, this.pos.z, (c) => {
      if (this.pos.y > c.top) return;
      const dx = this.pos.x - c.x;
      const dz = this.pos.z - c.z;
      const min = c.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        this.pos.x = c.x + (dx / d) * min;
        this.pos.z = c.z + (dz / d) * min;
      }
    });
  }

  update(dt) {
    const k = this.keys;
    let f = 0;
    let s = 0;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
    }
    const len = Math.hypot(f, s);
    if (len > 0) {
      f /= len;
      s /= len;
    }
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    let speed = sprint ? SPRINT : WALK;
    if (this.waterDepth > 0.35) speed *= this.swimming ? 0.42 : 0.6;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const wishX = (-sin * f + cos * s) * speed;
    const wishZ = (-cos * f - sin * s) * speed;
    const k2 = 1 - Math.exp(-(this.onGround || this.swimming ? 11 : 2.5) * dt);
    this.vel.x += (wishX - this.vel.x) * k2;
    this.vel.z += (wishZ - this.vel.z) * k2;

    if (this.enabled && k.has('Space') && (this.onGround || this.swimming)) {
      this.vel.y = this.swimming ? 2.2 : JUMP;
      this.onGround = false;
    }
    this.vel.y -= GRAVITY * dt;

    this.tryMove(this.vel.x * dt, this.vel.z * dt);

    const ground = this.terrain.heightAt(this.pos.x, this.pos.z);
    this.waterDepth = WATER_LEVEL - ground;
    this.swimming = this.waterDepth > 1.3;
    const floor = this.swimming ? WATER_LEVEL - 1.3 : ground;
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= floor) {
      this.pos.y = floor;
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.onGround && this.vel.y <= 0 && this.pos.y - floor < 0.4) {
      this.pos.y = floor;
      this.vel.y = 0;
    } else {
      this.onGround = false;
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && this.speed > 0.6) {
      this.bobPhase += this.speed * dt * 1.75;
      this.stride += this.speed * dt;
      const strideLen = sprint ? 2.5 : 1.75;
      if (this.stride > strideLen) {
        this.stride = 0;
        if (this.onStep) this.onStep(this.waterDepth > 0.1 ? 'water' : this.terrain.meadowAt(this.pos.x, this.pos.z) > 0.4 ? 'grass' : 'rock');
      }
    }
    this.syncCamera(dt);
  }

  syncCamera(dt) {
    const target = this.pos.y + EYE;
    this.camY += (target - this.camY) * (dt > 0 ? 1 - Math.exp(-16 * dt) : 1);
    const amp = this.onGround ? Math.min(1, this.speed / WALK) : 0;
    const bobY = Math.sin(this.bobPhase * 2) * 0.034 * amp;
    const bobX = Math.cos(this.bobPhase) * 0.02 * amp;
    this.camera.position.set(this.pos.x + Math.cos(this.yaw) * bobX, this.camY + bobY, this.pos.z - Math.sin(this.yaw) * bobX);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

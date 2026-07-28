import * as THREE from 'three';
import { rollRandomItem, ITEMS } from './items.js';

/**
 * Arena fruit / skill items — only 1–2 at a time.
 * After pickup (or expire), wait a few seconds before the next spawn.
 */
export class ItemSystem {
  constructor(scene, arena) {
    this.scene = scene;
    this.arena = arena;
    this.pickups = [];
    /** Max items on the field at once */
    this.maxPickups = 2;
    /** Seconds until next spawn attempt when below max */
    this.spawnTimer = 1.5;
    this.respawnMin = 4.5;
    this.respawnMax = 7.5;
  }

  clear() {
    for (const p of this.pickups) {
      this.scene.remove(p.mesh);
      p.mesh.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    this.pickups = [];
    this.spawnTimer = 1.5;
  }

  /** Random delay before another fruit can appear */
  _scheduleRespawn() {
    this.spawnTimer = this.respawnMin + Math.random() * (this.respawnMax - this.respawnMin);
  }

  update(dt, gasings, effects, onPickup) {
    // Only spawn if fewer than max, and only after timer
    if (this.pickups.length < this.maxPickups) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnOne();
        // If still room for a 2nd item, schedule another delay (don't dump both at once)
        if (this.pickups.length < this.maxPickups) {
          this._scheduleRespawn();
        } else {
          this.spawnTimer = 999; // pause until something is taken
        }
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.life -= dt;
      p.mesh.position.y = 0.55 + Math.sin(performance.now() * 0.005 + p.phase) * 0.12;
      p.mesh.rotation.y += dt * 2;

      if (p.life <= 0) {
        this._removeAt(i);
        this._scheduleRespawn();
        continue;
      }

      for (const g of gasings) {
        if (!g.alive) continue;
        const d = Math.hypot(g.pos.x - p.x, g.pos.z - p.z);
        if (d < g.radius + 0.7) {
          this.applyItem(g, p.item, gasings, effects);
          onPickup?.(g, p.item);
          effects?.sparks?.(new THREE.Vector3(p.x, 0.8, p.z), p.item.color, 14);
          this._removeAt(i);
          this._scheduleRespawn();
          break;
        }
      }
    }
  }

  spawnOne(forcedId = null) {
    if (this.pickups.length >= this.maxPickups) return;
    const item = forcedId ? ITEMS[forcedId] : rollRandomItem();
    if (!item) return;
    const pt = this.arena.randomPoint(0.7);
    const mesh = this._makeMesh(item);
    mesh.position.set(pt.x, 0.55, pt.z);
    this.scene.add(mesh);
    this.pickups.push({
      item,
      x: pt.x,
      z: pt.z,
      mesh,
      // Stay until picked (or long timeout so map stays clean)
      life: 45 + Math.random() * 15,
      phase: Math.random() * 10,
    });
  }

  _makeMesh(item) {
    const g = new THREE.Group();
    const rarityScale = item.rarity === 'legendary' ? 1.25 : item.rarity === 'rare' ? 1.1 : 1;
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.35 * rarityScale, 0),
      new THREE.MeshStandardMaterial({
        color: item.color,
        emissive: item.color,
        emissiveIntensity: item.rarity === 'legendary' ? 0.55 : 0.3,
        metalness: 0.5,
        roughness: 0.3,
      })
    );
    core.castShadow = true;
    g.add(core);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.45 * rarityScale, 0.04, 6, 16),
      new THREE.MeshBasicMaterial({ color: item.color, transparent: true, opacity: 0.7 })
    );
    ring.rotation.x = Math.PI / 2;
    g.add(ring);

    // glow
    const light = new THREE.PointLight(item.color, 0.6, 4);
    g.add(light);
    return g;
  }

  _removeAt(i) {
    const p = this.pickups[i];
    this.scene.remove(p.mesh);
    p.mesh.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    this.pickups.splice(i, 1);
  }

  applyItem(gasing, item, all, effects) {
    const leftover = gasing.addBuff(item);

    // Instant world effects
    if (item.effects.teleport) {
      const d = item.effects.teleport;
      gasing.pos.x += Math.sin(gasing.heading) * d;
      gasing.pos.z += Math.cos(gasing.heading) * d;
      effects?.sparks?.(gasing.pos.clone().setY(0.8), item.color, 20);
    }
    if (item.effects.instantDash) {
      gasing.tryDash();
    }
    if (item.effects.cyclone) {
      for (const o of all) {
        if (!o.alive || o === gasing) continue;
        if (o.pos.distanceTo(gasing.pos) < 7) {
          const dir = o.pos.clone().sub(gasing.pos).normalize();
          o.knockVel.addScaledVector(dir, 14);
          o.takeDamage(8, gasing.pos, 4, gasing);
        }
      }
      effects?.spawnRing?.(gasing.pos.clone().setY(0.3), 0x26c6da, 1, 0.5, 10);
    }
    if (item.effects.voidPurge) {
      for (const o of all) {
        if (!o.alive || o === gasing) continue;
        if (o.pos.distanceTo(gasing.pos) < 8) {
          o.clearBuffs();
          effects?.sparks?.(o.pos.clone().setY(1), 0x311b92, 12);
        }
      }
    }
    if (item.effects.timeSlowAll) {
      for (const o of all) {
        if (!o.alive || o === gasing) continue;
        o.applyDebuff('slow', 5);
        o.addBuff({ id: 'timeslow', name: 'Time Slow', icon: '⏱️', duration: 5, effects: { speedMul: 0.4 } });
      }
    }
    if (item.effects.copyEnemy) {
      let best = null;
      let bd = Infinity;
      for (const o of all) {
        if (!o.alive || o === gasing) continue;
        const d = o.pos.distanceToSquared(gasing.pos);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        gasing.addBuff({
          id: 'copy',
          name: `Copy ${best.name}`,
          icon: '📋',
          duration: 10,
          effects: { elementOverride: best.element, atkMul: 1.15 },
        });
      }
    }
    if (item.effects.chaos) {
      const pool = ['power_core', 'vanish_fruit', 'giant_fruit', 'mini_fruit', 'energy_crystal', 'berserk_orb', 'wind_core'];
      const pick = ITEMS[pool[Math.floor(Math.random() * pool.length)]];
      if (pick) this.applyItem(gasing, pick, all, effects);
    }
    if (item.effects.magnet) {
      // handled in main update via gasing.magnet flag
    }

    return leftover;
  }
}

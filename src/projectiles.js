import * as THREE from 'three';

/**
 * Slash waves + ultimate expanding rings
 */
export class AttackSystem {
  constructor(scene) {
    this.scene = scene;
    this.slashes = [];
    this.ultis = [];
  }

  spawnSlash(data) {
    if (!data) return;
    const group = new THREE.Group();
    const color = data.color || 0xffeb3b;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.12, 6, 20),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.65, 16),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    disc.rotation.x = -Math.PI / 2;
    group.add(disc);

    const light = new THREE.PointLight(color, 1.2, 6);
    group.add(light);

    group.position.copy(data.origin);
    this.scene.add(group);

    this.slashes.push({
      mesh: group,
      pos: data.origin.clone(),
      vel: data.dir.clone().normalize().multiplyScalar(data.speed),
      owner: data.owner,
      damage: data.damage,
      life: data.life,
      radius: data.radius,
      hit: new Set(),
    });
  }

  spawnUlti(data) {
    if (!data) return;
    const color = data.color || 0x40c4ff;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.85, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(data.origin);
    this.scene.add(ring);

    // vertical pillars swirl
    const pillars = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 2.5, 0.15),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 })
      );
      p.position.copy(data.origin);
      p.position.y = 1.2;
      this.scene.add(p);
      pillars.push(p);
    }

    this.ultis.push({
      ring,
      pillars,
      origin: data.origin.clone(),
      owner: data.owner,
      damage: data.damage,
      radius: data.radius,
      maxRadius: data.maxRadius,
      life: data.life,
      maxLife: data.life,
      hit: new Set(),
      color,
    });
  }

  update(dt, gasings, effects) {
    // slashes
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.y += 14 * dt;
      s.mesh.scale.multiplyScalar(1 + 0.8 * dt);

      for (const g of gasings) {
        if (!g.alive || g === s.owner || s.hit.has(g.id)) continue;
        const d = Math.hypot(g.pos.x - s.pos.x, g.pos.z - s.pos.z);
        if (d < g.radius + s.radius) {
          s.hit.add(g.id);
          const res = g.takeDamage(s.damage, s.pos, 6, s.owner);
          effects?.sparks(s.pos, s.owner.preset.accent, 14);
          if (res) {
            effects?.damageNumber(g.pos.clone(), res.damage, res.crit);
            // on-hit from owner
            if (s.owner.burnOnHit) g.addDot('burn', 3, 6);
            if (s.owner.poisonOnHit) g.addDot('poison', 4, 5);
            if (s.owner.slowOnHit) g.applyDebuff('slow', 2);
            if (Math.random() < (s.owner.stunOnHit || 0)) g.applyDebuff('stun', 0.5);
            if (res.dead) {
              s.owner.kills++;
              effects?.explode(g.pos.clone().setY(0.8), g.preset.primary);
            }
          }
        }
      }

      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
        this.slashes.splice(i, 1);
      }
    }

    // ultis
    for (let i = this.ultis.length - 1; i >= 0; i--) {
      const u = this.ultis[i];
      u.life -= dt;
      const t = 1 - u.life / u.maxLife;
      const r = THREE.MathUtils.lerp(u.radius, u.maxRadius, t);
      u.ring.scale.setScalar(r / 0.7);
      u.ring.material.opacity = 0.9 * (1 - t);
      u.ring.rotation.z += 6 * dt;

      for (let k = 0; k < u.pillars.length; k++) {
        const ang = (k / u.pillars.length) * Math.PI * 2 + t * 8;
        u.pillars[k].position.x = u.origin.x + Math.sin(ang) * r * 0.9;
        u.pillars[k].position.z = u.origin.z + Math.cos(ang) * r * 0.9;
        u.pillars[k].material.opacity = 0.75 * (1 - t);
      }

      for (const g of gasings) {
        if (!g.alive || g === u.owner || u.hit.has(g.id)) continue;
        const d = Math.hypot(g.pos.x - u.origin.x, g.pos.z - u.origin.z);
        if (d < r + g.radius) {
          u.hit.add(g.id);
          const res = g.takeDamage(u.damage, u.origin, 14, u.owner);
          effects?.clash(g.pos.clone().setY(0.8), u.color, g.preset.accent);
          effects?.addShake(0.35);
          if (res) {
            effects?.damageNumber(g.pos.clone(), res.damage, true);
            if (res.dead) {
              u.owner.kills++;
              effects?.explode(g.pos.clone().setY(0.8), g.preset.primary);
            }
          }
        }
      }

      // follow owner a bit while active
      if (u.owner.alive && u.owner.ultiActive) {
        u.origin.lerp(u.owner.pos, 0.15);
        u.ring.position.x = u.origin.x;
        u.ring.position.z = u.origin.z;
      }

      if (u.life <= 0) {
        this.scene.remove(u.ring);
        u.ring.geometry.dispose();
        u.ring.material.dispose();
        for (const p of u.pillars) {
          this.scene.remove(p);
          p.geometry.dispose();
          p.material.dispose();
        }
        this.ultis.splice(i, 1);
      }
    }
  }

  clear() {
    for (const s of this.slashes) {
      this.scene.remove(s.mesh);
      s.mesh.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    for (const u of this.ultis) {
      this.scene.remove(u.ring);
      u.ring.geometry?.dispose();
      u.ring.material?.dispose();
      for (const p of u.pillars) {
        this.scene.remove(p);
        p.geometry?.dispose();
        p.material?.dispose();
      }
    }
    this.slashes = [];
    this.ultis = [];
  }
}

import * as THREE from 'three';

let _id = 0;

export const TEAM = {
  PLAYER: 'player',
  ENEMY: 'enemy',
};

const PALETTES = {
  player: 0x1565c0,
  enemy: [0xc62828, 0x6a1b9a, 0xef6c00, 0x2e7d32, 0x00838f],
};

/**
 * Traktor bertarung dengan HP, ram, tembakan, invuln frames
 */
export class Tractor {
  /**
   * @param {object} opts
   */
  constructor(opts) {
    this.id = ++_id;
    this.name = opts.name || `Traktor ${this.id}`;
    this.team = opts.team || TEAM.ENEMY;
    this.isPlayer = this.team === TEAM.PLAYER;
    this.isAI = !!opts.isAI;

    this.maxHp = opts.maxHp ?? 100;
    this.hp = this.maxHp;
    this.alive = true;
    this.kills = 0;

    this.pos = opts.pos?.clone?.() || new THREE.Vector3(opts.x || 0, 0, opts.z || 0);
    this.heading = opts.heading ?? 0;
    this.speed = 0;
    this.maxSpeed = opts.maxSpeed ?? 14;
    this.accel = opts.accel ?? 22;
    this.turnSpeed = opts.turnSpeed ?? 2.4;
    this.friction = opts.friction ?? 8;
    this.radius = opts.radius ?? 1.6;
    this.mass = opts.mass ?? 1;

    this.boost = 1; // 0..1 nitro meter
    this.boosting = false;
    this.boostDrain = 0.35;
    this.boostRegen = 0.12;
    this.boostMul = 1.55;

    this.fireCooldown = 0;
    this.fireInterval = opts.fireInterval ?? 0.45;
    this.chargeCooldown = 0;
    this.charging = false;
    this.chargeTimer = 0;

    this.invuln = 0;
    this.hitFlash = 0;
    this.knockVel = new THREE.Vector3();
    this.mesh = null;
    this.originalMats = [];
    this.worldHpBar = null;

    this.color = opts.color ?? (this.isPlayer ? PALETTES.player : PALETTES.enemy[this.id % PALETTES.enemy.length]);

    // AI state
    this.aiTarget = null;
    this.aiThink = 0;
    this.aiStrafe = 0;
  }

  attachMesh(modelRoot) {
    this.mesh = modelRoot;
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.heading;
    this.originalMats = [];
    this.mesh.traverse((o) => {
      if (o.isMesh && o.material) {
        // tint slightly by team
        if (Array.isArray(o.material)) {
          o.material = o.material.map((m) => m.clone());
          o.material.forEach((m) => this.originalMats.push({ mesh: o, mat: m, color: m.color?.clone() }));
        } else {
          o.material = o.material.clone();
          if (o.material.color) {
            this.originalMats.push({ mesh: o, mat: o.material, color: o.material.color.clone() });
            // mild team tint
            o.material.color.lerp(new THREE.Color(this.color), this.isPlayer ? 0.25 : 0.35);
          }
        }
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this._buildWorldHpBar();
  }

  _buildWorldHpBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.22),
      new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, transparent: true, opacity: 0.75 })
    );
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.16),
      new THREE.MeshBasicMaterial({ color: this.isPlayer ? 0x40c4ff : 0xff5252, depthTest: false })
    );
    fill.position.z = 0.01;
    fill.geometry.translate(1.05, 0, 0);
    fill.position.x = -1.05;
    g.add(bg, fill);
    g.position.y = 3.2;
    g.renderOrder = 10;
    this.mesh.add(g);
    this.worldHpBar = { group: g, fill, baseWidth: 2.1 };
  }

  updateHpBar() {
    if (!this.worldHpBar) return;
    const pct = Math.max(0, this.hp / this.maxHp);
    this.worldHpBar.fill.scale.x = Math.max(0.001, pct);
    this.worldHpBar.fill.material.color.set(
      pct > 0.5 ? (this.isPlayer ? 0x69f0ae : 0xff8a80) : pct > 0.25 ? 0xffc107 : 0xff1744
    );
  }

  /** Apply control: forward -1..1, steer -1..1, boost, */
  drive(forward, steer, wantsBoost, dt) {
    if (!this.alive) return;

    if (wantsBoost && this.boost > 0.05) {
      this.boosting = true;
      this.boost = Math.max(0, this.boost - this.boostDrain * dt);
    } else {
      this.boosting = false;
      this.boost = Math.min(1, this.boost + this.boostRegen * dt);
    }

    const maxSp = this.maxSpeed * (this.boosting ? this.boostMul : 1) * (this.charging ? 1.8 : 1);
    const target = forward * maxSp;
    const rate = (Math.abs(target) >= Math.abs(this.speed) ? this.accel : this.friction) * (this.boosting ? 1.35 : 1);
    if (this.speed < target) this.speed = Math.min(target, this.speed + rate * dt);
    else if (this.speed > target) this.speed = Math.max(target, this.speed - rate * dt);

    // turn more when moving
    const turnFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / this.maxSpeed, 0.35, 1);
    this.heading += steer * this.turnSpeed * turnFactor * dt * (this.speed < 0 ? -1 : 1);

    // charge lunge
    if (this.chargeTimer > 0) {
      this.chargeTimer -= dt;
      this.speed = this.maxSpeed * 1.9;
    } else {
      this.charging = false;
    }

    // integrate position
    this.pos.x += Math.sin(this.heading) * this.speed * dt;
    this.pos.z += Math.cos(this.heading) * this.speed * dt;

    // knockback
    this.pos.addScaledVector(this.knockVel, dt);
    this.knockVel.multiplyScalar(Math.max(0, 1 - 6 * dt));

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.chargeCooldown > 0) this.chargeCooldown -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
  }

  tryFire() {
    if (!this.alive || this.fireCooldown > 0) return null;
    this.fireCooldown = this.fireInterval;
    const origin = this.pos.clone();
    origin.y = 1.1;
    origin.x += Math.sin(this.heading) * 2.2;
    origin.z += Math.cos(this.heading) * 2.2;
    const dir = new THREE.Vector3(Math.sin(this.heading), 0.05, Math.cos(this.heading)).normalize();
    return { origin, dir, owner: this, speed: 28, damage: 12, life: 1.8, radius: 0.45 };
  }

  tryCharge() {
    if (!this.alive || this.chargeCooldown > 0) return false;
    this.chargeCooldown = 2.8;
    this.charging = true;
    this.chargeTimer = 0.35;
    return true;
  }

  /**
   * @returns {{ dead: boolean, damage: number } | null}
   */
  takeDamage(amount, fromPos, knockForce = 6) {
    if (!this.alive || this.invuln > 0) return null;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlash = 0.18;
    this.invuln = 0.12;
    this.updateHpBar();

    if (fromPos) {
      const dir = this.pos.clone().sub(fromPos);
      dir.y = 0;
      if (dir.lengthSq() < 0.001) dir.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      dir.normalize();
      this.knockVel.addScaledVector(dir, knockForce / this.mass);
    }

    if (this.hp <= 0) {
      this.alive = false;
      this.speed = 0;
      return { dead: true, damage: amount };
    }
    return { dead: false, damage: amount };
  }

  heal(amount) {
    if (!this.alive) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.updateHpBar();
  }

  syncMesh(dt) {
    if (!this.mesh) return;
    this.mesh.position.x = this.pos.x;
    this.mesh.position.z = this.pos.z;
    this.mesh.position.y = this.alive ? Math.abs(Math.sin(performance.now() * 0.01 * Math.abs(this.speed))) * 0.03 : -0.3;
    this.mesh.rotation.y = this.heading;
    // lean
    this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z || 0, -this.speed * 0.004, 0.2);
    this.mesh.rotation.x = this.boosting ? -0.04 : 0;

    // hit flash red
    const flash = this.hitFlash > 0;
    for (const { mat, color } of this.originalMats) {
      if (!mat.color) continue;
      if (flash) mat.color.set(0xffffff);
      else if (!this.alive) mat.color.set(0x333333);
      else mat.color.copy(color).lerp(new THREE.Color(this.color), this.isPlayer ? 0.25 : 0.35);
    }

    // billboard-ish HP: face camera done in main via lookAt
    if (this.worldHpBar) {
      this.worldHpBar.group.visible = this.alive;
    }

    if (!this.alive) {
      this.mesh.rotation.z = 0.5;
      this.mesh.rotation.x = 0.2;
    }
  }

  /** Velocity vector for ram damage */
  velocity() {
    return new THREE.Vector3(Math.sin(this.heading) * this.speed, 0, Math.cos(this.heading) * this.speed).add(
      this.knockVel
    );
  }

  frontPoint(dist = 1.8) {
    return new THREE.Vector3(
      this.pos.x + Math.sin(this.heading) * dist,
      0,
      this.pos.z + Math.cos(this.heading) * dist
    );
  }
}

/**
 * Resolve circle collision + ram damage
 */
export function resolveTractorCollision(a, b, effects) {
  if (!a.alive || !b.alive) return;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  const minDist = a.radius + b.radius;
  if (dist >= minDist || dist < 0.0001) return;

  // separate
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;
  const totalMass = a.mass + b.mass;
  a.pos.x -= nx * overlap * (b.mass / totalMass);
  a.pos.z -= nz * overlap * (b.mass / totalMass);
  b.pos.x += nx * overlap * (a.mass / totalMass);
  b.pos.z += nz * overlap * (a.mass / totalMass);

  // relative velocity along normal
  const va = a.velocity();
  const vb = b.velocity();
  const rvx = va.x - vb.x;
  const rvz = va.z - vb.z;
  const rel = rvx * nx + rvz * nz;

  // elastic-ish bounce
  const restitution = 0.35;
  const impulse = (-(1 + restitution) * rel) / (1 / a.mass + 1 / b.mass);
  a.knockVel.x -= (impulse / a.mass) * nx * 0.4;
  a.knockVel.z -= (impulse / a.mass) * nz * 0.4;
  b.knockVel.x += (impulse / b.mass) * nx * 0.4;
  b.knockVel.z += (impulse / b.mass) * nz * 0.4;

  const impactSpeed = Math.abs(rel);
  if (impactSpeed < 3.5) {
    // light bump dust only
    if (impactSpeed > 1.5) {
      effects?.dust(new THREE.Vector3((a.pos.x + b.pos.x) / 2, 0, (a.pos.z + b.pos.z) / 2), 4);
    }
    return;
  }

  // Who is ramming whom: higher speed toward other
  const aToward = va.x * nx + va.z * nz; // a vel toward b
  const bToward = -(vb.x * nx + vb.z * nz); // b vel toward a

  const mid = new THREE.Vector3((a.pos.x + b.pos.x) / 2, 1, (a.pos.z + b.pos.z) / 2);
  effects?.dust(mid, 12);
  effects?.hitBurst(mid, 0xffab40, 10);
  effects?.addShake(Math.min(0.45, impactSpeed * 0.02));

  // damage based on impact + charge bonus
  const base = impactSpeed * 1.8;
  if (aToward > 2 && aToward >= bToward * 0.7) {
    const mul = a.charging ? 1.75 : a.boosting ? 1.35 : 1;
    const dmg = base * mul * (a.mass / b.mass);
    applyHit(b, dmg, a, mid, effects);
  }
  if (bToward > 2 && bToward >= aToward * 0.7) {
    const mul = b.charging ? 1.75 : b.boosting ? 1.35 : 1;
    const dmg = base * mul * (b.mass / a.mass);
    applyHit(a, dmg, b, mid, effects);
  }
}

function applyHit(victim, dmg, attacker, mid, effects) {
  const amount = Math.min(45, Math.max(4, dmg));
  const res = victim.takeDamage(amount, attacker.pos, 8 + amount * 0.15);
  if (!res) return;
  effects?.hitBurst(mid, 0xff1744, 14);
  effects?.damageNumber(victim.pos.clone(), res.damage, amount > 22);
  if (res.dead) {
    attacker.kills++;
    effects?.explode(victim.pos.clone().setY(1));
  }
}

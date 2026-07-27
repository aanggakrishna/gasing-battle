import * as THREE from 'three';
import { createGasingMesh, GASING_PRESETS } from './gasingMesh.js';

let _id = 0;
export { GASING_PRESETS };

/**
 * Status/buff stack
 */
export class Gasing {
  constructor(opts = {}) {
    this.id = ++_id;
    this.preset = opts.preset || GASING_PRESETS[0];
    this.name = opts.name || this.preset.name;
    this.isPlayer = !!opts.isPlayer;
    this.isAI = !!opts.isAI;
    this.element = this.preset.element || 'wind';

    const t = this.preset.type;
    // Spin pool 4x original baseline (200/240/280 ×2 twice)
    this.maxSpin = opts.maxSpin ?? (t === 'stamina' ? 560 : t === 'defense' ? 480 : 400);
    this.spin = this.maxSpin;
    this.alive = true;
    this.fallen = false; // keluar arena
    this.kills = 0;

    this.pos = new THREE.Vector3(opts.x || 0, 0, opts.z || 0);
    this.heading = opts.heading ?? 0;
    this.moveSpeed = 0;
    this.baseMaxMove = opts.maxMove ?? (t === 'attack' ? 13 : t === 'defense' ? 9 : 10);
    this.maxMove = this.baseMaxMove;
    this.accel = 28;
    this.friction = 14;
    this.baseRadius = opts.radius ?? 1.15;
    this.radius = this.baseRadius;
    this.baseMass = t === 'defense' ? 1.35 : t === 'attack' ? 0.9 : 1;
    this.mass = this.baseMass;

    this.spinVel = t === 'stamina' ? 22 : t === 'attack' ? 28 : 18;
    this.spinAngle = Math.random() * Math.PI * 2;
    this.wobble = 0;
    this.baseScale = 1.15;
    this.sizeMul = 1;

    this.ulti = 0;
    this.ultiReady = false;
    this.dashCooldown = 0;
    this.slashCooldown = 0;
    this.skillCooldown = 0;
    this.ultiCooldown = 0;
    this.invuln = 0;
    this.hitFlash = 0;
    this.knockVel = new THREE.Vector3();
    /** Impulse knock terakhir dari serangan (untuk vault tembok) */
    this._hitKnockImpulse = 0;
    this._hitKnockTimer = 0;
    this._wallVault = false;
    this._ejectY = 0;
    this.dashing = false;
    this.dashTimer = 0;
    this.ultiActive = false;
    this.ultiTimer = 0;
    this.stunned = 0;
    this.silenced = 0;
    this.blinded = 0;

    // Combat multipliers (recomputed from buffs)
    this.atkMul = 1;
    this.defMul = 1;
    this.dmgTakenMul = 1;
    this.speedMul = 1;
    this.spinSpeedMul = 1;
    this.drainMul = 1;
    this.knockMul = 1; // knock received
    this.knockOutMul = 1; // knock dealt
    this.critChance = 0.08;
    this.pierce = 0;
    this.reflect = 0;
    this.barrier = 0;
    this.oneHitShield = false;
    this.phoenix = false;
    this.phoenixUsed = false;
    this.vanish = false;
    this.antiStun = false;
    this.nextHitMul = 1;
    this.skillBoost = 1;
    this.doubleCast = false;
    this.cdMul = 1;
    this.regen = 0;
    this.selfDrain = 0;
    this.burnOnHit = false;
    this.stunOnHit = 0;
    this.poisonOnHit = false;
    this.slowOnHit = false;
    this.weakenOnHit = false;
    this.breakOnHit = false;
    this.silenceOnHit = false;
    this.drainOnHit = false;
    this.curseOnHit = false;
    this.blindOnHit = false;
    this.rage = false;
    this.magnet = false;
    this.awaken = false;
    this.thornReflect = false; // leone skill

    /** @type {{id:string,name:string,icon:string,t:number,max:number,effects:object}[]} */
    this.buffs = [];
    /** @type {{type:string,t:number,dps?:number,mul?:number}[]} */
    this.dots = []; // burn, poison

    this.aiTarget = null;
    this.aiThink = 0;
    this.aiStrafe = 1;

    this.mesh = null;
    this.spinRoot = null;
    this.worldBar = null;
    this._vx = 0;
    this._vz = 0;
  }

  buildMesh() {
    this.mesh = new THREE.Group();
    this.spinRoot = createGasingMesh(this.preset, this.baseScale);
    this.mesh.add(this.spinRoot);
    this.mesh.position.copy(this.pos);
    this._buildWorldBar();
    return this.mesh;
  }

  _buildWorldBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, transparent: true, opacity: 0.75 })
    );
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.12),
      new THREE.MeshBasicMaterial({ color: this.isPlayer ? 0x40c4ff : 0xff5252, depthTest: false })
    );
    fill.geometry.translate(0.95, 0, 0);
    fill.position.set(-0.95, 0, 0.01);
    g.add(bg, fill);
    g.position.y = 2.4;
    g.renderOrder = 10;
    this.mesh.add(g);
    this.worldBar = { group: g, fill };
  }

  updateSpinBar() {
    if (!this.worldBar) return;
    const pct = Math.max(0, this.spin / this.maxSpin);
    this.worldBar.fill.scale.x = Math.max(0.001, pct);
    this.worldBar.fill.material.color.set(
      pct > 0.5 ? (this.isPlayer ? 0x69f0ae : 0xff8a80) : pct > 0.25 ? 0xffc107 : 0xff1744
    );
  }

  recomputeStats() {
    this.atkMul = 1;
    this.defMul = 1;
    this.dmgTakenMul = 1;
    this.speedMul = 1;
    this.spinSpeedMul = 1;
    this.drainMul = 1;
    this.knockMul = 1;
    this.knockOutMul = 1;
    this.critChance = 0.08;
    this.pierce = 0;
    this.reflect = 0;
    this.regen = 0;
    this.selfDrain = 0;
    this.burnOnHit = false;
    this.stunOnHit = 0;
    this.poisonOnHit = false;
    this.slowOnHit = false;
    this.weakenOnHit = false;
    this.breakOnHit = false;
    this.silenceOnHit = false;
    this.drainOnHit = false;
    this.curseOnHit = false;
    this.blindOnHit = false;
    this.rage = false;
    this.magnet = false;
    this.vanish = false;
    this.antiStun = false;
    this.skillBoost = 1;
    this.cdMul = 1;
    this.awaken = false;
    this.thornReflect = false;
    this.sizeMul = 1;
    let massMul = 1;
    let radiusMul = 1;
    this.element = this.preset.element;

    for (const b of this.buffs) {
      const e = b.effects || {};
      if (e.atkMul) this.atkMul *= e.atkMul;
      if (e.defMul) this.defMul *= e.defMul;
      if (e.dmgTakenMul) this.dmgTakenMul *= e.dmgTakenMul;
      if (e.speedMul) this.speedMul *= e.speedMul;
      if (e.spinMul) this.spinSpeedMul *= e.spinMul;
      if (e.drainMul) this.drainMul *= e.drainMul;
      if (e.knockMul != null) this.knockMul *= e.knockMul;
      if (e.knockOutMul) this.knockOutMul *= e.knockOutMul;
      if (e.critChance) this.critChance += e.critChance;
      if (e.pierce) this.pierce = Math.max(this.pierce, e.pierce);
      if (e.reflect) this.reflect = Math.max(this.reflect, e.reflect);
      if (e.regen) this.regen += e.regen;
      if (e.selfDrain) this.selfDrain += e.selfDrain;
      if (e.burnOnHit) this.burnOnHit = true;
      if (e.stunOnHit) this.stunOnHit = Math.max(this.stunOnHit, e.stunOnHit);
      if (e.poisonOnHit) this.poisonOnHit = true;
      if (e.slowOnHit) this.slowOnHit = true;
      if (e.weakenOnHit) this.weakenOnHit = true;
      if (e.breakOnHit) this.breakOnHit = true;
      if (e.silenceOnHit) this.silenceOnHit = true;
      if (e.drainOnHit) this.drainOnHit = true;
      if (e.curseOnHit) this.curseOnHit = true;
      if (e.blindOnHit) this.blindOnHit = true;
      if (e.rage) this.rage = true;
      if (e.magnet) this.magnet = true;
      if (e.vanish) this.vanish = true;
      if (e.antiStun) this.antiStun = true;
      if (e.skillBoost) this.skillBoost *= e.skillBoost;
      if (e.cdMul) this.cdMul *= e.cdMul;
      if (e.awaken) this.awaken = true;
      if (e.thorn) this.thornReflect = true;
      if (e.elementOverride) this.element = e.elementOverride;
      if (e.sizeMul) this.sizeMul *= e.sizeMul;
      if (e.massMul) massMul *= e.massMul;
      if (e.radiusMul) radiusMul *= e.radiusMul;
      if (e.nextHitMul && this.nextHitMul <= 1) this.nextHitMul = e.nextHitMul;
      if (e.doubleCast) this.doubleCast = true;
      if (e.phoenix) this.phoenix = true;
      if (e.oneHitShield) this.oneHitShield = true;
    }

    if (this.rage) {
      const missing = 1 - this.spin / this.maxSpin;
      this.atkMul *= 1 + missing * 0.9;
    }

    this.maxMove = this.baseMaxMove * this.speedMul;
    this.mass = this.baseMass * massMul;
    this.radius = this.baseRadius * this.sizeMul * radiusMul;
  }

  addBuff(itemOrBuff, durationOverride) {
    const id = itemOrBuff.id || itemOrBuff.name;
    // refresh same id
    this.buffs = this.buffs.filter((b) => b.id !== id);
    const dur = durationOverride ?? itemOrBuff.duration ?? 8;
    const effects = { ...(itemOrBuff.effects || {}) };

    if (effects.barrier) {
      this.barrier += effects.barrier;
      delete effects.barrier;
    }
    if (effects.healSpin) {
      this.spin = Math.min(this.maxSpin, this.spin + effects.healSpin);
      delete effects.healSpin;
    }
    if (effects.ultiCharge) {
      this.addUlti(effects.ultiCharge);
      delete effects.ultiCharge;
    }
    if (effects.resetDash) {
      this.dashCooldown = 0;
      delete effects.resetDash;
    }
    if (effects.resetSkills) {
      this.dashCooldown = 0;
      this.slashCooldown = 0;
      this.skillCooldown = 0;
      delete effects.resetSkills;
    }
    if (effects.secondWind) {
      if (this.spin / this.maxSpin < 0.3) this.spin = Math.min(this.maxSpin, this.spin + 80);
      delete effects.secondWind;
    }
    if (effects.godFragment) {
      const t = this.preset.type;
      if (t === 'attack') Object.assign(effects, { atkMul: 1.5, pierce: 0.2 });
      else if (t === 'defense') Object.assign(effects, { defMul: 1.6, barrier: 30 });
      else Object.assign(effects, { regen: 8, drainMul: 0.5 });
      delete effects.godFragment;
    }

    // Instant-only effects handled by caller (teleport, cyclone, void, chaos)
    const hasTimed =
      Object.keys(effects).filter(
        (k) =>
          !['teleport', 'cyclone', 'voidPurge', 'chaos', 'instantDash', 'timeSlowAll', 'copyEnemy'].includes(k)
      ).length > 0;

    if (hasTimed && dur > 0.15) {
      this.buffs.push({
        id,
        name: itemOrBuff.name || id,
        icon: itemOrBuff.icon || '✨',
        t: dur,
        max: dur,
        effects,
      });
    } else if (Object.keys(effects).length) {
      // short buffs still register if useful
      this.buffs.push({
        id,
        name: itemOrBuff.name || id,
        icon: itemOrBuff.icon || '✨',
        t: Math.max(dur, 0.5),
        max: Math.max(dur, 0.5),
        effects,
      });
    }

    this.recomputeStats();
    this.updateSpinBar();
    return effects; // leftover for instant world effects
  }

  clearBuffs() {
    this.buffs = [];
    this.doubleCast = false;
    this.nextHitMul = 1;
    this.recomputeStats();
  }

  addDot(type, duration, dps) {
    this.dots.push({ type, t: duration, dps });
  }

  applyDebuff(type, duration = 3) {
    if (type === 'slow') this.addBuff({ id: 'debuff_slow', name: 'Slow', icon: '🐢', duration, effects: { speedMul: 0.55 } });
    if (type === 'weaken') this.addBuff({ id: 'debuff_weak', name: 'Weak', icon: '💔', duration, effects: { atkMul: 0.7 } });
    if (type === 'break') this.addBuff({ id: 'debuff_break', name: 'Break', icon: '🔨', duration, effects: { defMul: 0.65 } });
    if (type === 'silence') this.silenced = Math.max(this.silenced, duration);
    if (type === 'blind') this.blinded = Math.max(this.blinded, duration);
    if (type === 'stun' && !this.antiStun) this.stunned = Math.max(this.stunned, duration);
  }

  drive(inputX, inputZ, dt) {
    if (!this.alive) return;
    if (this.stunned > 0) {
      this.stunned -= dt;
      this._vx *= 0.9;
      this._vz *= 0.9;
      this._tickPassive(dt);
      return;
    }

    const len = Math.hypot(inputX, inputZ);
    if (len > 0.01) {
      const nx = inputX / len;
      const nz = inputZ / len;
      this.heading = Math.atan2(nx, nz);
      this._vx += nx * this.accel * dt;
      this._vz += nz * this.accel * dt;
    }

    const maxSp = this.maxMove * (this.dashing ? 2.4 : 1) * (this.ultiActive ? 1.35 : 1);
    const sp = Math.hypot(this._vx, this._vz);
    if (sp > maxSp) {
      this._vx = (this._vx / sp) * maxSp;
      this._vz = (this._vz / sp) * maxSp;
    }
    if (len < 0.01) {
      const f = Math.exp(-this.friction * dt);
      this._vx *= f;
      this._vz *= f;
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this._vx = Math.sin(this.heading) * this.maxMove * 2.6;
      this._vz = Math.cos(this.heading) * this.maxMove * 2.6;
      if (this.dashTimer <= 0) this.dashing = false;
    }

    if (this.ultiTimer > 0) {
      this.ultiTimer -= dt;
      if (this.ultiTimer <= 0) this.ultiActive = false;
    }

    // Saat vault lewat tembok, posisi diurus arena — jangan double-integrate kuat
    if (!this._wallVault) {
      this.pos.x += this._vx * dt + this.knockVel.x * dt;
      this.pos.z += this._vz * dt + this.knockVel.z * dt;
    }
    this.knockVel.multiplyScalar(Math.max(0, 1 - 7 * dt));
    this.moveSpeed = Math.hypot(this._vx, this._vz);

    if (this._hitKnockTimer > 0) this._hitKnockTimer -= dt;
    else this._hitKnockImpulse = 0;

    this._tickPassive(dt);
  }

  _tickPassive(dt) {
    const drain = 1.15 * dt * this.drainMul * (this.ultiActive ? 0.5 : 1) * (this.dashing ? 1.3 : 1);
    this.spin = Math.max(0, this.spin - drain);

    if (this.regen > 0) this.spin = Math.min(this.maxSpin, this.spin + this.regen * dt);
    if (this.selfDrain > 0) this.spin = Math.max(0, this.spin - this.selfDrain * dt);

    for (let i = this.dots.length - 1; i >= 0; i--) {
      const d = this.dots[i];
      d.t -= dt;
      this.spin = Math.max(0, this.spin - (d.dps || 0) * dt);
      if (d.t <= 0) this.dots.splice(i, 1);
    }

    for (let i = this.buffs.length - 1; i >= 0; i--) {
      this.buffs[i].t -= dt;
      if (this.buffs[i].t <= 0) {
        if (this.buffs[i].effects?.doubleCast) this.doubleCast = false;
        this.buffs.splice(i, 1);
        this.recomputeStats();
      }
    }

    const spinMul = (0.35 + 0.65 * (this.spin / this.maxSpin)) * this.spinSpeedMul;
    this.spinAngle += this.spinVel * spinMul * (this.ultiActive ? 2.2 : 1) * dt;
    this.wobble = (1 - this.spin / this.maxSpin) * 0.35;

    const cd = this.cdMul;
    if (this.dashCooldown > 0) this.dashCooldown -= dt / cd;
    if (this.slashCooldown > 0) this.slashCooldown -= dt / cd;
    if (this.skillCooldown > 0) this.skillCooldown -= dt / cd;
    if (this.ultiCooldown > 0) this.ultiCooldown -= dt / cd;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.silenced > 0) this.silenced -= dt;
    if (this.blinded > 0) this.blinded -= dt;

    this.addUlti(0.018 * dt);

    if (this.spin <= 0) this._onSpinZero();
    this.updateSpinBar();
  }

  _onSpinZero() {
    if (this.phoenix && !this.phoenixUsed) {
      this.phoenixUsed = true;
      this.phoenix = false;
      this.buffs = this.buffs.filter((b) => !b.effects?.phoenix);
      this.spin = this.maxSpin * 0.4;
      this.invuln = 1.2;
      this.recomputeStats();
      return;
    }
    this.spin = 0;
    this.alive = false;
    this._vx = 0;
    this._vz = 0;
  }

  fallOut() {
    if (!this.alive) return;
    this.fallen = true;
    this.alive = false;
    this.spin = 0;
    this._vx = 0;
    this._vz = 0;
  }

  addUlti(amount) {
    if (!this.alive || this.ultiActive) return;
    this.ulti = Math.min(1, this.ulti + amount);
    this.ultiReady = this.ulti >= 1;
  }

  tryDash() {
    if (!this.alive || this.dashCooldown > 0 || this.stunned > 0 || this.silenced > 0) return false;
    this.dashCooldown = 1.4;
    this.dashing = true;
    this.dashTimer = 0.28;
    this.spin = Math.max(0, this.spin - 3 * this.drainMul);
    return true;
  }

  trySlash() {
    if (!this.alive || this.slashCooldown > 0 || this.stunned > 0 || this.silenced > 0) return null;
    this.slashCooldown = 0.7;
    this.spin = Math.max(0, this.spin - 2 * this.drainMul);
    this.addUlti(0.04);
    let dmg = (this.preset.type === 'attack' ? 16 : 12) * this.atkMul * this.skillBoost;
    if (this.nextHitMul > 1) {
      dmg *= this.nextHitMul;
      this.nextHitMul = 1;
      this.buffs = this.buffs.filter((b) => !b.effects?.nextHitMul);
      this.recomputeStats();
    }
    return {
      kind: 'slash',
      origin: this.pos.clone().setY(0.6),
      dir: new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)),
      owner: this,
      speed: 16,
      damage: dmg,
      life: 0.55,
      radius: 0.9 * this.sizeMul,
      color: this.preset.accent,
      element: this.element,
    };
  }

  /** Element skill aktif (karakter) */
  tryElementSkill(others, effects) {
    if (!this.alive || this.skillCooldown > 0 || this.stunned > 0 || this.silenced > 0) return null;
    const boost = this.skillBoost;
    this.skillCooldown = 5.5;
    this.addUlti(0.1);

    const cast = () => this._castSkill(others, effects, boost);
    cast();
    if (this.doubleCast) {
      this.doubleCast = false;
      this.buffs = this.buffs.filter((b) => !b.effects?.doubleCast);
      setTimeout(() => {
        if (this.alive) this._castSkill(others, effects, boost * 0.85);
      }, 200);
    }
    return this.preset.skillId;
  }

  _castSkill(others, effects, boost = 1) {
    const id = this.preset.skillId;
    const pos = this.pos.clone().setY(0.6);

    if (id === 'gale_dash') {
      this.tryDash();
      this.dashTimer = 0.4;
      this.dashing = true;
      this.addBuff({ id: 'gale', name: 'Gale', icon: '💨', duration: 2, effects: { speedMul: 1.4, knockOutMul: 1.5 } });
      effects?.spawnRing?.(pos, 0x80deea, 1, 0.4, 8);
    } else if (id === 'thorn_guard') {
      this.addBuff({
        id: 'thorn',
        name: 'Thorn Guard',
        icon: '🌿',
        duration: 4,
        effects: { defMul: 1.5, reflect: 0.35, thorn: true, barrier: 25 },
      });
      effects?.spawnRing?.(pos, 0x66bb6a, 1.2, 0.5, 5);
    } else if (id === 'flame_burst') {
      effects?.explode?.(pos, 0xff5722);
      for (const o of others) {
        if (!o.alive || o === this) continue;
        if (o.pos.distanceTo(this.pos) < 6 * boost) {
          this._dealHit(o, 22 * boost, effects, { burn: true });
        }
      }
    } else if (id === 'tide_regen') {
      this.spin = Math.min(this.maxSpin, this.spin + 35 * boost);
      this.addBuff({ id: 'tide', name: 'Tide', icon: '💧', duration: 5, effects: { regen: 8 } });
      for (const o of others) {
        if (!o.alive || o === this) continue;
        if (o.pos.distanceTo(this.pos) < 7) o.applyDebuff('slow', 3);
      }
      effects?.spawnRing?.(pos, 0x2196f3, 1.5, 0.5, 6);
    } else if (id === 'quake_slam') {
      this.addBuff({
        id: 'quake',
        name: 'Quake',
        icon: '🪨',
        duration: 4,
        effects: { sizeMul: 1.55, massMul: 1.7, atkMul: 1.3 },
      });
      for (const o of others) {
        if (!o.alive || o === this) continue;
        if (o.pos.distanceTo(this.pos) < 5.5) {
          this._dealHit(o, 18 * boost, effects, { stun: 0.8 });
        }
      }
      effects?.addShake?.(0.4);
      effects?.spawnRing?.(pos, 0x8d6e63, 1, 0.55, 7);
    } else if (id === 'thunder_strike') {
      let target = null;
      let best = Infinity;
      for (const o of others) {
        if (!o.alive || o === this) continue;
        const d = o.pos.distanceToSquared(this.pos);
        if (d < best && d < 12 * 12) {
          best = d;
          target = o;
        }
      }
      if (target) {
        this._dealHit(target, 28 * boost, effects, { stun: 1.0 });
        effects?.sparks?.(target.pos.clone().setY(1), 0xffeb3b, 25);
        // chain
        for (const o of others) {
          if (!o.alive || o === this || o === target) continue;
          if (o.pos.distanceTo(target.pos) < 5) {
            this._dealHit(o, 14 * boost, effects, { stun: 0.4 });
            effects?.sparks?.(o.pos.clone().setY(1), 0xffee58, 12);
          }
        }
      }
    }
  }

  tryUlti() {
    if (!this.alive || !this.ultiReady || this.ultiCooldown > 0 || this.silenced > 0) return null;
    this.ulti = 0;
    this.ultiReady = false;
    this.ultiCooldown = 1.2;
    this.ultiActive = true;
    this.ultiTimer = 2.5;
    this.spin = Math.min(this.maxSpin, this.spin + 18);
    this.invuln = 0.4;
    return {
      kind: 'ulti',
      origin: this.pos.clone().setY(0.5),
      owner: this,
      damage: (this.preset.type === 'attack' ? 38 : 30) * this.atkMul * this.skillBoost,
      radius: 2.2,
      maxRadius: 9,
      life: 0.9,
      color: this.preset.primary,
      element: this.element,
    };
  }

  _dealHit(victim, baseDmg, effects, opts = {}) {
    const res = victim.takeDamage(baseDmg, this.pos, 7, this);
    if (!res) return;
    effects?.damageNumber?.(victim.pos.clone(), res.damage, res.crit);
    if (opts.burn || this.burnOnHit) victim.addDot('burn', 3, 6);
    if (opts.stun) victim.applyDebuff('stun', opts.stun);
    if (Math.random() < this.stunOnHit) victim.applyDebuff('stun', 0.6);
    if (this.poisonOnHit) victim.addDot('poison', 4, 5);
    if (this.slowOnHit) victim.applyDebuff('slow', 2.5);
    if (this.weakenOnHit) victim.applyDebuff('weaken', 3);
    if (this.breakOnHit) victim.applyDebuff('break', 3);
    if (this.silenceOnHit) victim.applyDebuff('silence', 2.5);
    if (this.drainOnHit) {
      const steal = 8;
      victim.spin = Math.max(0, victim.spin - steal);
      this.spin = Math.min(this.maxSpin, this.spin + steal * 0.6);
    }
    if (this.curseOnHit) {
      const types = ['slow', 'weaken', 'break', 'blind'];
      victim.applyDebuff(types[Math.floor(Math.random() * types.length)], 2.5);
    }
    if (this.blindOnHit) victim.applyDebuff('blind', 2);
    if (res.dead) {
      this.kills++;
      effects?.explode?.(victim.pos.clone().setY(0.8), victim.preset.primary);
    }
  }

  takeDamage(amount, fromPos, knockForce = 6, attacker = null) {
    if (!this.alive || this.invuln > 0 || this.vanish) return null;

    if (this.oneHitShield) {
      this.oneHitShield = false;
      this.buffs = this.buffs.filter((b) => !b.effects?.oneHitShield);
      this.invuln = 0.3;
      this.recomputeStats();
      return { dead: false, damage: 0, blocked: true };
    }

    let dmg = amount;
    // pierce reduces effective defense
    const defFactor = 1 / (this.defMul * (1 - (attacker?.pierce || 0) * 0.5));
    dmg *= defFactor * this.dmgTakenMul;

    let crit = false;
    if (attacker && Math.random() < (attacker.critChance || 0)) {
      dmg *= 1.75;
      crit = true;
    }

    if (this.barrier > 0) {
      const absorb = Math.min(this.barrier, dmg);
      this.barrier -= absorb;
      dmg -= absorb;
    }

    this.spin = Math.max(0, this.spin - dmg);
    this.hitFlash = 0.18;
    this.invuln = 0.08;
    this.addUlti(dmg * 0.006);

    const knockScale = knockForce * this.knockMul;
    const impulse = knockScale / Math.max(0.35, this.mass);
    // Catat impulse serangan (bukan nabrak tembok sendiri)
    if (attacker && impulse > 0.5) {
      this._hitKnockImpulse = Math.max(this._hitKnockImpulse, impulse);
      this._hitKnockTimer = 0.35;
    }
    if (fromPos) {
      const dir = this.pos.clone().sub(fromPos);
      dir.y = 0;
      if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
      dir.normalize();
      this.knockVel.addScaledVector(dir, impulse);
    }

    if (attacker && (this.reflect > 0 || this.thornReflect) && !attacker.vanish) {
      const refl = dmg * Math.max(this.reflect, this.thornReflect ? 0.2 : 0);
      if (refl > 0.5) {
        attacker.spin = Math.max(0, attacker.spin - refl * 0.5);
        attacker.updateSpinBar();
      }
    }

    this.updateSpinBar();
    if (this.spin <= 0) {
      this._onSpinZero();
      return { dead: !this.alive, damage: dmg, crit };
    }
    return { dead: false, damage: dmg, crit };
  }

  velocity() {
    return new THREE.Vector3(this._vx || 0, 0, this._vz || 0).add(this.knockVel);
  }

  syncMesh() {
    if (!this.mesh) return;
    this.mesh.position.x = this.pos.x;
    this.mesh.position.z = this.pos.z;
    let y = 0;
    if (!this.alive) y = this.fallen ? -1.5 : 0.15;
    else if (this._wallVault) y = Math.max(0, this._ejectY || 0);
    this.mesh.position.y = y;
    this.mesh.scale.setScalar(this.sizeMul);

    if (this.spinRoot) {
      this.spinRoot.rotation.y = this.spinAngle;
      this.spinRoot.rotation.x = Math.sin(performance.now() * 0.02) * this.wobble;
      this.spinRoot.rotation.z = Math.cos(performance.now() * 0.017) * this.wobble * 0.8;

      if (!this.alive) {
        this.spinRoot.rotation.x = this.fallen ? Math.PI : Math.PI / 2;
      }

      // vanish transparency
      this.spinRoot.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of mats) {
          if (this.vanish) {
            mat.transparent = true;
            mat.opacity = this.isPlayer ? 0.35 : 0.15;
            mat.depthWrite = false;
          } else if (mat.userData._wasVanish) {
            mat.opacity = 1;
            mat.depthWrite = true;
          }
          if (this.vanish) mat.userData._wasVanish = true;

          if (mat.emissive) {
            if (this.hitFlash > 0) {
              mat.emissive.setHex(0xffffff);
              mat.emissiveIntensity = 1.3;
            } else if (this.awaken) {
              mat.emissive.setHex(this.preset.accent);
              mat.emissiveIntensity = 0.45;
            }
          }
        }
      });

      if (this.spinRoot.userData.blur) {
        const b = this.spinRoot.userData.blur;
        b.scale.setScalar(1 + (this.moveSpeed / Math.max(1, this.maxMove)) * 0.4);
        b.material.opacity = this.vanish ? 0.05 : 0.12 + (this.spin / this.maxSpin) * 0.15;
      }
    }

    if (this.worldBar) {
      this.worldBar.group.visible = this.alive;
      this.worldBar.group.position.y = 2.4 * this.sizeMul;
    }
  }
}

export function resolveGasingCollision(a, b, effects) {
  if (!a.alive || !b.alive) return;
  if (a.vanish || b.vanish) return; // ghost pass-through / no hit

  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  const minD = a.radius + b.radius;
  if (dist >= minD || dist < 1e-4) return;

  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minD - dist;
  const tm = a.mass + b.mass;
  a.pos.x -= nx * overlap * (b.mass / tm);
  a.pos.z -= nz * overlap * (a.mass / tm);
  b.pos.x += nx * overlap * (a.mass / tm);
  b.pos.z += nz * overlap * (b.mass / tm);

  const va = a.velocity();
  const vb = b.velocity();
  const rel = (va.x - vb.x) * nx + (va.z - vb.z) * nz;
  const impulse = (-(1 + 0.4) * rel) / (1 / a.mass + 1 / b.mass);
  a.knockVel.x -= (impulse / a.mass) * nx * 0.5 * a.knockMul;
  a.knockVel.z -= (impulse / a.mass) * nz * 0.5 * a.knockMul;
  b.knockVel.x += (impulse / b.mass) * nx * 0.5 * b.knockMul;
  b.knockVel.z += (impulse / b.mass) * nz * 0.5 * b.knockMul;

  const impact = Math.abs(rel) + Math.abs(a.spinVel - b.spinVel) * 0.15;
  if (impact < 2.5 && !a.dashing && !b.dashing && !a.ultiActive && !b.ultiActive) {
    if (impact > 1) effects?.sparks?.(new THREE.Vector3((a.pos.x + b.pos.x) / 2, 0.6, (a.pos.z + b.pos.z) / 2), a.preset.accent, 6);
    return;
  }

  const mid = new THREE.Vector3((a.pos.x + b.pos.x) / 2, 0.7, (a.pos.z + b.pos.z) / 2);
  effects?.clash?.(mid, a.preset.primary, b.preset.primary);
  effects?.addShake?.(Math.min(0.5, impact * 0.025));

  const aPower =
    (Math.max(0, va.x * nx + va.z * nz) + (a.dashing ? 10 : 0) + (a.ultiActive ? 14 : 0)) *
    a.atkMul *
    a.knockOutMul *
    (a.preset.type === 'attack' ? 1.25 : 1) *
    (0.5 + 0.5 * (a.spin / a.maxSpin));
  const bPower =
    (Math.max(0, -(vb.x * nx + vb.z * nz)) + (b.dashing ? 10 : 0) + (b.ultiActive ? 14 : 0)) *
    b.atkMul *
    b.knockOutMul *
    (b.preset.type === 'attack' ? 1.25 : 1) *
    (0.5 + 0.5 * (b.spin / b.maxSpin));

  if (aPower > 2) hitFromClash(b, a, aPower * 1.6 + impact * 0.8, mid, effects);
  if (bPower > 2) hitFromClash(a, b, bPower * 1.6 + impact * 0.8, mid, effects);
}

function hitFromClash(victim, attacker, raw, mid, effects) {
  let dmg = Math.min(50, Math.max(5, raw));
  if (attacker.nextHitMul > 1) {
    dmg *= attacker.nextHitMul;
    attacker.nextHitMul = 1;
  }
  // Knock lebih kuat di tepi arena agar ring-out lewat atas tembok mungkin
  const knock = (10 + dmg * 0.22) * (attacker.knockOutMul || 1) * (attacker.dashing ? 1.25 : 1) * (attacker.ultiActive ? 1.35 : 1);
  const res = victim.takeDamage(dmg, attacker.pos, knock, attacker);
  if (!res) return;
  effects?.sparks?.(mid, attacker.preset.accent, 18);
  effects?.damageNumber?.(victim.pos.clone(), res.damage, res.crit || dmg > 22);
  attacker.addUlti(0.08);

  // on-hit effects
  if (attacker.burnOnHit) victim.addDot('burn', 3, 6);
  if (Math.random() < attacker.stunOnHit) victim.applyDebuff('stun', 0.55);
  if (attacker.poisonOnHit) victim.addDot('poison', 4, 5);
  if (attacker.slowOnHit) victim.applyDebuff('slow', 2.2);
  if (attacker.weakenOnHit) victim.applyDebuff('weaken', 2.5);
  if (attacker.breakOnHit) victim.applyDebuff('break', 2.5);
  if (attacker.silenceOnHit) victim.applyDebuff('silence', 2);
  if (attacker.drainOnHit) {
    victim.spin = Math.max(0, victim.spin - 8);
    attacker.spin = Math.min(attacker.maxSpin, attacker.spin + 5);
  }
  if (attacker.curseOnHit) victim.applyDebuff(['slow', 'weaken', 'blind'][Math.floor(Math.random() * 3)], 2);
  if (attacker.blindOnHit) victim.applyDebuff('blind', 2);

  if (res.dead) {
    attacker.kills++;
    effects?.explode?.(victim.pos.clone().setY(0.8), victim.preset.primary);
  }
}

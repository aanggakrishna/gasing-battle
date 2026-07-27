import * as THREE from 'three';

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.rings = [];
    this.floatTexts = [];
    this.shake = 0;
  }

  sparks(pos, color = 0xffeb3b, count = 16) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.06 + Math.random() * 0.08, 4, 4),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
      );
      m.position.copy(pos);
      m.userData = {
        vel: new THREE.Vector3((Math.random() - 0.5) * 10, Math.random() * 8 + 2, (Math.random() - 0.5) * 10),
        life: 0.4 + Math.random() * 0.3,
        max: 0.7,
        gravity: 14,
      };
      this.scene.add(m);
      this.particles.push(m);
    }
  }

  /** Clash flash between two gasings */
  clash(pos, c1, c2) {
    this.sparks(pos, c1, 12);
    this.sparks(pos, c2, 12);
    this.spawnRing(pos, c1, 1.2, 0.35, 8);
    // bright flash sphere
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
    );
    flash.position.copy(pos);
    flash.userData = { vel: new THREE.Vector3(), life: 0.12, max: 0.12, gravity: 0, grow: 8 };
    this.scene.add(flash);
    this.particles.push(flash);
  }

  spawnRing(pos, color, startR, life, grow = 6) {
    // alias used by skills
    const geo = new THREE.RingGeometry(startR * 0.85, startR, 32);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos);
    m.position.y = Math.max(0.15, pos.y);
    m.userData = { life, max: life, grow };
    this.scene.add(m);
    this.rings.push(m);
  }

  /** Dash trail */
  dashTrail(pos, color) {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.08, 6, 16),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 })
    );
    m.position.copy(pos);
    m.position.y = 0.5;
    m.rotation.x = Math.PI / 2;
    m.userData = { vel: new THREE.Vector3(0, 1, 0), life: 0.25, max: 0.25, gravity: 0, grow: 3 };
    this.scene.add(m);
    this.particles.push(m);
  }

  /** Continuous ulti aura */
  ultiAura(pos, color) {
    this.spawnRing(pos, color, 1.5, 0.3, 4);
    if (Math.random() < 0.4) this.sparks(pos.clone().setY(0.8), color, 4);
  }

  explode(pos, color) {
    this.sparks(pos, color, 35);
    this.sparks(pos, 0xffffff, 20);
    this.spawnRing(pos, color, 1, 0.6, 12);
    this.spawnRing(pos, 0xffffff, 0.5, 0.4, 15);
    this.shake = Math.max(this.shake, 0.6);
  }

  damageNumber(pos, amount, crit = false) {
    const div = document.createElement('div');
    div.textContent = `-${Math.round(amount)}`;
    div.style.cssText = `
      position:fixed;pointer-events:none;z-index:50;font-weight:800;
      font-size:${crit ? 30 : 18}px;color:${crit ? '#ffeb3b' : '#ff8a65'};
      text-shadow:0 2px 4px #000,0 0 10px rgba(255,100,0,.7);
      transform:translate(-50%,-50%);
    `;
    document.body.appendChild(div);
    this.floatTexts.push({
      el: div,
      world: pos.clone().add(new THREE.Vector3(0, 2, 0)),
      life: 0.85,
      vy: 2,
    });
  }

  addShake(a) {
    this.shake = Math.min(1.3, this.shake + a);
  }

  update(dt, camera) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.userData.life -= dt;
      if (p.userData.vel) {
        p.userData.vel.y -= (p.userData.gravity || 0) * dt;
        p.position.addScaledVector(p.userData.vel, dt);
      }
      if (p.userData.grow) p.scale.multiplyScalar(1 + p.userData.grow * dt);
      const t = p.userData.life / p.userData.max;
      if (p.material) p.material.opacity = Math.max(0, t);
      if (p.userData.life <= 0) {
        this.scene.remove(p);
        p.geometry?.dispose();
        p.material?.dispose();
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.userData.life -= dt;
      r.scale.multiplyScalar(1 + r.userData.grow * dt);
      r.material.opacity = Math.max(0, r.userData.life / r.userData.max);
      if (r.userData.life <= 0) {
        this.scene.remove(r);
        r.geometry.dispose();
        r.material.dispose();
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life -= dt;
      f.world.y += f.vy * dt;
      const v = f.world.clone().project(camera);
      f.el.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`;
      f.el.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
      f.el.style.opacity = String(Math.max(0, f.life / 0.85));
      if (f.life <= 0) {
        f.el.remove();
        this.floatTexts.splice(i, 1);
      }
    }

    this.shake = Math.max(0, this.shake - 5 * dt);
  }

  getShakeOffset() {
    if (this.shake <= 0) return new THREE.Vector3();
    const s = this.shake;
    return new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s * 0.6, (Math.random() - 0.5) * s);
  }

  dispose() {
    for (const p of this.particles) {
      this.scene.remove(p);
      p.geometry?.dispose();
      p.material?.dispose();
    }
    for (const r of this.rings) {
      this.scene.remove(r);
      r.geometry?.dispose();
      r.material?.dispose();
    }
    for (const f of this.floatTexts) f.el.remove();
    this.particles = [];
    this.rings = [];
    this.floatTexts = [];
  }
}

export function createHurtFlash() {
  let el = document.getElementById('hurt-flash');
  if (!el) {
    el = document.createElement('div');
    el.id = 'hurt-flash';
    document.getElementById('app').appendChild(el);
  }
  return {
    flash(ms = 130) {
      el.classList.add('on');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('on'), ms);
    },
  };
}

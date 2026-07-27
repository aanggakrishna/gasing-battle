import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Mapping gasing → makhluk mitologi free (Poly Pizza / Quaternius CC0-CCBY)
 */
export const SUMMON_MAP = {
  pegasus: {
    name: 'Wind Garuda',
    url: '/assets/models/summons/eagle.glb',
    fallback: '/assets/models/summons/hawk.glb',
    color: 0x80deea,
    scale: 3.2,
    flight: true,
  },
  leone: {
    name: 'Leaf Wolf',
    url: '/assets/models/summons/wolf.glb',
    fallback: null,
    color: 0x66bb6a,
    scale: 2.6,
    flight: false,
  },
  phoenix: {
    name: 'Fire Dragon',
    url: '/assets/models/summons/dragon_rigged.glb',
    fallback: '/assets/models/summons/dragon.glb',
    color: 0xff5722,
    scale: 3.8,
    flight: true,
  },
  libra: {
    name: 'Water Leviathan',
    url: '/assets/models/summons/fish.glb',
    fallback: '/assets/models/summons/cobra.glb',
    color: 0x2196f3,
    scale: 3.0,
    flight: false,
  },
  bull: {
    name: 'Earth Minotaur',
    url: '/assets/models/summons/bull.glb',
    fallback: '/assets/models/summons/turtle.glb',
    color: 0x8d6e63,
    scale: 3.2,
    flight: false,
  },
  storm: {
    name: 'Thunder Dragon',
    url: '/assets/models/summons/dragon.glb',
    fallback: '/assets/models/summons/dragon_rigged.glb',
    color: 0xffeb3b,
    scale: 3.6,
    flight: true,
  },
};

const loader = new GLTFLoader();
const cache = new Map();

function loadGLB(url) {
  if (cache.has(url)) return Promise.resolve(cache.get(url).clone(true));
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        cache.set(url, gltf.scene);
        resolve(gltf.scene.clone(true));
      },
      undefined,
      reject
    );
  });
}

function prepareModel(root, targetSize) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) {
        o.material = o.material.clone?.() || o.material;
        if (o.material.transparent !== undefined) {
          o.material.transparent = true;
          o.material.opacity = 0.95;
        }
      }
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const s = targetSize / Math.max(size.x, size.y, size.z, 0.001);
  root.scale.setScalar(s);
  const box2 = new THREE.Box3().setFromObject(root);
  const c = new THREE.Vector3();
  box2.getCenter(c);
  root.position.sub(c);
  const box3 = new THREE.Box3().setFromObject(root);
  root.position.y -= box3.min.y;
  const wrap = new THREE.Group();
  wrap.add(root);
  return wrap;
}

function makeFallbackBeast(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.ConeGeometry(0.8, 2.2, 6),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.45,
      metalness: 0.4,
      roughness: 0.4,
    })
  );
  body.rotation.x = Math.PI / 2;
  body.position.y = 1;
  body.castShadow = true;
  g.add(body);
  const wingL = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.08, 0.7),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 })
  );
  wingL.position.set(-1.1, 1.2, 0);
  const wingR = wingL.clone();
  wingR.position.x = 1.1;
  g.add(wingL, wingR);
  g.userData.wings = [wingL, wingR];
  return g;
}

/**
 * Sistem summon ultimate: makhluk muncul, menyerang, hilang
 */
export class SummonUltimateSystem {
  constructor(scene) {
    this.scene = scene;
    this.active = [];
    this.preloaded = false;
  }

  async preload() {
    const urls = new Set();
    for (const s of Object.values(SUMMON_MAP)) {
      urls.add(s.url);
      if (s.fallback) urls.add(s.fallback);
    }
    await Promise.all(
      [...urls].map((u) =>
        loadGLB(u).catch(() => null)
      )
    );
    this.preloaded = true;
  }

  async spawn(owner, targets, effects) {
    const cfg = SUMMON_MAP[owner.preset.id] || SUMMON_MAP.phoenix;
    let model = null;
    try {
      const raw = await loadGLB(cfg.url);
      model = prepareModel(raw, cfg.scale);
    } catch {
      try {
        if (cfg.fallback) {
          const raw = await loadGLB(cfg.fallback);
          model = prepareModel(raw, cfg.scale);
        }
      } catch {
        model = makeFallbackBeast(cfg.color);
      }
    }
    if (!model) model = makeFallbackBeast(cfg.color);

    // Tint glow
    model.traverse((o) => {
      if (o.isMesh && o.material?.emissive) {
        o.material.emissive.setHex(cfg.color);
        o.material.emissiveIntensity = 0.35;
      }
    });

    // Aura ring under summon
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 2.2, 32),
      new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.08;

    const group = new THREE.Group();
    group.add(model);
    group.add(aura);

    // Spawn di samping / di atas owner
    const side = owner.heading + Math.PI * 0.5;
    const ox = owner.pos.x - Math.sin(owner.heading) * 1.5;
    const oz = owner.pos.z - Math.cos(owner.heading) * 1.5;
    group.position.set(ox, cfg.flight ? 2.5 : 0, oz);
    group.rotation.y = owner.heading;
    group.scale.setScalar(0.05);
    this.scene.add(group);

    // Light
    const light = new THREE.PointLight(cfg.color, 2.5, 18);
    light.position.y = 2;
    group.add(light);

    // Beam pillar spawn FX
    effects?.explode?.(owner.pos.clone().setY(1), cfg.color);
    effects?.spawnRing?.(owner.pos.clone().setY(0.3), cfg.color, 1.5, 0.6, 8);
    effects?.addShake?.(0.55);

    // Pick primary target
    let target = null;
    let best = Infinity;
    for (const t of targets) {
      if (!t.alive || t === owner) continue;
      const d = t.pos.distanceToSquared(owner.pos);
      if (d < best) {
        best = d;
        target = t;
      }
    }

    const entry = {
      group,
      model,
      aura,
      light,
      owner,
      target,
      cfg,
      name: cfg.name,
      phase: 'appear', // appear -> charge -> lunge -> strike -> fade
      t: 0,
      hit: false,
      start: group.position.clone(),
    };
    this.active.push(entry);
    return entry;
  }

  update(dt, gasings, effects) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];
      s.t += dt;
      const g = s.group;
      const cfg = s.cfg;

      // Face target or owner heading
      const tgt = s.target?.alive ? s.target : null;
      if (tgt) {
        const dx = tgt.pos.x - g.position.x;
        const dz = tgt.pos.z - g.position.z;
        g.rotation.y = Math.atan2(dx, dz);
      }

      // Wing flap if fallback wings
      s.model.traverse?.(() => {});
      if (s.model.userData?.wings) {
        const w = Math.sin(s.t * 14) * 0.45;
        s.model.userData.wings[0].rotation.z = w;
        s.model.userData.wings[1].rotation.z = -w;
      }

      // Bob / fly
      if (cfg.flight) {
        g.position.y = 2.2 + Math.sin(s.t * 6) * 0.35;
      } else {
        g.position.y = Math.max(0, Math.sin(s.t * 8) * 0.12);
      }

      s.aura.rotation.z += dt * 4;
      s.aura.scale.setScalar(1 + Math.sin(s.t * 5) * 0.12);
      s.light.intensity = 1.8 + Math.sin(s.t * 10) * 0.8;

      if (s.phase === 'appear') {
        const p = Math.min(1, s.t / 0.45);
        const e = 1 - Math.pow(1 - p, 3);
        g.scale.setScalar(0.05 + e * 0.95);
        if (p >= 1) {
          s.phase = 'charge';
          s.t = 0;
          effects?.sparks?.(g.position.clone(), cfg.color, 16);
        }
      } else if (s.phase === 'charge') {
        // rear back
        g.position.x += Math.sin(g.rotation.y + Math.PI) * 2.5 * dt;
        g.position.z += Math.cos(g.rotation.y + Math.PI) * 2.5 * dt;
        g.rotation.x = -0.25;
        if (s.t > 0.4) {
          s.phase = 'lunge';
          s.t = 0;
          s.lungeFrom = g.position.clone();
          if (tgt) {
            s.lungeTo = tgt.pos.clone().setY(g.position.y);
          } else {
            const h = s.owner.heading;
            s.lungeTo = new THREE.Vector3(
              s.owner.pos.x + Math.sin(h) * 10,
              g.position.y,
              s.owner.pos.z + Math.cos(h) * 10
            );
          }
          effects?.addShake?.(0.25);
        }
      } else if (s.phase === 'lunge') {
        const p = Math.min(1, s.t / 0.35);
        const e = p * p;
        g.position.lerpVectors(s.lungeFrom, s.lungeTo, e);
        g.rotation.x = 0.35;
        g.scale.setScalar(1 + Math.sin(p * Math.PI) * 0.15);

        // trail
        if (Math.random() < 0.5) {
          effects?.sparks?.(g.position.clone(), cfg.color, 3);
        }

        if (p >= 1) {
          s.phase = 'strike';
          s.t = 0;
        }
      } else if (s.phase === 'strike') {
        g.rotation.x = 0;
        if (!s.hit) {
          s.hit = true;
          this._dealStrike(s, gasings, effects);
        }
        // slam pulse
        s.aura.scale.setScalar(1.5 + s.t * 3);
        s.aura.material.opacity = Math.max(0, 0.8 - s.t * 1.2);
        if (s.t > 0.55) {
          s.phase = 'fade';
          s.t = 0;
        }
      } else if (s.phase === 'fade') {
        const p = Math.min(1, s.t / 0.45);
        g.scale.setScalar(1 - p);
        s.aura.material.opacity = 0.4 * (1 - p);
        s.light.intensity = 2 * (1 - p);
        g.position.y += dt * 2;
        if (p >= 1) {
          this.scene.remove(g);
          g.traverse((o) => {
            o.geometry?.dispose?.();
            if (o.material) {
              if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
              else o.material.dispose?.();
            }
          });
          this.active.splice(i, 1);
        }
      }
    }
  }

  _dealStrike(s, gasings, effects) {
    const owner = s.owner;
    const cfg = s.cfg;
    const center = s.group.position;
    effects?.explode?.(center.clone().setY(1), cfg.color);
    effects?.spawnRing?.(center.clone().setY(0.2), cfg.color, 1.2, 0.55, 14);
    effects?.addShake?.(0.65);

    const radius = 7.5;
    const baseDmg = 42 * (owner.atkMul || 1) * (owner.skillBoost || 1);

    for (const t of gasings) {
      if (!t.alive || t === owner) continue;
      const d = Math.hypot(t.pos.x - center.x, t.pos.z - center.z);
      if (d > radius + t.radius) continue;

      const falloff = 1 - d / (radius + 2);
      const dmg = baseDmg * (0.55 + 0.45 * falloff);
      const res = t.takeDamage(dmg, center, 16 * falloff + 6, owner);
      if (!res) continue;
      effects?.damageNumber?.(t.pos.clone(), res.damage, true);
      effects?.sparks?.(t.pos.clone().setY(1), cfg.color, 18);

      // elemental residual
      const el = owner.element;
      if (el === 'fire') t.addDot('burn', 4, 8);
      if (el === 'leaf' || el === 'poison') t.addDot('poison', 4, 6);
      if (el === 'thunder') t.applyDebuff('stun', 1.0);
      if (el === 'water' || el === 'ice' || el === 'wind') t.applyDebuff('slow', 2.5);
      if (el === 'earth') t.applyDebuff('break', 3);

      if (res.dead) {
        owner.kills++;
        effects?.explode?.(t.pos.clone().setY(0.8), t.preset.primary);
      }
    }
  }

  clear() {
    for (const s of this.active) {
      this.scene.remove(s.group);
    }
    this.active = [];
  }
}

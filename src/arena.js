import * as THREE from 'three';

/**
 * Arena oval + tembok keliling + rintangan.
 * Tembok menahan gerak biasa; knockback/serangan keras bisa mental keluar = kalah.
 */
export class Arena {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.radiusX = opts.radiusX ?? 20;
    this.radiusZ = opts.radiusZ ?? 16;
    /** Ambang knock dari serangan agar bisa melompat lewat atas tembok */
    this.ejectThreshold = opts.ejectThreshold ?? 16;
    this.group = new THREE.Group();
    this.obstacles = [];
    this.scene.add(this.group);
    this._build();
  }

  _build() {
    // Clear old
    while (this.group.children.length) {
      const c = this.group.children[0];
      this.group.remove(c);
    }
    this.obstacles = [];

    // Void / abyss under
    const voidMesh = new THREE.Mesh(
      new THREE.CircleGeometry(80, 32),
      new THREE.MeshBasicMaterial({ color: 0x0a0618 })
    );
    voidMesh.rotation.x = -Math.PI / 2;
    voidMesh.position.y = -2.5;
    this.group.add(voidMesh);

    // Main oval platform
    const shape = new THREE.Shape();
    const seg = 64;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = Math.cos(a) * this.radiusX;
      const y = Math.sin(a) * this.radiusZ;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x37474f,
      metalness: 0.35,
      roughness: 0.55,
    });
    const platform = new THREE.Mesh(geo, mat);
    platform.position.y = -0.45;
    platform.receiveShadow = true;
    platform.castShadow = true;
    this.group.add(platform);

    // Top surface disc (visual rings)
    const top = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshStandardMaterial({ color: 0x455a64, metalness: 0.4, roughness: 0.5 })
    );
    top.scale.set(this.radiusX, this.radiusZ, 1);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.02;
    top.receiveShadow = true;
    this.group.add(top);

    // Inner danger paint (mendekati tembok)
    for (let i = 0; i < 2; i++) {
      const t = 0.86 + i * 0.05;
      const pts = [];
      for (let j = 0; j <= 64; j++) {
        const a = (j / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * this.radiusX * t, 0.04, Math.sin(a) * this.radiusZ * t));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 64, 0.07, 6, true),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xff9100 : 0xffc107, transparent: true, opacity: 0.7 })
      );
      this.group.add(tube);
    }

    // ——— Tembok arena (tinggi, keliling oval) ———
    this._buildWalls();

    // Center emblem
    const center = new THREE.Mesh(
      new THREE.CircleGeometry(1.8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd600, transparent: true, opacity: 0.3, side: THREE.DoubleSide })
    );
    center.rotation.x = -Math.PI / 2;
    center.position.y = 0.05;
    this.group.add(center);

    // Pillars outside wall
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const px = Math.cos(a) * (this.radiusX + 3.5);
      const pz = Math.sin(a) * (this.radiusZ + 3.5);
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.45, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0x4a148c, emissive: 0x00e5ff, emissiveIntensity: 0.12 })
      );
      col.position.set(px, 2, pz);
      col.castShadow = true;
      this.group.add(col);
    }

    this._spawnObstacles();
  }

  _buildWalls() {
    const wallH = 1.35;
    const wallT = 0.55; // thickness outward
    const segs = 48;
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x546e7a,
      metalness: 0.55,
      roughness: 0.4,
      emissive: 0x00bcd4,
      emissiveIntensity: 0.12,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xff6d00,
      metalness: 0.6,
      roughness: 0.35,
      emissive: 0xff3d00,
      emissiveIntensity: 0.2,
    });

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      // position on ellipse edge
      const x = Math.cos(am) * this.radiusX;
      const z = Math.sin(am) * this.radiusZ;
      // chord length approx
      const x0 = Math.cos(a0) * this.radiusX;
      const z0 = Math.sin(a0) * this.radiusZ;
      const x1 = Math.cos(a1) * this.radiusX;
      const z1 = Math.sin(a1) * this.radiusZ;
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.08;

      const panel = new THREE.Mesh(new THREE.BoxGeometry(len, wallH, wallT), wallMat);
      // outward normal for ellipse ~ (x/rx^2, z/rz^2)
      const nx = x / (this.radiusX * this.radiusX);
      const nz = z / (this.radiusZ * this.radiusZ);
      const nl = Math.hypot(nx, nz) || 1;
      const onx = nx / nl;
      const onz = nz / nl;
      panel.position.set(x + onx * (wallT * 0.35), wallH / 2, z + onz * (wallT * 0.35));
      panel.rotation.y = Math.atan2(onx, onz);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.group.add(panel);

      // top rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len * 0.98, 0.12, wallT * 1.15), railMat);
      rail.position.set(panel.position.x, wallH + 0.05, panel.position.z);
      rail.rotation.y = panel.rotation.y;
      this.group.add(rail);
    }

    // Outer glow ring on top of wall
    const pts = [];
    for (let j = 0; j <= 64; j++) {
      const a = (j / 64) * Math.PI * 2;
      pts.push(
        new THREE.Vector3(
          Math.cos(a) * (this.radiusX + 0.25),
          wallH + 0.12,
          Math.sin(a) * (this.radiusZ + 0.25)
        )
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const glow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 64, 0.06, 5, true),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    this.group.add(glow);
  }

  _spawnObstacles() {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.9, metalness: 0.1 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x7e57c2,
      emissive: 0x7c4dff,
      emissiveIntensity: 0.25,
      metalness: 0.4,
      roughness: 0.4,
    });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x90a4ae, metalness: 0.8, roughness: 0.3 });

    const layouts = [
      { x: 5, z: 3, r: 1.1, h: 0.9, kind: 'rock' },
      { x: -6, z: -2, r: 1.3, h: 1.0, kind: 'rock' },
      { x: 0, z: -5, r: 0.9, h: 0.7, kind: 'rock' },
      { x: 7, z: -4, r: 1.0, h: 0.85, kind: 'rock' },
      { x: -4, z: 5, r: 1.15, h: 0.95, kind: 'rock' },
      { x: 3, z: -7, r: 0.75, h: 1.4, kind: 'crystal' },
      { x: -8, z: 1, r: 0.7, h: 1.3, kind: 'crystal' },
      { x: 2, z: 6, r: 0.85, h: 0.55, kind: 'barrel' },
      { x: -2, z: -1, r: 0.8, h: 0.5, kind: 'barrel' },
      { x: 9, z: 2, r: 1.2, h: 0.7, kind: 'rock' },
      { x: -5, z: -7, r: 1.0, h: 0.8, kind: 'rock' },
    ];

    for (const L of layouts) {
      // keep obstacles inside oval with margin
      if (!this.isInside(L.x, L.z, 0.85)) continue;

      let mesh;
      if (L.kind === 'rock') {
        mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(L.r * 0.85, 0), rockMat);
        mesh.scale.y = L.h / (L.r * 0.85);
        mesh.position.set(L.x, L.h * 0.45, L.z);
        mesh.rotation.set(Math.random(), Math.random() * Math.PI, Math.random() * 0.5);
      } else if (L.kind === 'crystal') {
        mesh = new THREE.Mesh(new THREE.OctahedronGeometry(L.r, 0), crystalMat);
        mesh.scale.y = L.h / L.r;
        mesh.position.set(L.x, L.h * 0.5, L.z);
      } else {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(L.r, L.r * 1.05, L.h, 10), metalMat);
        mesh.position.set(L.x, L.h / 2, L.z);
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.obstacles.push({
        x: L.x,
        z: L.z,
        radius: L.r,
        mesh,
        kind: L.kind,
        damage: L.kind === 'crystal' ? 2 : 0.5,
      });
    }
  }

  /** Ellipse inside check. margin 1 = exact edge */
  isInside(x, z, margin = 1) {
    const nx = x / (this.radiusX * margin);
    const nz = z / (this.radiusZ * margin);
    return nx * nx + nz * nz <= 1;
  }

  /** How far outside 0..inf (1 = di tembok) */
  outsideAmount(x, z) {
    const nx = x / this.radiusX;
    const nz = z / this.radiusZ;
    return Math.sqrt(nx * nx + nz * nz);
  }

  /**
   * @returns {'ok'|'edge'|'out'}
   */
  classify(x, z) {
    const d = this.outsideAmount(x, z);
    if (d > 1.12) return 'out';
    if (d > 0.9) return 'edge';
    return 'ok';
  }

  /** Unit outward normal di posisi ellipse */
  outwardNormal(x, z) {
    let nx = x / (this.radiusX * this.radiusX);
    let nz = z / (this.radiusZ * this.radiusZ);
    const len = Math.hypot(nx, nz) || 1;
    return { x: nx / len, z: nz / len };
  }

  /**
   * Tembok keras: SELALU pantul ke dalam (gerak/dash/knock ringan).
   * Hanya knockback dari SERANGAN lawan yang sangat kuat → melompat LEWAT ATAS tembok → out.
   * @returns {'ok'|'bounce'|'vault'|'out'}
   */
  resolveWalls(g, effects, dt = 1 / 60) {
    if (!g.alive) return 'ok';

    // ——— Fase melompat lewat atas tembok (hanya setelah vault) ———
    if (g._wallVault) {
      return this._updateVault(g, effects, dt);
    }

    const d = this.outsideAmount(g.pos.x, g.pos.z);
    // Batas main: sedikit di dalam tembok (akun radius gasing)
    const inset = Math.max(0.04, (g.radius + 0.15) / Math.min(this.radiusX, this.radiusZ));
    const playLimit = 1 - inset;

    // Di dalam arena — tidak ada kontak tembok
    if (d < playLimit - 0.002) {
      g._wallContact = false;
      return 'ok';
    }

    // Normal mengarah ke luar (dari pusat)
    const n = this.outwardNormal(
      g.pos.x || 0.001,
      g.pos.z || 0.001
    );

    const vx = g._vx || 0;
    const vz = g._vz || 0;
    const kx = g.knockVel.x;
    const kz = g.knockVel.z;
    const outwardMove = vx * n.x + vz * n.z;
    const outwardKnock = kx * n.x + kz * n.z;

    // Impulse serangan baru-baru ini (di-set di takeDamage)
    const hitImpulse = g._hitKnockImpulse || 0;
    const hitFresh = (g._hitKnockTimer || 0) > 0;

    // Syarat VAULT lewat atas: baru kena serangan + knock ke luar sangat besar
    // Dash sendiri / nabrak tembok / knock kecil → TIDAK boleh keluar
    const vaultNeed = this.ejectThreshold; // default ~16
    const canVault =
      hitFresh &&
      hitImpulse >= vaultNeed &&
      outwardKnock >= vaultNeed * 0.55 &&
      outwardKnock > 0;

    if (canVault) {
      g._wallVault = true;
      g._vaultT = 0;
      g._vaultDur = 0.55;
      g._vaultFrom = { x: g.pos.x, z: g.pos.z };
      // arah keluar + sedikit tangential
      g._vaultDir = { x: n.x, z: n.z };
      g._vaultSpeed = 14 + hitImpulse * 0.35;
      g._ejectY = 0;
      g._ejectYVel = 11;
      g._hitKnockImpulse = 0;
      g._hitKnockTimer = 0;
      // dorong ke bibir tembok lalu meluncur keluar
      const edge = playLimit * 0.995;
      const scale = edge / Math.max(d, 0.001);
      g.pos.x *= scale;
      g.pos.z *= scale;
      effects?.sparks?.(new THREE.Vector3(g.pos.x, 1.2, g.pos.z), 0xff6d00, 28);
      effects?.addShake?.(0.5);
      effects?.spawnRing?.(new THREE.Vector3(g.pos.x, 0.7, g.pos.z), 0xff9100, 1, 0.4, 12);
      return 'vault';
    }

    // ——— PANTUL KE DALAM (selalu, jika tidak vault) ———
    // Hard clamp posisi di dalam
    if (d > playLimit) {
      const scale = playLimit / d;
      g.pos.x *= scale;
      g.pos.z *= scale;
    }

    // Buang semua kecepatan/knock ke arah luar
    if (outwardMove > 0) {
      g._vx = vx - outwardMove * n.x * 1.05;
      g._vz = vz - outwardMove * n.z * 1.05;
    }
    if (outwardKnock > 0) {
      g.knockVel.x = kx - outwardKnock * n.x * 1.15;
      g.knockVel.z = kz - outwardKnock * n.z * 1.15;
    }

    // Pantulan masuk (rebound inward)
    const impact = Math.max(0, outwardMove) + Math.max(0, outwardKnock) * 0.5;
    if (impact > 0.5) {
      const bounce = Math.min(10, 2.2 + impact * 0.35);
      g._vx = (g._vx || 0) - n.x * bounce;
      g._vz = (g._vz || 0) - n.z * bounce;
      // pastikan residual ke luar nol
      const om2 = (g._vx || 0) * n.x + (g._vz || 0) * n.z;
      if (om2 > 0) {
        g._vx -= om2 * n.x;
        g._vz -= om2 * n.z;
      }
    }

    if (impact > 8) {
      g.takeDamage(impact * 0.25, new THREE.Vector3(g.pos.x + n.x, 0, g.pos.z + n.z), 1.5);
      effects?.sparks?.(new THREE.Vector3(g.pos.x, 0.75, g.pos.z), 0xb0bec5, 10);
    } else if (impact > 2.5 && !g._wallContact) {
      effects?.sparks?.(new THREE.Vector3(g.pos.x, 0.5, g.pos.z), 0x90a4ae, 4);
    }
    g._wallContact = true;

    return 'bounce';
  }

  /** Animasi melompat lewat atas tembok lalu jatuh di luar */
  _updateVault(g, effects, dt = 1 / 60) {
    const n = g._vaultDir || this.outwardNormal(g.pos.x || 0.01, g.pos.z || 0.01);
    const spd = g._vaultSpeed || 16;
    g.pos.x += n.x * spd * dt;
    g.pos.z += n.z * spd * dt;
    g._ejectYVel = (g._ejectYVel ?? 11) - 26 * dt;
    g._ejectY = (g._ejectY || 0) + (g._ejectYVel || 0) * dt;
    if (g._ejectY < 0) g._ejectY = 0;

    g._vx = n.x * spd * 0.35;
    g._vz = n.z * spd * 0.35;
    g.knockVel.set(n.x * 5, 0, n.z * 5);

    g._vaultT = (g._vaultT || 0) + dt;
    const d = this.outsideAmount(g.pos.x, g.pos.z);

    // Setelah melewati puncak tembok (di luar) dan mulai turun → out
    if (d > 1.14 || (d > 1.06 && (g._ejectYVel || 0) < 0 && (g._ejectY || 0) < 0.35)) {
      g._wallVault = false;
      return 'out';
    }
    if ((g._vaultT || 0) > 1.25) {
      g._wallVault = false;
      return 'out';
    }
    return 'vault';
  }

  /** Hard clamp helper — dipanggil setelah collision juga */
  containInside(g) {
    if (!g.alive || g._wallVault) return;
    const d = this.outsideAmount(g.pos.x, g.pos.z);
    const inset = Math.max(0.04, (g.radius + 0.15) / Math.min(this.radiusX, this.radiusZ));
    const playLimit = 1 - inset;
    if (d > playLimit) {
      const scale = playLimit / d;
      g.pos.x *= scale;
      g.pos.z *= scale;
    }
  }

  /** Spawn points on rim, facing center */
  getSpawnPoints(count) {
    const pts = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.PI / count;
      const r = 0.72;
      const x = Math.cos(a) * this.radiusX * r;
      const z = Math.sin(a) * this.radiusZ * r;
      const heading = Math.atan2(-x, -z);
      pts.push({ x, z, heading });
    }
    return pts;
  }

  /** Safe random point for items (avoid obstacles center) */
  randomPoint(margin = 0.75) {
    for (let tries = 0; tries < 30; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * margin;
      const x = Math.cos(a) * this.radiusX * r;
      const z = Math.sin(a) * this.radiusZ * r;
      let ok = true;
      for (const o of this.obstacles) {
        if (Math.hypot(x - o.x, z - o.z) < o.radius + 1.2) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, z };
    }
    return { x: 0, z: 0 };
  }

  /** Push gasing out of rocks */
  resolveObstacles(gasing, effects) {
    if (!gasing.alive) return;
    for (const o of this.obstacles) {
      const dx = gasing.pos.x - o.x;
      const dz = gasing.pos.z - o.z;
      const dist = Math.hypot(dx, dz);
      const minD = gasing.radius + o.radius;
      if (dist >= minD || dist < 1e-4) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const pen = minD - dist;
      gasing.pos.x += nx * pen;
      gasing.pos.z += nz * pen;
      const vn = (gasing._vx || 0) * nx + (gasing._vz || 0) * nz;
      if (vn < 0) {
        gasing._vx -= vn * nx * 1.4;
        gasing._vz -= vn * nz * 1.4;
      }
      gasing.knockVel.x += nx * 4;
      gasing.knockVel.z += nz * 4;
      if (gasing.moveSpeed > 5 || Math.abs(vn) > 4) {
        gasing.takeDamage(o.damage + gasing.moveSpeed * 0.15, new THREE.Vector3(o.x, 0, o.z), 3);
        effects?.sparks?.(new THREE.Vector3(gasing.pos.x, 0.5, gasing.pos.z), 0x8d6e63, 6);
      }
    }
  }

  dispose() {
    this.scene.remove(this.group);
  }
}

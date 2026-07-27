import * as THREE from 'three';

/**
 * Preset gasing + elemen + skill unik
 * element: fire | water | wind | earth | thunder | leaf | dark | light | ice
 */
export const GASING_PRESETS = [
  {
    id: 'pegasus',
    name: 'Pegasus',
    primary: 0x2196f3,
    secondary: 0xffffff,
    accent: 0xffeb3b,
    metal: 0xb0bec5,
    type: 'attack',
    element: 'wind',
    elementLabel: 'Wind',
    skillName: 'Gale Dash',
    skillDesc: 'Wind dash + heavy knockback',
    skillId: 'gale_dash',
  },
  {
    id: 'leone',
    name: 'Leone',
    primary: 0x4caf50,
    secondary: 0x1b5e20,
    accent: 0xffc107,
    metal: 0x90a4ae,
    type: 'defense',
    element: 'leaf',
    elementLabel: 'Leaf',
    skillName: 'Thorn Guard',
    skillDesc: 'Leaf shield + damage reflect',
    skillId: 'thorn_guard',
  },
  {
    id: 'phoenix',
    name: 'Phoenix',
    primary: 0xff5722,
    secondary: 0xffeb3b,
    accent: 0xff1744,
    metal: 0xffcc80,
    type: 'attack',
    element: 'fire',
    elementLabel: 'Fire',
    skillName: 'Flame Burst',
    skillDesc: 'Fire blast + burn',
    skillId: 'flame_burst',
  },
  {
    id: 'libra',
    name: 'Libra',
    primary: 0x9c27b0,
    secondary: 0xe1bee7,
    accent: 0x00e5ff,
    metal: 0xce93d8,
    type: 'stamina',
    element: 'water',
    elementLabel: 'Water',
    skillName: 'Tide Regen',
    skillDesc: 'Spin regen + slow enemies',
    skillId: 'tide_regen',
  },
  {
    id: 'bull',
    name: 'Bull',
    primary: 0x795548,
    secondary: 0xffcc80,
    accent: 0xff6d00,
    metal: 0x8d6e63,
    type: 'defense',
    element: 'earth',
    elementLabel: 'Earth',
    skillName: 'Quake Slam',
    skillDesc: 'Grow larger + area stun',
    skillId: 'quake_slam',
  },
  {
    id: 'storm',
    name: 'Storm',
    primary: 0x00bcd4,
    secondary: 0x006064,
    accent: 0xffffff,
    metal: 0x4dd0e1,
    type: 'attack',
    element: 'thunder',
    elementLabel: 'Thunder',
    skillName: 'Thunder Strike',
    skillDesc: 'Chain lightning + stun',
    skillId: 'thunder_strike',
  },
];

export const ELEMENT_COLORS = {
  fire: 0xff5722,
  water: 0x2196f3,
  wind: 0x80deea,
  earth: 0x8d6e63,
  thunder: 0xffeb3b,
  leaf: 0x66bb6a,
  dark: 0x6a1b9a,
  light: 0xfff59d,
  ice: 0x81d4fa,
};

/**
 * Bangun gasing 3D prosedural
 */
export function createGasingMesh(preset, scale = 1) {
  const g = new THREE.Group();
  g.name = preset.id;

  const primary = new THREE.MeshStandardMaterial({
    color: preset.primary,
    metalness: 0.45,
    roughness: 0.35,
  });
  const secondary = new THREE.MeshStandardMaterial({
    color: preset.secondary,
    metalness: 0.3,
    roughness: 0.4,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: preset.accent,
    metalness: 0.6,
    roughness: 0.25,
    emissive: preset.accent,
    emissiveIntensity: 0.15,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: preset.metal,
    metalness: 0.85,
    roughness: 0.25,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x37474f,
    metalness: 0.9,
    roughness: 0.2,
  });

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 10), tipMat);
  tip.position.y = 0.18;
  tip.castShadow = true;
  g.add(tip);

  const track = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 16), metal);
  track.position.y = 0.4;
  track.castShadow = true;
  g.add(track);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 8, 24), accent);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.55;
  ring.castShadow = true;
  g.add(ring);

  const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.22, 6), primary);
  disk.position.y = 0.72;
  disk.castShadow = true;
  g.add(disk);

  const bladeCount = preset.type === 'defense' ? 6 : preset.type === 'stamina' ? 8 : 4;
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.12, 0.35),
      i % 2 === 0 ? secondary : primary
    );
    blade.position.set(Math.sin(ang) * 0.7, 0.72, Math.cos(ang) * 0.7);
    blade.rotation.y = ang;
    blade.castShadow = true;
    g.add(blade);

    const edge = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 4), metal);
    edge.rotation.z = Math.PI / 2;
    edge.rotation.y = ang;
    edge.position.set(Math.sin(ang) * 1.05, 0.72, Math.cos(ang) * 1.05);
    g.add(edge);
  }

  const topDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.18, 8), secondary);
  topDisk.position.y = 0.92;
  topDisk.castShadow = true;
  g.add(topDisk);

  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 6), accent);
  bolt.position.y = 1.05;
  g.add(bolt);

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accent);
  gem.position.y = 1.18;
  gem.scale.y = 0.6;
  g.add(gem);

  if (preset.type === 'stamina') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.45, 8), metal);
    stem.position.y = 1.35;
    g.add(stem);
  }

  const blur = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 24),
    new THREE.MeshBasicMaterial({
      color: preset.primary,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
    })
  );
  blur.rotation.x = -Math.PI / 2;
  blur.position.y = 0.02;
  g.add(blur);
  g.userData.blur = blur;
  g.userData.preset = preset;

  g.scale.setScalar(scale);
  const box = new THREE.Box3().setFromObject(g);
  g.position.y -= box.min.y;

  return g;
}

export async function loadExternalGasing(url, scale = 1.2) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const s = scale / Math.max(size.x, size.y, size.z, 0.001);
        root.scale.setScalar(s);
        const box2 = new THREE.Box3().setFromObject(root);
        const c = new THREE.Vector3();
        box2.getCenter(c);
        root.position.sub(c);
        const box3 = new THREE.Box3().setFromObject(root);
        root.position.y -= box3.min.y;
        const wrap = new THREE.Group();
        wrap.add(root);
        resolve(wrap);
      },
      undefined,
      reject
    );
  });
}

import * as THREE from 'three';
import { Gasing, GASING_PRESETS, resolveGasingCollision } from './gasing.js';
import { Effects, createHurtFlash } from './effects.js';
import { AttackSystem } from './projectiles.js';
import { updateAI } from './ai.js';
import { loadExternalGasing } from './gasingMesh.js';
import { Arena } from './arena.js';
import { ItemSystem } from './itemSystem.js';
import { SummonUltimateSystem, SUMMON_MAP } from './summonUltimate.js';

// ——— DOM ———
const canvas = document.getElementById('game-canvas');
const loadingEl = document.getElementById('loading');
const loadingBar = document.getElementById('loading-bar');
const loadingText = document.getElementById('loading-text');
const startScreen = document.getElementById('start-screen');
const endScreen = document.getElementById('end-screen');
const endTitle = document.getElementById('end-title');
const endSub = document.getElementById('end-sub');
const hud = document.getElementById('hud');
const enemyList = document.getElementById('enemy-list');
const playerHp = document.getElementById('player-hp');
const playerHpText = document.getElementById('player-hp-text');
const playerKills = document.getElementById('player-kills');
const boostFill = document.getElementById('boost-fill');
const ultiFill = document.getElementById('ulti-fill');
const toastEl = document.getElementById('toast');
const roundBanner = document.getElementById('round-banner');
const btnRestart = document.getElementById('btn-restart');
const playerNameEl = document.getElementById('player-name');
const buffListEl = document.getElementById('buff-list');
const elementLabelEl = document.getElementById('element-label');
const skillLabelEl = document.getElementById('skill-label');
const enemyNameEl = document.getElementById('enemy-name');
const enemyElementEl = document.getElementById('enemy-element');
const enemyHpMain = document.getElementById('enemy-hp-main');
const enemyHpText = document.getElementById('enemy-hp-text');

const MODES = {
  '1v1': { enemies: 1 },
  free: { enemies: 3 },
  horde: { enemies: 5 },
};

// ——— Three ———
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0221);
scene.fog = new THREE.Fog(0x0d0221, 35, 85);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 140);

const hemi = new THREE.HemisphereLight(0xb3e5fc, 0x1a0033, 0.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(22, 40, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -35;
sun.shadow.camera.right = 35;
sun.shadow.camera.top = 35;
sun.shadow.camera.bottom = -35;
sun.shadow.bias = -0.0003;
scene.add(sun);
scene.add(new THREE.AmbientLight(0x311b92, 0.4));

for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
  const sp = new THREE.SpotLight(0xffffff, 0.45, 55, 0.35, 0.5);
  sp.position.set(Math.sin(a) * 22, 16, Math.cos(a) * 18);
  sp.target.position.set(0, 0, 0);
  scene.add(sp);
  scene.add(sp.target);
}

// ——— State ———
const keys = new Set();
let pointerLocked = false;
let camYaw = 0;
let camPitch = 0.55;
let gameStarted = false;
let gameOver = false;
let matchLive = false;
let endPending = false;
let endTimer = 0;
let endResult = null;
let countdownTimer = 0;
let countdownPhase = 0;
let toastTimer = 0;
let gasings = [];
let player = null;
let effects = null;
let attacks = null;
let hurtFlash = null;
let arena = null;
let items = null;
let summons = null;
let mode = '1v1';
let externalModels = {};
const clock = new THREE.Clock();
const camPos = new THREE.Vector3(0, 16, 18);
const lookAt = new THREE.Vector3();

// ——— Input ———
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (gameOver && e.code === 'KeyR') restartMatch();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('mousedown', (e) => {
  if (!gameStarted || gameOver || !matchLive) return;
  if (e.button === 0) {
    if (!pointerLocked) canvas.requestPointerLock();
    doSlash();
  }
});

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
});

window.addEventListener('mousemove', (e) => {
  if (!pointerLocked || !gameStarted) return;
  camYaw -= e.movementX * 0.002;
  camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * 0.0012, 0.25, 1.1);
});

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    startMatch();
  });
});
btnRestart?.addEventListener('click', restartMatch);

document.querySelectorAll('[data-blade]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-blade]').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    window._selectedBlade = Number(btn.dataset.blade);
  });
});
window._selectedBlade = 0;

async function boot() {
  try {
    loadingText.textContent = 'Membangun arena…';
    loadingBar.style.width = '20%';

    arena = new Arena(scene, { radiusX: 20, radiusZ: 15.5 });
    loadingBar.style.width = '40%';

    const optional = [
      ['spinner', '/assets/models/spinner.glb', 1.4],
      ['fidget', '/assets/models/fidget_spinner.glb', 1.5],
    ];
    let done = 0;
    for (const [key, url, size] of optional) {
      try {
        externalModels[key] = await loadExternalGasing(url, size);
      } catch {
        /* optional */
      }
      done++;
      loadingBar.style.width = `${40 + (done / optional.length) * 40}%`;
    }

    effects = new Effects(scene);
    attacks = new AttackSystem(scene);
    items = new ItemSystem(scene, arena);
    summons = new SummonUltimateSystem(scene);
    hurtFlash = createHurtFlash();

    loadingText.textContent = 'Loading ultimate summons…';
    loadingBar.style.width = '75%';
    await summons.preload().catch(() => null);

    placeDecor();
    loadingBar.style.width = '100%';
    loadingText.textContent = 'Ready!';
    loadingEl.classList.add('hidden');
    startScreen.classList.remove('hidden');
    clock.start();
    animate();
  } catch (err) {
    loadingText.textContent = 'Error: ' + err.message;
    console.error(err);
  }
}

function placeDecor() {
  const keysM = Object.keys(externalModels);
  if (!keysM.length) return;
  for (let i = 0; i < 6; i++) {
    const k = keysM[i % keysM.length];
    const m = externalModels[k].clone(true);
    const ang = (i / 6) * Math.PI * 2;
    m.position.set(Math.cos(ang) * 24, 0.6, Math.sin(ang) * 19);
    m.scale.multiplyScalar(0.65);
    scene.add(m);
  }
}

function startMatch() {
  for (const g of gasings) {
    if (g.mesh) scene.remove(g.mesh);
  }
  gasings = [];
  attacks?.clear();
  items?.clear();
  summons?.clear();
  effects?.dispose();
  effects = new Effects(scene);
  gameOver = false;
  matchLive = false;
  endPending = false;
  endTimer = 0;
  endResult = null;
  endScreen.classList.add('hidden');
  startScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  gameStarted = true;

  const pIdx = window._selectedBlade ?? 0;
  const n = MODES[mode]?.enemies ?? 1;
  const spawns = arena.getSpawnPoints(n + 1);

  // Player first spawn
  const ps = spawns[0];
  player = new Gasing({
    preset: GASING_PRESETS[pIdx % GASING_PRESETS.length],
    isPlayer: true,
    isAI: false,
    x: ps.x,
    z: ps.z,
    heading: ps.heading,
  });
  scene.add(player.buildMesh());
  player.updateSpinBar();
  gasings.push(player);
  playerNameEl.textContent = player.name;
  if (elementLabelEl) elementLabelEl.textContent = player.preset.elementLabel;
  const summonName = SUMMON_MAP[player.preset.id]?.name || 'Ultimate';
  if (skillLabelEl) {
    skillLabelEl.textContent = `${player.preset.skillName} (C) · Ultimate: ${summonName} (Q/E/F)`;
  }

  for (let i = 0; i < n; i++) {
    const preset = GASING_PRESETS[(pIdx + 1 + i) % GASING_PRESETS.length];
    const s = spawns[i + 1];
    const enemy = new Gasing({
      preset,
      name: preset.name,
      isPlayer: false,
      isAI: true,
      x: s.x,
      z: s.z,
      heading: s.heading,
      maxSpin: mode === 'horde' ? 320 : undefined,
    });
    scene.add(enemy.buildMesh());
    enemy.updateSpinBar();
    gasings.push(enemy);
  }

  // Pre-spawn some fruits
  for (let i = 0; i < 5; i++) items.spawnOne();

  camYaw = Math.atan2(player.pos.x, player.pos.z);
  buildEnemyHud();
  updateHud();
  showToast(`${player.name} (${player.preset.elementLabel}) ready!`);

  countdownPhase = 3;
  countdownTimer = 1;
  showCountdown(3);
  canvas.requestPointerLock();
}

function showCountdown(n) {
  if (n > 0) {
    showBanner(String(n));
    roundBanner.classList.add('countdown');
  } else {
    showBanner('GO!');
    roundBanner.classList.add('countdown', 'go');
    setTimeout(() => roundBanner.classList.remove('countdown', 'go'), 900);
  }
}

function restartMatch() {
  startMatch();
}

function buildEnemyHud() {
  if (!enemyList) return;
  enemyList.innerHTML = '';
  for (const g of gasings) {
    if (g.isPlayer) continue;
    const pip = document.createElement('span');
    pip.className = 'enemy-pip';
    pip.id = `enemy-pip-${g.id}`;
    pip.textContent = `${g.name}`;
    enemyList.appendChild(pip);
  }
}

function primaryEnemy() {
  // Fokus bar kanan: rival terdekat yang hidup, atau last alive
  let best = null;
  let bd = Infinity;
  for (const g of gasings) {
    if (g.isPlayer || !g.alive) continue;
    if (!player) {
      best = g;
      break;
    }
    const d = g.pos.distanceToSquared(player.pos);
    if (d < bd) {
      bd = d;
      best = g;
    }
  }
  if (!best) {
    // tampilkan yang baru rebah
    for (const g of gasings) {
      if (!g.isPlayer) best = g;
    }
  }
  return best;
}

function updateHud() {
  if (!player) return;
  const pct = Math.max(0, (player.spin / player.maxSpin) * 100);
  if (playerHp) {
    playerHp.style.width = `${pct}%`;
    playerHp.classList.toggle('low', pct < 30);
  }
  if (playerHpText) playerHpText.textContent = `${Math.ceil(player.spin)}`;
  if (playerKills) playerKills.textContent = `${player.kills}`;
  if (boostFill) boostFill.style.width = `${Math.max(0, 1 - player.dashCooldown / 1.4) * 100}%`;
  if (ultiFill) {
    ultiFill.style.width = `${player.ulti * 100}%`;
    ultiFill.classList.toggle('ready', player.ultiReady);
  }

  if (buffListEl) {
    buffListEl.innerHTML = player.buffs
      .slice(0, 6)
      .map((b) => `<span class="buff-chip" title="${b.name}">${b.icon} ${Math.ceil(b.t)}s</span>`)
      .join('');
    if (player.vanish) buffListEl.innerHTML += `<span class="buff-chip vanish">👻</span>`;
    if (player.barrier > 0) buffListEl.innerHTML += `<span class="buff-chip">🛡️${Math.ceil(player.barrier)}</span>`;
  }

  const foe = primaryEnemy();
  if (foe) {
    if (enemyNameEl) enemyNameEl.textContent = foe.name;
    if (enemyElementEl) enemyElementEl.textContent = foe.preset.elementLabel;
    const ep = Math.max(0, (foe.spin / foe.maxSpin) * 100);
    if (enemyHpMain) {
      enemyHpMain.style.width = `${ep}%`;
      enemyHpMain.classList.toggle('low', ep < 30 || !foe.alive);
    }
    if (enemyHpText) {
      enemyHpText.textContent = !foe.alive ? (foe.fallen ? 'RING-OUT' : 'DOWN') : `${Math.ceil(foe.spin)}`;
    }
  }

  for (const g of gasings) {
    if (g.isPlayer) continue;
    const pip = document.getElementById(`enemy-pip-${g.id}`);
    if (pip) pip.classList.toggle('dead', !g.alive);
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastTimer = 2.2;
}

function showBanner(msg, holdMs = 1600) {
  roundBanner.textContent = msg;
  roundBanner.classList.remove('hidden');
  clearTimeout(roundBanner._hideT);
  roundBanner._hideT = setTimeout(() => {
    if (!matchLive && countdownPhase > 0) return;
    roundBanner.classList.add('hidden');
    roundBanner.classList.remove('countdown', 'go');
  }, holdMs);
}

function doSlash() {
  if (!player?.alive || !matchLive) return;
  const s = player.trySlash();
  if (s) {
    attacks.spawnSlash(s);
    effects.sparks(s.origin, player.preset.accent, 8);
  }
}

function doDash() {
  if (!player?.alive || !matchLive) return;
  if (player.tryDash()) {
    effects.dashTrail(player.pos, player.preset.primary);
    effects.addShake(0.1);
  }
}

function doSkill() {
  if (!player?.alive || !matchLive) return;
  const id = player.tryElementSkill(gasings, effects);
  if (id) showToast(`Skill: ${player.preset.skillName}!`);
}

function doUlti() {
  if (!player?.alive || !matchLive || endPending) return;
  const u = player.tryUlti();
  if (u) {
    attacks.spawnUlti(u);
    effects.explode(player.pos.clone().setY(0.5), player.preset.primary);
    effects.addShake(0.5);
    const sName = SUMMON_MAP[player.preset.id]?.name || 'Ultimate';
    showBanner(`⚡ ${sName.toUpperCase()}!`);
    showToast(`Ultimate: ${sName} unleashed!`);
    summons?.spawn(player, gasings, effects);
  } else if (player.ulti < 1) {
    showToast(`Ultimate: ${Math.round(player.ulti * 100)}% — charge the meter first`);
  }
}

function checkBounds(g, dt = 1 / 60) {
  if (!g.alive) return;
  const wasVault = g._wallVault;
  const result = arena.resolveWalls(g, effects, dt);
  if (result === 'out') {
    g.fallOut();
    effects.sparks(g.pos.clone().setY(0.5), 0xff1744, 24);
    effects.addShake(0.45);
    if (g.isPlayer) showToast('Ring-out! You left the arena!');
    else showToast(`${g.name} was ringed out!`);
  } else if (result === 'vault' && !wasVault) {
    if (g.isPlayer) showToast('Vaulted over the wall!');
    else showToast(`${g.name} vaulted the wall!`);
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (gameStarted && !gameOver) updateGame(dt);
  effects?.update(dt, camera);
  updateCamera(dt);
  renderer.render(scene, camera);

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.add('hidden');
  }
}

function updateGame(dt) {
  // Brief KO hold so defeated tops stay visible before result screen
  if (endPending) {
    endTimer -= dt;
    for (const g of gasings) {
      if (g.alive) g.spinAngle += g.spinVel * 0.45 * dt;
      else if (g.spinRoot && !g.fallen) {
        g.spinRoot.rotation.z = Math.sin(performance.now() * 0.008) * 0.18;
      }
      g.syncMesh();
      if (g.worldBar) g.worldBar.group.visible = false;
    }
    summons?.update(dt, gasings, effects);
    updateHud();
    if (endTimer <= 0) {
      endPending = false;
      gameOver = true;
      if (endResult) {
        endTitle.textContent = endResult.title;
        endSub.textContent = endResult.sub;
      }
      endScreen.classList.remove('hidden');
      document.exitPointerLock?.();
    }
    return;
  }

  if (!matchLive) {
    countdownTimer -= dt;
    if (countdownTimer <= 0) {
      countdownPhase -= 1;
      if (countdownPhase > 0) {
        countdownTimer = 1;
        showCountdown(countdownPhase);
      } else if (countdownPhase === 0) {
        showCountdown(0);
        matchLive = true;
        showToast('LET IT RIP! Grab fruits in the arena!');
      }
    }
    for (const g of gasings) {
      if (g.alive) g.spinAngle += g.spinVel * 0.85 * dt;
      g.syncMesh();
      if (g.worldBar) g.worldBar.group.visible = false;
    }
    updateHud();
    return;
  }

  // Player
  if (player?.alive) {
    let ix = 0;
    let iz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;

    const sin = Math.sin(camYaw);
    const cos = Math.cos(camYaw);
    const mx = ix * cos + iz * sin;
    const mz = -ix * sin + iz * cos;
    player.drive(mx, mz, dt);

    if (keys.has('Space')) {
      doSlash();
      keys.delete('Space');
    }
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
      doDash();
      keys.delete('ShiftLeft');
      keys.delete('ShiftRight');
    }
    if (keys.has('KeyC') || keys.has('KeyV')) {
      doSkill();
      keys.delete('KeyC');
      keys.delete('KeyV');
    }
    if (keys.has('KeyQ') || keys.has('KeyE') || keys.has('KeyF')) {
      doUlti();
      keys.delete('KeyQ');
      keys.delete('KeyE');
      keys.delete('KeyF');
    }

    if (player.dashing) effects.dashTrail(player.pos, player.preset.accent);
    if (player.ultiActive) effects.ultiAura(player.pos.clone().setY(0.3), player.preset.primary);

    // Magnet pull
    if (player.magnet) {
      let best = null;
      let bd = Infinity;
      for (const o of gasings) {
        if (!o.alive || o === player) continue;
        const d = o.pos.distanceToSquared(player.pos);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        const dir = best.pos.clone().sub(player.pos).normalize();
        player._vx += dir.x * 18 * dt;
        player._vz += dir.z * 18 * dt;
      }
    }
  }

  // AI
  for (const g of gasings) {
    if (!g.isAI || !g.alive) continue;
    const cmd = updateAI(g, gasings, dt);
    g.drive(cmd.x, cmd.z, dt);
    if (cmd.dash && g.tryDash()) effects.dashTrail(g.pos, g.preset.primary);
    if (cmd.slash) {
      const s = g.trySlash();
      if (s) attacks.spawnSlash(s);
    }
    if (cmd.skill) g.tryElementSkill(gasings, effects);
    if (cmd.ulti) {
      const u = g.tryUlti();
      if (u) {
        attacks.spawnUlti(u);
        effects.explode(g.pos.clone().setY(0.5), g.preset.primary);
        const sn = SUMMON_MAP[g.preset.id]?.name || 'Ultimate';
        showToast(`${g.name}: ${sn}!`);
        summons?.spawn(g, gasings, effects);
      }
    }
    if (g.ultiActive) effects.ultiAura(g.pos.clone().setY(0.3), g.preset.primary);
  }

  // Obstacles
  for (const g of gasings) {
    if (!g._wallVault) arena.resolveObstacles(g, effects);
  }

  // Collisions dulu (hasilkan knock dari serangan)
  for (let i = 0; i < gasings.length; i++) {
    for (let j = i + 1; j < gasings.length; j++) {
      const a = gasings[i];
      const b = gasings[j];
      if (a._wallVault || b._wallVault) continue;
      const prevA = a.spin;
      const prevB = b.spin;
      resolveGasingCollision(a, b, effects);
      if (a.isPlayer && a.spin < prevA) hurtFlash.flash();
      if (b.isPlayer && b.spin < prevB) hurtFlash.flash();
    }
  }

  const prev = player?.spin ?? 0;
  attacks.update(dt, gasings, effects);
  if (player && player.spin < prev) hurtFlash.flash();

  // Tembok SETELAH knock: pantul ke dalam, atau lompat atas jika serangan sangat keras
  for (const g of gasings) {
    checkBounds(g, dt);
    arena.containInside(g);
  }

  items.update(dt, gasings, effects, (g, item) => {
    if (g.isPlayer) showToast(`${item.icon} ${item.name}: ${item.desc}`);
  });

  summons?.update(dt, gasings, effects);

  for (const g of gasings) {
    g.syncMesh();
    // Sembunyikan bar 3D di atas kepala — diganti VS HUD
    if (g.worldBar) g.worldBar.group.visible = false;
  }

  updateHud();
  checkWinLose();
}

function checkWinLose() {
  if (gameOver || endPending || !player) return;
  const enemiesAlive = gasings.filter((g) => !g.isPlayer && g.alive).length;

  if (!player.alive) {
    endPending = true;
    endTimer = 2.8;
    matchLive = false;
    endResult = {
      title: player.fallen ? '💀 Ring-Out!' : '💫 Top Down!',
      sub: `KOs: ${player.kills}. Press R or Play Again for a rematch.`,
    };
    showBanner(player.fallen ? 'RING-OUT' : 'DEFEAT', 2500);
    showToast(player.fallen ? 'You were thrown out of the arena…' : 'Your top stopped spinning…');
    // freeze everyone
    for (const g of gasings) {
      g._vx = 0;
      g._vz = 0;
      g.knockVel.set(0, 0, 0);
    }
    return;
  }

  if (enemiesAlive === 0) {
    endPending = true;
    endTimer = 2.8;
    matchLive = false;
    endResult = {
      title: '🏆 Victory!',
      sub: `${player.name} wins! Spin left: ${Math.ceil(player.spin)} · KOs: ${player.kills}`,
    };
    showBanner('VICTORY', 2500);
    showToast('All rivals are down!');
    for (const g of gasings) {
      g._vx = 0;
      g._vz = 0;
      g.knockVel.set(0, 0, 0);
    }
  }
}

function updateCamera(dt) {
  const focus = player?.pos || new THREE.Vector3();
  const dist = 15;
  const height = 12;
  const desired = new THREE.Vector3(
    focus.x + Math.sin(camYaw) * dist,
    height * (0.55 + camPitch * 0.45),
    focus.z + Math.cos(camYaw) * dist
  );
  camPos.lerp(desired, 1 - Math.exp(-7 * dt));
  lookAt.lerp(focus.clone().setY(0.8), 1 - Math.exp(-8 * dt));
  const shake = effects?.getShakeOffset() || new THREE.Vector3();
  camera.position.copy(camPos).add(shake);
  camera.lookAt(lookAt);
}

boot();

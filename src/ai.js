import * as THREE from 'three';

export function updateAI(bot, others, dt) {
  if (!bot.alive || !bot.isAI) {
    return { x: 0, z: 0, dash: false, slash: false, ulti: false, skill: false };
  }

  if (bot.blinded > 0) {
    return {
      x: Math.sin(performance.now() * 0.008 + bot.id),
      z: Math.cos(performance.now() * 0.007 + bot.id),
      dash: false,
      slash: Math.random() < 0.02,
      ulti: false,
      skill: false,
    };
  }

  bot.aiThink -= dt;
  if (bot.aiThink <= 0) {
    bot.aiThink = 0.2 + Math.random() * 0.3;
    let best = null;
    let bestD = Infinity;
    for (const o of others) {
      if (!o.alive || o === bot || o.vanish) continue;
      const d = bot.pos.distanceToSquared(o.pos);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    bot.aiTarget = best;
    bot.aiStrafe = Math.random() > 0.5 ? 1 : -1;
  }

  const target = bot.aiTarget;
  if (!target?.alive) {
    return {
      x: Math.sin(performance.now() * 0.001 + bot.id) * 0.4,
      z: Math.cos(performance.now() * 0.001 + bot.id) * 0.4,
      dash: false,
      slash: false,
      ulti: false,
      skill: false,
    };
  }

  const to = target.pos.clone().sub(bot.pos);
  const dist = to.length();
  to.normalize();

  let x = to.x;
  let z = to.z;
  let dash = false;
  let slash = false;
  let ulti = false;
  let skill = false;

  if (dist > 4 && dist < 12) {
    x = to.x * 0.5 + -to.z * bot.aiStrafe * 0.85;
    z = to.z * 0.5 + to.x * bot.aiStrafe * 0.85;
    slash = Math.random() < 0.06;
    skill = Math.random() < 0.03;
  } else if (dist >= 12) {
    x = to.x;
    z = to.z;
    dash = dist > 16 && Math.random() < 0.03;
  } else {
    if (bot.preset.type === 'attack' || bot.ultiReady) {
      x = to.x;
      z = to.z;
      dash = Math.random() < 0.08;
      skill = Math.random() < 0.05;
    } else {
      x = -to.x * 0.7 + -to.z * bot.aiStrafe;
      z = -to.z * 0.7 + to.x * bot.aiStrafe;
    }
    slash = Math.random() < 0.1;
  }

  if (bot.ultiReady && dist < 8 && Math.random() < 0.05) ulti = true;
  if (bot.spin < bot.maxSpin * 0.25) {
    x = -to.x;
    z = -to.z;
    dash = bot.dashCooldown <= 0 && Math.random() < 0.04;
  }

  // stay away from edge slightly
  const edge = Math.hypot(bot.pos.x / 18, bot.pos.z / 14);
  if (edge > 0.82) {
    x = -bot.pos.x;
    z = -bot.pos.z;
  }

  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len, dash, slash, ulti, skill };
}

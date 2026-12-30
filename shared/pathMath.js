import { STAGE, SEAT_LAYOUTS } from './constants.js';

/**
 * 根据炮台所在排（下排/上排）限制合法射击角度
 */
export function clampSeatAngle(seatIndex, angle) {
  const seat = SEAT_LAYOUTS[seatIndex] || SEAT_LAYOUTS[0];
  if (seat.row === 'bottom') {
    if (angle > -0.11 && angle <= Math.PI * 0.5) return -0.11;
    if (angle > Math.PI * 0.5 || angle < -Math.PI + 0.11) return -Math.PI + 0.11;
    return angle;
  } else {
    // 上排炮位朝下射击 (0.11 ~ PI - 0.11)
    if (angle < 0.11 && angle >= -Math.PI * 0.5) return 0.11;
    if (angle < -Math.PI * 0.5 || angle > Math.PI - 0.11) return Math.PI - 0.11;
    return angle;
  }
}

/**
 * 前后端 100% 一致的确定性鱼类轨迹求值函数
 * 输入鱼的描述对象 desc 与房间海洋时钟 oceanTime，输出 { active, expired, x, y, heading, t }
 */
export function evaluateFishPose(desc, oceanTime) {
  const age = oceanTime - desc.spawnTime;
  if (age < 0) {
    return { active: false, expired: false, x: -999, y: -999, heading: 0, t: 0, age };
  }
  if (age > desc.duration) {
    return { active: false, expired: true, x: -999, y: -999, heading: 0, t: 1, age };
  }

  const t = age / desc.duration;
  const dtStep = 0.004;
  const pos = evalRawPoint(desc, t);
  const nextPos = evalRawPoint(desc, Math.min(1, t + dtStep));
  let dx = nextPos.x - pos.x;
  let dy = nextPos.y - pos.y;
  if (Math.abs(dx) < 1e-5 && Math.abs(dy) < 1e-5) {
    const prevPos = evalRawPoint(desc, Math.max(0, t - dtStep));
    dx = pos.x - prevPos.x;
    dy = pos.y - prevPos.y;
  }
  const heading = Math.atan2(dy, dx);

  return {
    active: true,
    expired: false,
    x: pos.x,
    y: pos.y,
    heading,
    t,
    age
  };
}

function evalRawPoint(desc, t) {
  const p = desc.params;
  switch (desc.pathType) {
    case 'helix': {
      const x = p.startX + t * p.spanX;
      const y = p.midY + Math.sin(t * Math.PI * 4 + p.strandPhase) * p.ampY;
      return { x, y };
    }
    case 'linear_wave': {
      const x = p.startX + t * p.spanX;
      const y = p.baseY + Math.sin(t * Math.PI * (p.waveFreq || 2)) * (p.waveAmp || 0);
      return { x, y };
    }
    case 'ring_guard': {
      const cx = p.startX + t * p.spanX;
      const ang = p.baseAng + t * Math.PI * 3.6;
      return {
        x: cx + Math.cos(ang) * p.ringRadius,
        y: p.midY + Math.sin(ang) * p.ringRadius
      };
    }
    case 'bezier':
    default: {
      const u = 1 - t;
      const tt = t * t;
      const uu = u * u;
      const uuu = uu * u;
      const ttt = tt * t;

      let x =
        uuu * p.p0.x +
        3 * uu * t * p.p1.x +
        3 * u * tt * p.p2.x +
        ttt * p.p3.x;
      let y =
        uuu * p.p0.y +
        3 * uu * t * p.p1.y +
        3 * u * tt * p.p2.y +
        ttt * p.p3.y;

      if (p.waveAmp) {
        const tx = p.p3.x - p.p0.x;
        const ty = p.p3.y - p.p0.y;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const wave = Math.sin(t * Math.PI * (p.waveFreq || 3) + (p.wavePhase || 0)) * p.waveAmp;
        x += nx * wave;
        y += ny * wave;
      }
      return { x, y };
    }
  }
}

/**
 * 计算鱼躯干沿线多段碰撞圆 (头->中->尾)，供服务端权威碰撞与客户端精确点击共用
 */
export function computeFishHitCircles(spec, pose, puffActive = false) {
  if (!pose.active) return [];
  const count = spec.tier === 'boss' ? 9 : spec.length > 140 ? 6 : 4;
  const baseR = spec.width * (puffActive ? 1.48 : 1.0) * 0.43;
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  const halfLen = spec.length * 0.44;

  const circles = [];
  for (let i = 0; i < count; i++) {
    const ratio = count === 1 ? 0.5 : i / (count - 1); // 0=头部, 1=尾部
    const offset = halfLen * (1 - 2 * ratio);
    const profile = ratio < 0.3 ? 0.86 + ratio * 0.45 : Math.max(0.28, 1.0 - (ratio - 0.3) * 0.78);
    circles.push({
      x: pose.x + cos * offset,
      y: pose.y + sin * offset,
      r: Math.max(10, baseR * profile)
    });
  }
  return circles;
}

export function fishIntersectsCircle(spec, pose, cx, cy, radius, puffActive = false) {
  if (!pose.active) return false;
  const maxBound = spec.length * 0.65 + spec.width + radius;
  if (Math.abs(pose.x - cx) > maxBound || Math.abs(pose.y - cy) > maxBound) {
    return false;
  }
  const circles = computeFishHitCircles(spec, pose, puffActive);
  for (const c of circles) {
    const dx = c.x - cx;
    const dy = c.y - cy;
    const rSum = c.r + radius;
    if (dx * dx + dy * dy <= rSum * rSum) return true;
  }
  return false;
}

export function isPoseInsideStage(pose) {
  return (
    pose.active &&
    pose.x >= 24 &&
    pose.x <= STAGE.WIDTH - 24 &&
    pose.y >= 48 &&
    pose.y <= STAGE.HEIGHT - 48
  );
}

/**
 * 前后端一致的子弹单步物理推进与 1600x900 四边镜面反弹
 */
export function stepBulletPhysics(bullet, dt, targetPose = null) {
  if (targetPose && isPoseInsideStage(targetPose)) {
    const dx = targetPose.x - bullet.x;
    const dy = targetPose.y - bullet.y;
    const dist = Math.hypot(dx, dy) || 1;
    bullet.vx = (dx / dist) * bullet.speed;
    bullet.vy = (dy / dist) * bullet.speed;
  } else if (bullet.lockedFishUid) {
    bullet.lockedFishUid = null;
  }

  bullet.x += bullet.vx * dt;
  bullet.y += bullet.vy * dt;

  let bounced = false;
  const pad = bullet.radius;

  if (bullet.x <= pad) {
    bullet.x = pad;
    bullet.vx = Math.abs(bullet.vx);
    bounced = true;
  } else if (bullet.x >= STAGE.WIDTH - pad) {
    bullet.x = STAGE.WIDTH - pad;
    bullet.vx = -Math.abs(bullet.vx);
    bounced = true;
  }

  if (bullet.y <= pad) {
    bullet.y = pad;
    bullet.vy = Math.abs(bullet.vy);
    bounced = true;
  } else if (bullet.y >= STAGE.HEIGHT - pad) {
    bullet.y = STAGE.HEIGHT - pad;
    bullet.vy = -Math.abs(bullet.vy);
    bounced = true;
  }

  if (bounced) {
    bullet.bounces += 1;
    if (bullet.bounces > 16) {
      bullet.alive = false;
    }
  }
  return bounced;
}

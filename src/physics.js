/* RIFTWORKS - 物理、碰撞、传送门与机关逻辑 */
(function (root) {
  'use strict';
  var R = (root.RIFT = root.RIFT || {});
  var M = R.M;

  var PORTAL_W = 1.46;
  var PORTAL_H = 2.24;
  var PLAYER_HALF = [0.30, 0.85, 0.30];
  var EYE_HEIGHT = 1.55;
  var CUBE_HALF = 0.34;
  var GRAVITY = 22.0;
  var JUMP_V = 7.1;
  var MOVE_SPEED = 5.1;
  var MAX_SPEED = 32.0;
  var FLIP = new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]);

  function aabbFromBox(b) {
    return {
      min: [b.p[0] - b.s[0] * 0.5, b.p[1] - b.s[1] * 0.5, b.p[2] - b.s[2] * 0.5],
      max: [b.p[0] + b.s[0] * 0.5, b.p[1] + b.s[1] * 0.5, b.p[2] + b.s[2] * 0.5]
    };
  }
  function overlapAABB(aMin, aMax, bMin, bMax) {
    return aMin[0] < bMax[0] - 1e-5 && aMax[0] > bMin[0] + 1e-5 &&
           aMin[1] < bMax[1] - 1e-5 && aMax[1] > bMin[1] + 1e-5 &&
           aMin[2] < bMax[2] - 1e-5 && aMax[2] > bMin[2] + 1e-5;
  }

  /** 射线与 AABB 相交，返回 t 与命中面法线 */
  function rayAABB(origin, dir, bMin, bMax) {
    var tmin = -Infinity, tmax = Infinity, axis = -1, sign = 0;
    for (var i = 0; i < 3; i++) {
      if (Math.abs(dir[i]) < 1e-8) {
        if (origin[i] < bMin[i] || origin[i] > bMax[i]) return null;
      } else {
        var inv = 1 / dir[i];
        var t1 = (bMin[i] - origin[i]) * inv;
        var t2 = (bMax[i] - origin[i]) * inv;
        var s = -1;
        if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return null;
      }
    }
    if (tmax < 0.001) return null;
    var t = tmin > 0.001 ? tmin : tmax;
    var n = [0, 0, 0];
    if (axis >= 0) n[axis] = sign;
    return { t: t, normal: n };
  }

  /** 传送门局部坐标基：right × up = normal */
  function portalBasis(normal) {
    var n = M.vNorm(normal);
    var ref = Math.abs(n[1]) > 0.9 ? [0, 0, -n[1]] : [0, 1, 0];
    var right = M.vNorm(M.vCross(ref, n));
    var up = M.vNorm(M.vCross(n, right));
    return { right: right, up: up, normal: n };
  }

  function makePortal(hitPoint, normal) {
    var b = portalBasis(normal);
    var pos = M.vAdd(hitPoint, M.vScale(b.normal, 0.022));
    var matrix = M.m4FromBasis(b.right, b.up, b.normal, pos);
    return {
      p: pos, right: b.right, up: b.up, normal: b.normal,
      w: PORTAL_W, h: PORTAL_H,
      matrix: matrix, inv: M.m4InvRigid(matrix)
    };
  }

  /** A -> B 的连通变换：M_B * RotY(π) * M_A^-1 */
  function portalTransform(a, b) {
    return M.m4Mul(M.m4Mul(b.matrix, FLIP), a.inv);
  }
  function portalRotation(a, b) {
    var r = new Float32Array(9);
    var ab = a.matrix, bb = b.matrix, ai = a.inv;
    // T = M_B * D * M_A^-1，仅取 3x3
    for (var c = 0; c < 3; c++) {
      for (var row = 0; row < 3; row++) {
        var s = 0;
        for (var k = 0; k < 3; k++) {
          var d = (k === 1 ? 1 : -1);
          s += bb[k * 4 + row] * d * ai[c * 4 + k];
        }
        r[c * 3 + row] = s;
      }
    }
    return r;
  }

  function createWorld(level) {
    var blocks = [];
    for (var i = 0; i < level.blocks.length; i++) {
      var b = level.blocks[i];
      var blk = {
        p: b.p.slice(), s: b.s.slice(), mat: b.mat || 'wall',
        solid: b.solid !== false, portalable: !!b.portalable,
        uvScale: b.uvScale || 1, tint: b.tint || [1, 1, 1],
        emissive: b.emissive || [0, 0, 0], gloss: b.gloss || 0.08
      };
      blk.aabb = aabbFromBox(blk);
      blocks.push(blk);
    }
    var doors = (level.doors || []).map(function (d) {
      return {
        id: d.id, p: d.p.slice(), s: d.s.slice(),
        requires: (d.requires || []).slice(),
        openOffset: (d.openOffset || [0, d.s[1] + 0.3, 0]).slice(),
        openT: 0, aabb: null
      };
    });
    var buttons = (level.buttons || []).map(function (b) {
      return {
        id: b.id, p: b.p.slice(), size: b.size.slice(),
        active: false, tint: b.tint || [0.95, 0.66, 0.30]
      };
    });
    var cubes = (level.cubes || []).map(function (c) {
      return {
        p: c.slice(), spawn: c.slice(), v: [0, 0, 0], half: CUBE_HALF,
        held: false, cooldown: 0, aabb: null
      };
    });
    // level.spawn 为脚底坐标；内部统一以玩家身体中心表示
    var spawn = [level.spawn[0], level.spawn[1] + PLAYER_HALF[1], level.spawn[2]];
    var yaw = level.yaw !== undefined ? level.yaw : 0;
    var bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (var bi = 0; bi < blocks.length; bi++) {
      var bb = blocks[bi].aabb;
      for (var ax = 0; ax < 3; ax++) {
        bounds[ax] = Math.min(bounds[ax], bb.min[ax]);
        bounds[ax + 3] = Math.max(bounds[ax + 3], bb.max[ax]);
      }
    }
    return {
      level: level,
      blocks: blocks, doors: doors, buttons: buttons, cubes: cubes,
      exit: level.exit, bounds: bounds,
      killY: level.killY !== undefined ? level.killY : -6,
      portals: [null, null],
      player: {
        p: spawn, v: [0, 0, 0], half: PLAYER_HALF,
        yaw: yaw, pitch: 0, q: M.qYawPitch(yaw, 0),
        grounded: false, cooldown: 0, heldCube: -1
      },
      time: 0, state: 'play', deathTimer: 0,
      events: []
    };
  }

  /** 以偏航/俯仰角设置视角：偏航始终绕世界 Y 轴，杜绝万向节与滚转突变 */
  var PITCH_LIMIT = 1.45;
  function setViewAngles(pl, yaw, pitch) {
    pl.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    pl.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
    pl.q = M.qYawPitch(pl.yaw, pl.pitch);
  }
  /** 由旋转后的朝向推导偏航/俯仰，垂直朝向时保留原偏航 */
  function setViewFromForward(pl, forward) {
    var f = M.vNorm(forward);
    if (Math.abs(f[1]) < 0.995) {
      setViewAngles(pl, Math.atan2(-f[0], -f[2]), Math.asin(Math.max(-1, Math.min(1, f[1]))));
    } else {
      setViewAngles(pl, pl.yaw, f[1] > 0 ? PITCH_LIMIT : -PITCH_LIMIT);
    }
  }

  /** 当前所有参与碰撞的静态实体 */
  function solids(world, excludeCube) {
    var list = [];
    for (var i = 0; i < world.blocks.length; i++) {
      if (world.blocks[i].solid) list.push(world.blocks[i].aabb);
    }
    for (var j = 0; j < world.doors.length; j++) {
      var d = world.doors[j];
      if (d.openT < 0.86) {
        d.aabb = {
          min: [d.p[0] - d.s[0] * 0.5 + d.openOffset[0] * d.openT,
                d.p[1] - d.s[1] * 0.5 + d.openOffset[1] * d.openT,
                d.p[2] - d.s[2] * 0.5 + d.openOffset[2] * d.openT],
          max: [d.p[0] + d.s[0] * 0.5 + d.openOffset[0] * d.openT,
                d.p[1] + d.s[1] * 0.5 + d.openOffset[1] * d.openT,
                d.p[2] + d.s[2] * 0.5 + d.openOffset[2] * d.openT]
        };
        list.push(d.aabb);
      } else d.aabb = null;
    }
    for (var k = 0; k < world.cubes.length; k++) {
      var c = world.cubes[k];
      if (c === excludeCube || c.held) continue;
      c.aabb = {
        min: [c.p[0] - c.half, c.p[1] - c.half, c.p[2] - c.half],
        max: [c.p[0] + c.half, c.p[1] + c.half, c.p[2] + c.half]
      };
      list.push(c.aabb);
    }
    return list;
  }

  function raycast(world, origin, dir, maxDist, throughPortals) {
    var hops = 0;
    var curO = M.vCopy(origin), curD = M.vNorm(dir), remain = maxDist;
    while (hops <= 3) {
      var bestT = remain, bestHit = null;
      for (var i = 0; i < world.blocks.length; i++) {
        var b = world.blocks[i];
        if (!b.solid) continue;
        var hit = rayAABB(curO, curD, b.aabb.min, b.aabb.max);
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          bestHit = { t: hit.t, normal: hit.normal, block: b,
                      point: M.vAdd(curO, M.vScale(curD, hit.t)) };
        }
      }
      for (var j = 0; j < world.doors.length; j++) {
        var d = world.doors[j];
        if (d.openT >= 0.86) continue;
        var dd = world.doors[j];
        var min = [dd.p[0] - dd.s[0] * 0.5 + dd.openOffset[0] * dd.openT,
                   dd.p[1] - dd.s[1] * 0.5 + dd.openOffset[1] * dd.openT,
                   dd.p[2] - dd.s[2] * 0.5 + dd.openOffset[2] * dd.openT];
        var max = [dd.p[0] + dd.s[0] * 0.5 + dd.openOffset[0] * dd.openT,
                   dd.p[1] + dd.s[1] * 0.5 + dd.openOffset[1] * dd.openT,
                   dd.p[2] + dd.s[2] * 0.5 + dd.openOffset[2] * dd.openT];
        var dh = rayAABB(curO, curD, min, max);
        if (dh && dh.t < bestT) {
          bestT = dh.t;
          bestHit = { t: dh.t, normal: dh.normal, block: null, door: d,
                      point: M.vAdd(curO, M.vScale(curD, dh.t)) };
        }
      }
      // 穿过已开启的裂隙继续射线（可透过裂隙放置另一端）
      var portalHit = null, pt = remain;
      if (throughPortals) {
        for (var k = 0; k < 2; k++) {
          var p = world.portals[k], q = world.portals[1 - k];
          if (!p || !q) continue;
          var denom = M.vDot(curD, p.normal);
          if (Math.abs(denom) < 1e-5) continue;
          var t = M.vDot(M.vSub(p.p, curO), p.normal) / denom;
          if (t <= 0.02 || t >= pt || t > bestT) continue;
          var hp = M.vAdd(curO, M.vScale(curD, t));
          var rel = M.vSub(hp, p.p);
          if (Math.abs(M.vDot(rel, p.right)) < p.w * 0.5 - 0.03 &&
              Math.abs(M.vDot(rel, p.up)) < p.h * 0.5 - 0.03) {
            pt = t;
            portalHit = { portal: p, other: q, t: t, point: hp };
          }
        }
      }
      if (portalHit) {
        var T = portalTransform(portalHit.portal, portalHit.other);
        curO = M.m4TransformPoint(T, portalHit.point);
        curD = M.vNorm(M.m4TransformDir(T, curD));
        remain -= portalHit.t + 0.02;
        hops++;
        continue;
      }
      return bestHit;
    }
    return null;
  }

  /** 检查一个矩形裂隙是否完整落在命中盒的该面上且不与另一裂隙重叠 */
  function portalFits(world, hit, basis) {
    var b = hit.block;
    if (!b || !b.portalable) return false;
    var center = M.vAdd(hit.point, M.vScale(basis.normal, 0.022));
    var eps = 0.015;
    var hw = PORTAL_W * 0.5, hh = PORTAL_H * 0.5;
    var corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    for (var i = 0; i < 4; i++) {
      var c = M.vAdd(center, M.vAdd(M.vScale(basis.right, corners[i][0]),
                                    M.vScale(basis.up, corners[i][1])));
      // 角点须落在命中盒的面范围内
      for (var a = 0; a < 3; a++) {
        if (Math.abs(basis.normal[a]) < 0.5) {
          if (c[a] < b.aabb.min[a] - eps || c[a] > b.aabb.max[a] + eps) return false;
        }
      }
      // 与其他实体不重叠（避免嵌进相邻墙）
      for (var j = 0; j < world.blocks.length; j++) {
        var o = world.blocks[j];
        if (o === b || !o.solid) continue;
        if (c[0] > o.aabb.min[0] - 0.02 && c[0] < o.aabb.max[0] + 0.02 &&
            c[1] > o.aabb.min[1] - 0.02 && c[1] < o.aabb.max[1] + 0.02 &&
            c[2] > o.aabb.min[2] - 0.02 && c[2] < o.aabb.max[2] + 0.02) return false;
      }
    }
    // 同一平面上的另一端裂隙不能重叠
    for (var k = 0; k < 2; k++) {
      var p = world.portals[k];
      if (!p || M.vDot(p.normal, basis.normal) < 0.95) continue;
      if (Math.abs(M.vDot(M.vSub(p.p, center), basis.normal)) > 0.2) continue;
      var dx = M.vDot(M.vSub(p.p, center), basis.right);
      var dy = M.vDot(M.vSub(p.p, center), basis.up);
      if (Math.abs(dx) < PORTAL_W + 0.08 && Math.abs(dy) < PORTAL_H + 0.08) return false;
    }
    return true;
  }

  function placePortal(world, index, origin, dir) {
    var hit = raycast(world, origin, dir, 70, true);
    if (!hit) return { ok: false, reason: '未命中可附着表面' };
    if (!hit.block || !hit.block.portalable) return { ok: false, reason: '请瞄准浅色陶瓷面板' };
    var basis = portalBasis(hit.normal);
    if (!portalFits(world, hit, basis)) return { ok: false, reason: '面板空间不足' };
    var other = world.portals[1 - index];
    if (other) {
      var rel = M.vSub(hit.point, other.p);
      if (M.vLen(rel) < 1.1) return { ok: false, reason: '两端裂隙距离过近' };
    }
    world.portals[index] = makePortal(hit.point, hit.normal);
    return { ok: true, portal: world.portals[index] };
  }

  /** 检查某位置（含实体半尺寸）是否与任何实体相交 */
  function overlapsAny(world, center, eh, list) {
    var mn = [center[0] - eh[0], center[1] - eh[1], center[2] - eh[2]];
    var mx = [center[0] + eh[0], center[1] + eh[1], center[2] + eh[2]];
    for (var i = 0; i < list.length; i++) {
      if (overlapAABB(mn, mx, list[i].min, list[i].max)) return true;
    }
    return false;
  }

  /** 尝试传送实体；approachVel 使用碰撞前的速度以保持动量并可靠触发 */
  function tryTeleport(world, ent, isPlayer, approachVel) {
    if (ent.cooldown > 0) return false;
    var vel = approachVel || ent.v;
    var eh = isPlayer ? ent.half : [ent.half, ent.half, ent.half];
    var list = solids(world, isPlayer ? null : ent);
    for (var k = 0; k < 2; k++) {
      var A = world.portals[k], B = world.portals[1 - k];
      if (!A || !B) continue;
      var rel = M.vSub(ent.p, A.p);
      var d = M.vDot(rel, A.normal);
      var e = Math.abs(A.normal[0]) * eh[0] +
              Math.abs(A.normal[1]) * eh[1] +
              Math.abs(A.normal[2]) * eh[2];
      var approach = M.vDot(vel, A.normal);
      // 只接受从正面接近的穿越，避免已在墙内时误触发
      if (approach >= -0.35 || d >= e + 0.06 || d < -0.05) continue;
      var lx = M.vDot(rel, A.right), ly = M.vDot(rel, A.up);
      if (Math.abs(lx) > A.w * 0.5 - 0.06 || Math.abs(ly) > A.h * 0.5 - 0.06) continue;

      var T = portalTransform(A, B);
      var R = portalRotation(A, B);
      var np = M.m4TransformPoint(T, ent.p);
      var nv = M.m4TransformDir(T, vel);
      var speed = M.vLen(nv);
      if (speed > MAX_SPEED) nv = M.vScale(nv, MAX_SPEED / speed);

      // 推出出口平面并做侧向钳制，避免嵌进出口墙
      var eB = Math.abs(B.normal[0]) * eh[0] +
               Math.abs(B.normal[1]) * eh[1] +
               Math.abs(B.normal[2]) * eh[2];
      var nd = M.vDot(M.vSub(np, B.p), B.normal);
      if (nd < eB + 0.03) np = M.vAdd(np, M.vScale(B.normal, eB + 0.03 - nd));
      var blx = M.vDot(M.vSub(np, B.p), B.right);
      var bly = M.vDot(M.vSub(np, B.p), B.up);
      var limX = Math.max(0.05, B.w * 0.5 - eh[0] * 0.55);
      var limY = Math.max(0.05, B.h * 0.5 - eh[1] * 0.55);
      if (Math.abs(blx) > limX || Math.abs(bly) > limY) {
        np = M.vAdd(np, M.vAdd(M.vScale(B.right, Math.max(-limX, Math.min(limX, blx)) - blx),
                               M.vScale(B.up, Math.max(-limY, Math.min(limY, bly)) - bly)));
      }
      // 出口若与任何实体重叠，沿出口法线小幅外推；仍不成立则放弃该次传送
      for (var attempt = 0; attempt < 8 && overlapsAny(world, np, eh, list); attempt++) {
        np = M.vAdd(np, M.vScale(B.normal, 0.12));
      }
      if (overlapsAny(world, np, eh, list)) continue;

      ent.p = np;
      ent.v = nv;
      ent.cooldown = 0.13;
      if (isPlayer) {
        var basis = M.qBasis(ent.q);
        var fOld = M.vNeg(basis.back);
        var fNew = M.vNorm([
          R[0] * fOld[0] + R[3] * fOld[1] + R[6] * fOld[2],
          R[1] * fOld[0] + R[4] * fOld[1] + R[7] * fOld[2],
          R[2] * fOld[0] + R[5] * fOld[1] + R[8] * fOld[2]
        ]);
        setViewFromForward(ent, fNew);
        ent.grounded = false;
        // 携带方块一同穿越：直接放到出口前方，避免被隔墙卡在出发侧
        if (ent.heldCube >= 0) {
          var hc = world.cubes[ent.heldCube];
          if (hc) {
            var fwd = M.vNeg(M.qBasis(ent.q).back);
            var cp = M.vAdd(playerEye(world), M.vScale(fwd, 1.1));
            var cb = [hc.half, hc.half, hc.half];
            for (var tries = 0; tries < 6 && overlapsAny(world, cp, cb, list); tries++) {
              cp = M.vAdd(playerEye(world), M.vScale(fwd, 1.1 - tries * 0.16));
            }
            if (!overlapsAny(world, cp, cb, list)) hc.p = cp;
            hc.v = [0, 0, 0];
            hc.cooldown = 0.15;
          }
        }
      }
      world.events.push('teleport');
      return true;
    }
    return false;
  }

  /** 沿单轴移动并解决实体与所有静态碰撞盒的重叠 */
  function moveAndCollide(ent, delta, list, isPlayer) {
    var hh = isPlayer ? ent.half : [ent.half, ent.half, ent.half];
    var hx = hh[0], hy = hh[1], hz = hh[2];
    var hitAny = false;
    for (var axis = 0; axis < 3; axis++) {
      ent.p[axis] += delta[axis];
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (ent.p[0] - hx >= b.max[0] - 1e-5 || ent.p[0] + hx <= b.min[0] + 1e-5 ||
            ent.p[1] - hy >= b.max[1] - 1e-5 || ent.p[1] + hy <= b.min[1] + 1e-5 ||
            ent.p[2] - hz >= b.max[2] - 1e-5 || ent.p[2] + hz <= b.min[2] + 1e-5) continue;
        if (delta[axis] > 0) ent.p[axis] = b.min[axis] - (axis === 1 ? hy : (axis === 0 ? hx : hz));
        else if (delta[axis] < 0) ent.p[axis] = b.max[axis] + (axis === 1 ? hy : (axis === 0 ? hx : hz));
        else {
          // 静止时的穿透推出：只选择不会嵌入其他实体的方向，避免被推到墙外
          var halfAxis = (axis === 1 ? hy : (axis === 0 ? hx : hz));
          var pushMin = b.max[axis] + halfAxis;
          var pushMax = b.min[axis] - halfAxis;
          function clear(candidate) {
            var mn = [ent.p[0] - hx, ent.p[1] - hy, ent.p[2] - hz];
            var mx = [ent.p[0] + hx, ent.p[1] + hy, ent.p[2] + hz];
            mn[axis] = candidate - halfAxis;
            mx[axis] = candidate + halfAxis;
            for (var q = 0; q < list.length; q++) {
              if (overlapAABB(mn, mx, list[q].min, list[q].max)) return false;
            }
            return true;
          }
          var okMin = clear(pushMin), okMax = clear(pushMax);
          if (okMin && okMax) {
            ent.p[axis] = Math.abs(ent.p[axis] - pushMin) < Math.abs(ent.p[axis] - pushMax) ? pushMin : pushMax;
          } else if (okMin) ent.p[axis] = pushMin;
          else if (okMax) ent.p[axis] = pushMax;
        }
        ent.v[axis] = 0;
        hitAny = true;
        if (isPlayer && axis === 1 && delta[1] < 0) ent.grounded = true;
      }
    }
    return hitAny;
  }

  function updateButtons(world) {
    var pl = world.player;
    var plMin = [pl.p[0] - pl.half[0], pl.p[1] - pl.half[1], pl.p[2] - pl.half[2]];
    var plMax = [pl.p[0] + pl.half[0], pl.p[1] + pl.half[1], pl.p[2] + pl.half[2]];
    for (var i = 0; i < world.buttons.length; i++) {
      var b = world.buttons[i];
      var bMin = [b.p[0] - b.size[0] * 0.5, b.p[1] - 0.18, b.p[2] - b.size[1] * 0.5];
      var bMax = [b.p[0] + b.size[0] * 0.5, b.p[1] + 0.30, b.p[2] + b.size[1] * 0.5];
      var pressed = overlapAABB(plMin, plMax, bMin, bMax);
      if (!pressed) {
        for (var j = 0; j < world.cubes.length; j++) {
          var c = world.cubes[j];
          if (c.held) continue;
          var cMin = [c.p[0] - c.half, c.p[1] - c.half, c.p[2] - c.half];
          var cMax = [c.p[0] + c.half, c.p[1] + c.half, c.p[2] + c.half];
          if (overlapAABB(cMin, cMax, bMin, bMax)) { pressed = true; break; }
        }
      }
      if (pressed !== b.active) {
        b.active = pressed;
        world.events.push(pressed ? 'button_on' : 'button_off');
      }
    }
  }

  function updateDoors(world, dt) {
    for (var i = 0; i < world.doors.length; i++) {
      var d = world.doors[i];
      var open = true;
      for (var j = 0; j < d.requires.length; j++) {
        var found = false;
        for (var k = 0; k < world.buttons.length; k++) {
          if (world.buttons[k].id === d.requires[j] && world.buttons[k].active) { found = true; break; }
        }
        if (!found) { open = false; break; }
      }
      var target = open ? 1 : 0;
      var rate = 1.9 * dt;
      if (d.openT < target) d.openT = Math.min(target, d.openT + rate);
      else if (d.openT > target) d.openT = Math.max(target, d.openT - rate);
    }
  }

  function playerEye(world) {
    var pl = world.player;
    return M.vAdd(pl.p, [0, EYE_HEIGHT - PLAYER_HALF[1], 0]);
  }

  function updatePlayer(world, input, dt) {
    var pl = world.player;
    if (pl.cooldown > 0) pl.cooldown -= dt;
    if (pl.portalSpin > 0) pl.portalSpin -= dt;

    var basis = M.qBasis(pl.q);
    var fwd = M.vNorm([-basis.back[0], 0, -basis.back[2]]);
    if (M.vLen(fwd) < 0.01) fwd = [0, 0, -1];
    var right = M.vNorm(M.vCross(fwd, [0, 1, 0]));
    var wish = [0, 0, 0];
    if (input.forward) wish = M.vAdd(wish, fwd);
    if (input.back) wish = M.vSub(wish, fwd);
    if (input.right) wish = M.vAdd(wish, right);
    if (input.left) wish = M.vSub(wish, right);
    if (M.vLen(wish) > 0.001) wish = M.vNorm(wish);

    var accel = pl.grounded ? 42 : 13;
    var vx = pl.v[0] + wish[0] * accel * dt;
    var vz = pl.v[2] + wish[2] * accel * dt;
    if (pl.grounded) {
      var friction = Math.max(0, 1 - (M.vLen(wish) > 0.01 ? 7.5 : 12.5) * dt);
      vx *= friction; vz *= friction;
    }
    var horiz = Math.sqrt(vx * vx + vz * vz);
    if (horiz > MOVE_SPEED && pl.grounded) {
      vx *= MOVE_SPEED / horiz; vz *= MOVE_SPEED / horiz;
    }
    pl.v[0] = vx; pl.v[2] = vz;

    if (input.jump && pl.grounded) {
      pl.v[1] = JUMP_V;
      pl.grounded = false;
      world.events.push('jump');
    }
    pl.v[1] = Math.max(-30, pl.v[1] - GRAVITY * dt);
    pl.grounded = false;

    var list = solids(world, null);
    var preV = M.vCopy(pl.v);
    moveAndCollide(pl, M.vScale(preV, dt), list, true);
    tryTeleport(world, pl, true, preV);
  }

  function updateCubes(world, dt) {
    var pl = world.player;
    var heldIdx = pl.heldCube;
    for (var i = 0; i < world.cubes.length; i++) {
      var c = world.cubes[i];
      if (c.cooldown > 0) c.cooldown -= dt;
      if (i === heldIdx) {
        var basis = M.qBasis(pl.q);
        var fwd = M.vNorm([-basis.back[0], -basis.back[1], -basis.back[2]]);
        var target = M.vAdd(playerEye(world), M.vScale(fwd, 1.65));
        target[1] -= 0.25;
        var list = solids(world, c);
        // 分步靠拢并防止穿墙
        for (var s = 0; s < 3; s++) {
          var step = M.vScale(M.vSub(target, c.p), 0.45);
          moveAndCollide(c, step, list, false);
        }
        c.v = M.vCopy(pl.v);
        c.held = true;
        continue;
      }
      c.held = false;
      if (c.p[1] < world.killY - 2) {
        c.p = c.spawn.slice(); c.v = [0, 0, 0]; c.cooldown = 0.2;
      }
      c.v[1] = Math.max(-30, c.v[1] - GRAVITY * dt);
      var l2 = solids(world, c);
      var preV = M.vCopy(c.v);
      moveAndCollide(c, M.vScale(preV, dt), l2, false);
      tryTeleport(world, c, false, preV);
    }
  }

  /** 拾取或放下准星指向的方块 */
  function toggleCube(world) {
    var pl = world.player;
    if (pl.heldCube >= 0) {
      var hc = world.cubes[pl.heldCube];
      hc.held = false;
      hc.v = M.vCopy(pl.v);
      hc.cooldown = 0.05;
      pl.heldCube = -1;
      world.events.push('drop');
      return true;
    }
    var origin = playerEye(world);
    var dir = M.vNorm(M.qRotateVec(pl.q, [0, 0, -1]));
    var wall = raycast(world, origin, dir, 6.0, true);
    var best = -1, bestT = wall ? wall.t : 6.0;
    for (var i = 0; i < world.cubes.length; i++) {
      var c = world.cubes[i];
      var h = rayAABB(origin, dir,
        [c.p[0] - c.half - 0.08, c.p[1] - c.half - 0.08, c.p[2] - c.half - 0.08],
        [c.p[0] + c.half + 0.08, c.p[1] + c.half + 0.08, c.p[2] + c.half + 0.08]);
      if (h && h.t < bestT) { bestT = h.t; best = i; }
    }
    if (best >= 0) {
      pl.heldCube = best;
      world.cubes[best].held = true;
      world.cubes[best].cooldown = 0.2;
      world.events.push('pickup');
      return true;
    }
    return false;
  }

  function checkHazardsAndExit(world) {
    var pl = world.player;
    var bnd = world.bounds;
    if (pl.p[1] < world.killY ||
        pl.p[0] < bnd[0] - 0.2 || pl.p[1] < bnd[1] - 0.2 || pl.p[2] < bnd[2] - 0.2 ||
        pl.p[0] > bnd[3] + 0.2 || pl.p[1] > bnd[4] + 0.2 || pl.p[2] > bnd[5] + 0.2) {
      kill(world); return;
    }
    var plMin = [pl.p[0] - pl.half[0], pl.p[1] - pl.half[1], pl.p[2] - pl.half[2]];
    var plMax = [pl.p[0] + pl.half[0], pl.p[1] + pl.half[1], pl.p[2] + pl.half[2]];
    for (var i = 0; i < world.blocks.length; i++) {
      var b = world.blocks[i];
      if (b.mat === 'hazard' && overlapAABB(plMin, plMax, b.aabb.min, b.aabb.max)) {
        kill(world); return;
      }
    }
    var e = world.exit;
    var eMin = [e.p[0] - e.s[0] * 0.5, e.p[1] - e.s[1] * 0.5, e.p[2] - e.s[2] * 0.5];
    var eMax = [e.p[0] + e.s[0] * 0.5, e.p[1] + e.s[1] * 0.5, e.p[2] + e.s[2] * 0.5];
    if (overlapAABB(plMin, plMax, eMin, eMax)) {
      var doorsOpen = true;
      for (var j = 0; j < world.doors.length; j++) {
        if (world.doors[j].openT < 0.9) doorsOpen = false;
      }
      if (doorsOpen && world.state === 'play') {
        world.state = 'won';
        world.events.push('win');
      }
    }
  }

  function kill(world) {
    if (world.state !== 'play') return;
    world.state = 'dead';
    world.deathTimer = 0.85;
    world.events.push('death');
  }

  function step(world, input, dt) {
    world.events.length = 0;
    if (world.state === 'dead') {
      world.deathTimer -= dt;
      return;
    }
    if (world.state !== 'play') return;
    world.time += dt;
    var maxV = M.vLen(world.player.v);
    for (var ci = 0; ci < world.cubes.length; ci++) {
      maxV = Math.max(maxV, M.vLen(world.cubes[ci].v));
    }
    // 每子步位移不超过 0.12m，避免高速穿透墙体
    var sub = Math.max(2, Math.min(16, Math.ceil(maxV * dt / 0.12)));
    var h = dt / sub;
    for (var i = 0; i < sub; i++) {
      updateButtons(world);
      updateDoors(world, h);
      updatePlayer(world, input, h);
      updateCubes(world, h);
      checkHazardsAndExit(world);
      if (world.state !== 'play') break;
    }
  }

  R.P = {
    PORTAL_W: PORTAL_W, PORTAL_H: PORTAL_H,
    EYE_HEIGHT: EYE_HEIGHT, CUBE_HALF: CUBE_HALF, PLAYER_HALF: PLAYER_HALF,
    createWorld: createWorld, step: step, solids: solids,
    raycast: raycast, placePortal: placePortal, toggleCube: toggleCube,
    playerEye: playerEye, portalTransform: portalTransform,
    portalRotation: portalRotation, portalBasis: portalBasis,
    portalFits: portalFits, kill: kill,
    setViewAngles: setViewAngles, setViewFromForward: setViewFromForward,
    setViewFromQ: function (pl, q) {
      setViewFromForward(pl, M.vNeg(M.qBasis(q).back));
    }
  };
})(window);

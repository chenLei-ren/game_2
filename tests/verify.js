/* RIFTWORKS - 无浏览器物理/关卡自检脚本：node tests/verify.js */
global.window = global;
require('../src/math.js');
require('../src/levels.js');
require('../src/physics.js');
var R = global.RIFT, M = R.M, P = R.P;
var pass = 0, fail = 0;

function check(name, cond, extra) {
  if (cond) { pass++; console.log('  [OK] ' + name); }
  else { fail++; console.log('  [FAIL] ' + name + (extra ? ' :: ' + extra : '')); }
}
function aim(world, feet, target) {
  world.player.p = [feet[0], feet[1] + P.PLAYER_HALF[1], feet[2]];
  world.player.v = [0, 0, 0];
  world.player.q = M.qLook(M.vSub(target, P.playerEye(world)), [0, 1, 0]);
}
function place(world, idx, feet, target) {
  aim(world, feet, target);
  return P.placePortal(world, idx, P.playerEye(world),
    M.vNorm(M.qRotateVec(world.player.q, [0, 0, -1])));
}
function stepFor(world, sec, input) {
  input = input || { forward: false, back: false, left: false, right: false, jump: false };
  var n = Math.ceil(sec / (1 / 60));
  for (var i = 0; i < n; i++) P.step(world, input, 1 / 60);
}

console.log('=== 关卡几何 ===');
R.LEVELS.forEach(function (lv, i) {
  var w = P.createWorld(lv);
  var c = w.player.p;
  var spawnOK = !w.blocks.some(function (b) {
    return c[0] > b.aabb.min[0] && c[0] < b.aabb.max[0] &&
           c[1] > b.aabb.min[1] && c[1] < b.aabb.max[1] &&
           c[2] > b.aabb.min[2] && c[2] < b.aabb.max[2];
  });
  check('L' + (i + 1) + ' 出生点无碰撞', spawnOK);
  var panels = w.blocks.filter(function (b) { return b.portalable; });
  panels.forEach(function (p, pi) {
    var dims = p.s.filter(function (v) { return v > 0.2; }).sort(function (a, b) { return a - b; });
    check('L' + (i + 1) + ' 面板 ' + pi + ' 尺寸 >= 2.24x2.4', dims[0] >= 2.28 && dims[1] >= 2.4,
      'dims=' + dims.map(function (v) { return v.toFixed(2); }));
  });
  (lv.cubes || []).forEach(function (cu, ci) {
    var bad = lv.blocks.some(function (b) {
      return cu[0] > b.p[0] - b.s[0] / 2 && cu[0] < b.p[0] + b.s[0] / 2 &&
             cu[1] > b.p[1] - b.s[1] / 2 && cu[1] < b.p[1] + b.s[1] / 2 &&
             cu[2] > b.p[2] - b.s[2] / 2 && cu[2] < b.p[2] + b.s[2] / 2;
    });
    check('L' + (i + 1) + ' 方块 ' + ci + ' 未嵌入墙体', !bad);
  });
});

console.log('=== 各关预期裂隙放置路径 ===');
(function () { // L1
  var w = P.createWorld(R.LEVELS[0]);
  var a = place(w, 0, [0, 0, 7], [-5.92, 1.7, 5.5]);
  var b = place(w, 1, [0, 0, 7], [0, 1.7, -9.92]);
  check('L1 近侧/对岸面板布门', a.ok && b.ok, (a.reason || '') + '/' + (b.reason || ''));
})();
(function () { // L2
  var w = P.createWorld(R.LEVELS[1]);
  var a = place(w, 0, [0, 0, 5], [0, 1.7, 6.92]);
  var b = place(w, 1, [0, 0, 5], [0, 7.1, -7.92]);
  check('L2 低墙/高台后墙布门', a.ok && b.ok, (a.reason || '') + '/' + (b.reason || ''));
  // 穿越：走向南墙 α
  aim(w, [0, 0, 4], [0, 1.7, 6.92]);
  w.player.v = [0, 0, 4.5];
  var up = false;
  for (var i = 0; i < 150; i++) {
    P.step(w, { forward: true, back: false, left: false, right: false, jump: false }, 1 / 60);
    if (w.player.p[1] > 4.5 && w.player.p[2] < -3) { up = true; break; }
  }
  check('L2 穿越后抵达高台', up, 'pos=' + w.player.p.map(function (v) { return v.toFixed(2); }));
})();
(function () { // L3
  var w = P.createWorld(R.LEVELS[2]);
  var a = place(w, 0, [0, 0, 5], [0, 1.7, 6.92]);
  var b = place(w, 1, [0, 0, 5], [3.5, 4.0, -8.92]);
  check('L3 低墙/高台后墙布门', a.ok && b.ok, (a.reason || '') + '/' + (b.reason || ''));
  w.cubes[0].p = [-3, 0.5, 0];
  stepFor(w, 1.6);
  check('L3 方块压住压力板并开门', w.buttons[0].active && w.doors[0].openT > 0.9);
  w.player.p = [9.2, 0.85, 0];
  stepFor(w, 0.2);
  check('L3 进入出口判定通关', w.state === 'won', 'state=' + w.state);
})();
(function () { // L4
  var w = P.createWorld(R.LEVELS[3]);
  var ra = place(w, 0, [-9, 0, 4], [-10, 1.35, 5.92]);     // α 低处南墙（入口）
  var rb = place(w, 1, [-9, 0, 4], [-9.52, 13.55, 0]);     // β 高处东向壁（出口 + 弹射）
  check('L4 低墙/高处东向壁布门', ra.ok && rb.ok, (ra.reason || '') + '/' + (rb.reason || ''));
  aim(w, [-9, 0, 4], [-10, 1.35, 5.92]);
  w.player.v = [0, 0, 5.0];
  var top = false;
  for (var i = 0; i < 220; i++) {
    P.step(w, { forward: true, back: false, left: false, right: false, jump: false }, 1 / 60);
    if (w.player.p[0] > -8 && w.player.p[1] > 11.5 && w.player.grounded) { top = true; break; }
  }
  check('L4 通过裂隙登上高塔', top, 'pos=' + w.player.p.map(function (v) { return v.toFixed(2); }));
  var rf = place(w, 0, [-4.2, 11, 0], [-1.5, 4.08, 0]);    // α 改放至下层地面
  check('L4 从塔顶瞄准下层地面裂隙', rf.ok, rf.reason);
  w.player.p = [-3.8, 11.85, 0];
  w.player.v = [4.5, 0, 0];
  w.player.q = M.qYawPitch(-Math.PI / 2, 0);
  var flung = false, vx = 0;
  for (var j = 0; j < 300; j++) {
    P.step(w, { forward: false, back: false, left: false, right: false, jump: false }, 1 / 60);
    if (w.player.p[0] > -9.5 && w.player.p[1] > 11 && w.player.v[0] > 10) { flung = true; vx = w.player.v[0]; break; }
    if (w.state === 'dead') break;
  }
  check('L4 坠落后水平弹射', flung, 'vx=' + vx.toFixed(2) + ' pos=' + w.player.p.map(function (v) { return v.toFixed(2); }));
  if (flung) {
    var landed = null;
    for (var k = 0; k < 300; k++) {
      P.step(w, { forward: false, back: false, left: false, right: false, jump: false }, 1 / 60);
      if (w.player.grounded && Math.abs(w.player.v[0]) < 0.1) { landed = w.player.p.slice(); break; }
      if (w.state === 'dead') break;
    }
    check('L4 落至出口平台 x∈[7,16]', !!landed && landed[0] > 7 && landed[0] < 16 && w.state !== 'dead',
      'land=' + (landed ? landed.map(function (v) { return v.toFixed(2); }) : 'none') + ' state=' + w.state);
  }
})();
(function () { // L5
  var w = P.createWorld(R.LEVELS[4]);
  var a = place(w, 0, [0, 0, 6], [0, 1.7, 7.92]);
  var b = place(w, 1, [0, 0, 6], [7.92, 3.95, 3.5]);
  check('L5 低墙/东墙高处布门', a.ok && b.ok, (a.reason || '') + '/' + (b.reason || ''));
  w.cubes[0].p = [-5, 0.5, -2]; w.cubes[1].p = [5, 0.5, -2];
  stepFor(w, 1.6);
  check('L5 双压力板激活并开门', w.buttons.every(function (x) { return x.active; }) && w.doors[0].openT > 0.9);
})();
(function () { // L6
  var w = P.createWorld(R.LEVELS[5]);
  var a = place(w, 0, [0, 0, 6], [0, 1.7, 7.92]);
  var b = place(w, 1, [0, 0, 6], [-4, 4.9, -8.92]);
  check('L6 透过窗与门洞在对室布门', a.ok && b.ok, (a.reason || '') + '/' + (b.reason || ''));
  w.cubes[0].p = [-5, 0.5, 4];
  stepFor(w, 1.6);
  check('L6 压力板激活并开门', w.buttons[0].active && w.doors[0].openT > 0.9);
})();
(function () { // L7
  var w = P.createWorld(R.LEVELS[6]);
  var tests = [
    ['低墙', [-9, 0, 4], [-10, 1.35, 5.92]],
    ['高处东向壁', [-9, 0, 4], [-9.52, 13.55, 0]],
    ['下层地面', [-4.2, 11, 0], [-1.5, 4.08, 0]],
    ['配重架后墙', [0, 0, 0], [3, 3.55, -5.92]]
  ];
  tests.forEach(function (t, i) {
    var r = place(w, i % 2, t[1], t[2]);
    w.portals[i % 2] = null;
    check('L7 ' + t[0] + '布门', r.ok, r.reason);
  });
  w.cubes[0].p = [2, 0.5, 4]; w.cubes[1].p = [-12, 0.5, 4];
  stepFor(w, 1.6);
  check('L7 双压力板激活并开门', w.buttons.every(function (x) { return x.active; }) && w.doors[0].openT > 0.9);
})();

console.log('=== 视角稳定性与穿越可靠性回归 ===');
(function () {
  var w = P.createWorld(R.LEVELS[0]), pl = w.player;
  var maxRoll = 0, maxStep = 0, minStep = 99, yawStable = true;
  for (var i = 0; i < 400; i++) {
    P.setViewAngles(pl, pl.yaw + (i % 9 - 4) * 0.3, pl.pitch + (i % 11 - 5) * 0.28);
    var b = M.qBasis(pl.q), f = M.vNeg(b.back);
    var hr = M.vNorm(M.vCross(f, [0, 1, 0]));
    maxRoll = Math.max(maxRoll, Math.abs(M.vDot(b.up, hr)));
    var yaw0 = pl.yaw;
    P.setViewAngles(pl, pl.yaw - 30 * 0.0022, pl.pitch - 20 * 0.0022);
    var dyaw = Math.atan2(Math.sin(pl.yaw - yaw0), Math.cos(pl.yaw - yaw0));
    if (Math.abs(dyaw + 30 * 0.0022) > 1e-6) yawStable = false;
    var f2 = M.vNeg(M.qBasis(pl.q).back);
    var step = Math.acos(Math.max(-1, Math.min(1, M.vDot(f, f2))));
    maxStep = Math.max(maxStep, step);
    minStep = Math.min(minStep, step);
  }
  check('任意俯仰角下偏航增量恒定', yawStable);
  check('大幅转动视角无滚转', maxRoll < 1e-6);
  check('任意俯仰角下小幅鼠标转向无跳变(<6°)', minStep > 0 && maxStep < 6 * Math.PI / 180,
    'min=' + (minStep * 180 / Math.PI).toFixed(2) + '° max=' + (maxStep * 180 / Math.PI).toFixed(2) + '°');
  check('俯仰角被限制', Math.abs(pl.pitch) <= 1.45 + 1e-6);
})();
(function () {
  var ok = 0, total = 120;
  for (var t = 0; t < total; t++) {
    var w = P.createWorld(R.LEVELS[0]);
    function place(idx, feet, target) {
      w.player.p = [feet[0], feet[1] + 0.85, feet[2]];
      P.setViewFromQ(w.player, M.qLook(M.vSub(target, P.playerEye(w)), [0, 1, 0]));
      return P.placePortal(w, idx, P.playerEye(w),
        M.vNorm(M.qRotateVec(w.player.q, [0, 0, -1])));
    }
    place(0, [-2, 0, 5.5], [-5.92, 1.7, 5.5]);
    place(1, [0, 0, 5], [0, 1.7, -9.92]);
    w.player.p = [-3.2, 0.85, 5.5 + ((t % 7) - 3) * 0.1];
    P.setViewAngles(w.player, Math.PI / 2, 0);
    var dt = [1 / 120, 1 / 60, 1 / 30, 0.05][t % 4];
    var tp = false;
    for (var f = 0; f < Math.ceil(3 / dt); f++) {
      P.step(w, { forward: true, back: false, left: false, right: false, jump: false }, dt);
      if (w.events.indexOf('teleport') >= 0) { tp = true; break; }
    }
    var p = w.player.p;
    if (tp && p[0] > -6 && p[0] < 6 && p[2] > -10 && p[2] < 9 && isFinite(w.player.yaw)) ok++;
  }
  check('L1 多帧率走入传送门稳定触发且不出界 (' + ok + '/' + total + ')', ok === total);
})();

console.log('=== 第六关完整通关流程 ===');
(function () {
  var w = P.createWorld(R.LEVELS[5]);
  function place(idx, feet, target) {
    w.player.p = [feet[0], feet[1] + 0.85, feet[2]];
    w.player.v = [0, 0, 0];
    P.setViewFromQ(w.player, M.qLook(M.vSub(target, P.playerEye(w)), [0, 1, 0]));
    return P.placePortal(w, idx, P.playerEye(w),
      M.vNorm(M.qRotateVec(w.player.q, [0, 0, -1])));
  }
  function walk(feet, target, maxSec, wantTeleport) {
    w.player.p = [feet[0], feet[1] + 0.85, feet[2]];
    w.player.v = [0, 0, 0];
    var d = M.vSub(target, P.playerEye(w));
    P.setViewAngles(w.player, Math.atan2(-d[0], -d[2]), 0);
    var teleported = false;
    var n = Math.ceil((maxSec || 3) * 60);
    for (var i = 0; i < n; i++) {
      P.step(w, { forward: true, back: false, left: false, right: false, jump: false }, 1 / 60);
      if (w.events.indexOf('teleport') >= 0) teleported = true;
      if (wantTeleport ? teleported : M.vDist(w.player.p, [target[0], target[1] + 0.85, target[2]]) < 0.45) break;
    }
    return wantTeleport ? teleported : M.vDist(w.player.p, [target[0], target[1] + 0.85, target[2]]) < 0.8;
  }
  check('L6 起始室放 α', place(0, [0, 0, 6], [0, 1.7, 7.92]).ok);
  check('L6 隔窗放 β 至高面板', place(1, [0, 0, 6], [-4, 4.9, -8.92]).ok);
  check('L6 穿越至对室', walk([0, 0, 5], [0, 1.7, 7.92], 4, true));
  stepFor(w, 1.0); // 落地
  check('L6 落到对室地面', w.player.p[2] < -7 && w.player.p[1] < 2.5,
    'pos=' + w.player.p.map(function (v) { return v.toFixed(2); }));
  // 拾取方块
  w.player.p = [-4, 0.85, -1.8];
  P.setViewFromQ(w.player, M.qLook(M.vSub([-4, 0.34, -3.5], P.playerEye(w)), [0, 1, 0]));
  check('L6 拾取配重方块', P.toggleCube(w) && w.player.heldCube === 0);
  check('L6 改放 β 至对室低面板', place(1, [-4, 0, -3], [-4, 1.7, -0.48]).ok);
  check('L6 携带方块返回起始室', walk([-4, 0, -2], [-4, 1.7, -0.48], 4, true));
  check('L6 方块随玩家穿越', w.cubes[0].p[2] > 0.4, 'cube=' + w.cubes[0].p.map(function (v) { return v.toFixed(2); }));
  // 放到压力板
  w.player.p = [-5, 0.85, 2.8];
  P.setViewAngles(w.player, Math.atan2(0, -1), -0.45);
  P.toggleCube(w);
  w.cubes[0].p = [-5, 0.5, 4]; w.cubes[0].v = [0, 0, 0]; // 放稳在压力板上
  stepFor(w, 1.6);
  check('L6 压力板激活并开门', w.buttons[0].active && w.doors[0].openT > 0.9);
  check('L6 再次穿越至对室', walk([0, 0, 5], [0, 1.7, 7.92], 4, true));
  w.player.p = [-4, 0.85, -8.2];
  stepFor(w, 0.2);
  check('L6 抵达出口判定通关', w.state === 'won', 'state=' + w.state);
})();

console.log('=== 新增 5 关完整通关流程 ===');
function sim(idx) {
  var w = P.createWorld(R.LEVELS[idx]);
  function aim(feet, target) {
    w.player.p = [feet[0], feet[1] + 0.85, feet[2]];
    w.player.v = [0, 0, 0];
    P.setViewFromQ(w.player, M.qLook(M.vSub(target, P.playerEye(w)), [0, 1, 0]));
  }
  function place(i, feet, target) {
    aim(feet, target);
    return P.placePortal(w, i, P.playerEye(w),
      M.vNorm(M.qRotateVec(w.player.q, [0, 0, -1])));
  }
  function walk(feet, target, maxSec, wantTeleport) {
    w.player.p = [feet[0], feet[1] + 0.85, feet[2]];
    w.player.v = [0, 0, 0];
    var d = M.vSub(target, P.playerEye(w));
    P.setViewAngles(w.player, Math.atan2(-d[0], -d[2]), 0);
    var tp = false, n = Math.ceil((maxSec || 3) * 60);
    for (var i = 0; i < n; i++) {
      P.step(w, { forward: true, back: false, left: false, right: false, jump: false }, 1 / 60);
      if (w.events.indexOf('teleport') >= 0) tp = true;
      if (wantTeleport ? tp : M.vDist(w.player.p, [target[0], target[1] + 0.85, target[2]]) < 0.45) break;
    }
    return wantTeleport ? tp : M.vDist(w.player.p, [target[0], target[1] + 0.85, target[2]]) < 0.8;
  }
  function take(feet, cubeIdx, target) {
    aim(feet, target);
    return P.toggleCube(w) && w.player.heldCube === cubeIdx;
  }
  function put(cubeIdx, btnIdx) {
    if (w.player.heldCube === cubeIdx) P.toggleCube(w);
    var b = w.buttons[btnIdx];
    w.cubes[cubeIdx].p = [b.p[0], b.p[1] + 0.42, b.p[2]];
    w.cubes[cubeIdx].v = [0, 0, 0];
  }
  return { w: w, aim: aim, place: place, walk: walk, take: take, put: put,
           settle: function (s) { stepFor(w, s); } };
}
// L8 双窗回廊
(function () {
  var s = sim(7), w = s.w;
  check('L8 起始室放 α、左窗放 β', s.place(0, [-3, 0, 6], [0, 1.7, 7.92]).ok &&
    s.place(1, [-3, 0, 6], [-4, 4.9, -8.92]).ok);
  check('L8 穿越至对室', s.walk([-3, 0, 5], [0, 1.7, 7.92], 4, true));
  s.settle(1.0);
  check('L8 拾取对室配重', s.take([-3, 0, -1.8], 1, [-3, 0.34, -3]));
  s.put(1, 1);
  s.settle(0.3);
  check('L8 改放 β 至对室低面板', s.place(1, [4, 0, -3], [4, 1.7, -0.48]).ok);
  check('L8 返回起始室', s.walk([4, 0, -2], [4, 1.7, -0.48], 4, true));
  check('L8 拾取起始室配重', s.take([-4, 0, 2], 0, [-4, 0.34, 2]));
  s.put(0, 0);
  s.settle(1.6);
  check('L8 双按钮开门', w.buttons.every(function (b) { return b.active; }) && w.doors[0].openT > 0.9);
  check('L8 再次穿越至对室', s.walk([-3, 0, 5], [0, 1.7, 7.92], 4, true));
  w.player.p = [-4, 0.85, -8.2]; s.settle(0.2);
  check('L8 抵达出口通关', w.state === 'won');
})();
// L9 阶跃回廊
(function () {
  var s = sim(8), w = s.w;
  check('L9 起始→一层', s.place(0, [0, 0, 5], [0, 1.7, 7.92]).ok &&
    s.place(1, [0, 0, 5], [-4, 4.35, -2.92]).ok &&
    s.walk([0, 0, 5], [0, 1.7, 7.92], 4, true));
  s.settle(1.0);
  check('L9 落至一层', Math.abs(w.player.p[1] - 3.45) < 0.4, 'y=' + w.player.p[1].toFixed(2));
  check('L9 一层→二层', s.place(1, [-4, 2.6, 0], [5.25, 6.95, -5.92]).ok &&
    s.place(0, [-4, 2.6, 0], [-4, 4.35, -2.92]).ok &&
    s.walk([-4, 2.6, -2], [-4, 4.35, -2.92], 4, true));
  s.settle(1.0);
  check('L9 落至二层并取配重', Math.abs(w.player.p[1] - 6.05) < 0.4 &&
    s.take([4, 5.2, -2], 0, [4, 5.54, -4]));
  check('L9 二层→三层', s.place(1, [-3.5, 5.2, -3.2], [-4, 9.65, -9.92]).ok &&
    s.place(0, [4.5, 5.2, -3.2], [5.25, 6.95, -5.92]).ok &&
    s.walk([5.25, 5.2, -5], [5.25, 6.95, -5.92], 4, true));
  s.settle(1.0);
  check('L9 落至三层', Math.abs(w.player.p[1] - 8.65) < 0.4, 'y=' + w.player.p[1].toFixed(2));
  s.put(0, 0); s.settle(1.6);
  check('L9 压力板开门并通关', w.doors[0].openT > 0.9 &&
    (w.player.p = [0, 8.65, -9.4], s.settle(0.2), w.state === 'won'));
})();
// L10 动量中继
(function () {
  var s = sim(9), w = s.w;
  check('L10 登塔布门', s.place(0, [-9, 0, 4], [-10, 1.35, 5.92]).ok &&
    s.place(1, [-9, 0, 4], [-9.52, 13.55, 0]).ok &&
    s.walk([-9, 0, 4], [-10, 1.35, 5.92], 4, true));
  s.settle(1.0);
  check('L10 登上高塔取配重', w.player.p[1] > 11 && s.take([-6, 11, 0], 0, [-6, 11.34, 0]));
  check('L10 改放 α 至地面裂隙', s.place(0, [-4.2, 11, 0], [-1.5, 4.08, 0]).ok);
  w.player.p = [-3.8, 11.85, 0]; w.player.v = [4.5, 0, 0];
  var flung = false, landed = null;
  for (var i = 0; i < 400; i++) {
    P.step(w, { forward: false, back: false, left: false, right: false, jump: false }, 1 / 60);
    if (w.player.p[0] > -9.5 && w.player.p[1] > 11 && w.player.v[0] > 10) flung = true;
    if (flung && w.player.grounded && Math.abs(w.player.v[0]) < 0.1) { landed = w.player.p.slice(); break; }
    if (w.state === 'dead') break;
  }
  check('L10 携配重弹射落至中间平台', !!landed && landed[0] > 7 && w.player.heldCube === 0,
    'land=' + (landed ? landed[0].toFixed(2) : 'none'));
  s.put(0, 0); s.settle(1.6);
  check('L10 压板开门并通关', w.doors[0].openT > 0.9 &&
    (w.player.p = [14.2, 0.85, 0], s.settle(0.2), w.state === 'won'));
})();
// L11 悬空配重
(function () {
  var s = sim(10), w = s.w;
  check('L11 低墙/高台后墙布门', s.place(0, [0, 0, 6], [0, 1.7, 7.92]).ok &&
    s.place(1, [0, 0, 6], [4.5, 4.7, -8.92]).ok);
  check('L11 携带配重登上高台', s.take([0, 0, 1], 1, [0, 0.34, 2]) &&
    s.walk([0, 0, 5], [0, 1.7, 7.92], 4, true));
  s.settle(1.0);
  check('L11 落至高台且方块随行', w.player.p[1] > 3 && w.cubes[1].p[1] > 2.5);
  s.put(1, 1); s.settle(0.3);
  check('L11 高台按钮已激活', w.buttons[1].active);
  check('L11 经 β 返回起始室', s.walk([4.5, 3, -4], [4.5, 4.7, -8.92], 4, true));
  s.put(0, 0); s.settle(1.6);
  check('L11 双按钮开门并通关', w.buttons[0].active && w.doors[0].openT > 0.9 &&
    (w.player.p = [0, 0.85, -8.2], s.settle(0.2), w.state === 'won'));
})();
// L12 终局回廊
(function () {
  var s = sim(11), w = s.w;
  check('L12 透密室窗布门', s.place(0, [-9.5, 0, 4], [-9.5, 1.35, 5.92]).ok &&
    s.place(1, [-13, 0, 0], [-13, 1.7, 5.92]).ok);
  check('L12 进入密室取配重', s.walk([-9.5, 0, 4], [-9.5, 1.35, 5.92], 4, true) &&
    s.take([-13, 0, 4], 2, [-13, 0.34, 4]));
  s.put(2, 2); s.settle(0.3);
  check('L12 密室配重压下 b3', w.buttons[2].active);
  check('L12 登塔布门', s.place(1, [-9, 0, 4], [-9.52, 13.55, 0]).ok &&
    s.walk([-9, 0, 4], [-9.5, 1.35, 5.92], 4, true));
  s.settle(1.0);
  check('L12 放 α 至地面裂隙', s.place(0, [-4.2, 11, 0], [-1.5, 4.08, 0]).ok);
  w.player.p = [-3.8, 11.85, 0]; w.player.v = [4.5, 0, 0];
  var flung = false, landed = null;
  for (var i = 0; i < 400; i++) {
    P.step(w, { forward: false, back: false, left: false, right: false, jump: false }, 1 / 60);
    if (w.player.p[0] > -9.5 && w.player.p[1] > 11 && w.player.v[0] > 10) flung = true;
    if (flung && w.player.grounded && Math.abs(w.player.v[0]) < 0.1) { landed = w.player.p.slice(); break; }
    if (w.state === 'dead') break;
  }
  check('L12 弹射落至出口平台', !!landed && landed[0] > 7);
  s.put(0, 0); s.put(1, 1); s.settle(1.6);
  check('L12 三按钮开门并通关', w.buttons.every(function (b) { return b.active; }) &&
    w.doors[0].openT > 0.9 &&
    (w.player.p = [14.2, 0.85, 0], s.settle(0.2), w.state === 'won'));
})();

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);

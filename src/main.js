/* RIFTWORKS - 游戏主循环、输入、界面与关卡流程 */
(function (root) {
  'use strict';
  var R = root.RIFT, M = R.M, P = R.P;

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('view');
  var renderer = R.Renderer.create(canvas);
  var LEVELS = R.LEVELS;

  var mode = 'menu'; // menu | play | pause | complete | victory
  var index = 0;
  var world = P.createWorld(LEVELS[0]);
  var completed = {};
  var totalTime = 0;
  var levelElapsed = 0;
  var input = { forward: false, back: false, left: false, right: false, jump: false };
  var lookDrag = false;
  var dragButton = 0;
  var dragStart = [0, 0];
  var lastMouse = [0, 0];
  var dragMoved = false;
  var hadLock = false;
  var toastTimeout = null;
  var lastFrame = performance.now();

  function fmtTime(s) {
    var t = Math.max(0, Math.floor(s));
    return (t / 60 < 10 ? '0' : '') + Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60);
  }
  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function hideAllOverlays() {
    ['start-screen', 'pause-screen', 'complete-screen', 'victory-screen'].forEach(hide);
  }
  function toast(msg, ms) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(function () { el.classList.add('hidden'); }, ms || 1400);
  }
  function requestLock() {
    if (canvas.requestPointerLock) {
      try { var r = canvas.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) {}
    }
  }
  function exitLock() {
    if (document.exitPointerLock && document.pointerLockElement === canvas) {
      try { document.exitPointerLock(); } catch (e) {}
    }
  }
  function lockHeld() { return document.pointerLockElement === canvas; }

  function buildGrids() {
    ['level-grid', 'pause-grid'].forEach(function (id) {
      var grid = $(id);
      grid.innerHTML = '';
      LEVELS.forEach(function (lv, i) {
        var btn = document.createElement('button');
        btn.className = 'lvl' + (completed[i] ? ' done' : '');
        btn.innerHTML = '<span class="n">CHAMBER ' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>' +
                        '<span class="t">' + lv.name + '</span>';
        btn.onclick = function () { startLevel(i); };
        grid.appendChild(btn);
      });
    });
  }

  function updateLevelHUD() {
    var lv = LEVELS[index];
    var num = (index + 1 < 10 ? '0' : '') + (index + 1);
    $('level-tag').textContent = 'CHAMBER ' + num + ' / ' + (LEVELS.length < 10 ? '0' : '') + LEVELS.length;
    $('level-name').textContent = lv.name;
    $('level-sub').textContent = lv.sub;
    $('hint-text').textContent = lv.hint;
    $('pause-level').textContent = 'CHAMBER ' + num + ' · ' + lv.name + ' · ' + lv.sub;
  }

  function startLevel(i) {
    index = i;
    world = P.createWorld(LEVELS[i]);
    levelElapsed = 0;
    mode = 'play';
    hideAllOverlays();
    show('hud');
    $('death-flash').classList.remove('hidden');
    $('death-flash').classList.remove('on');
    updateLevelHUD();
    updateHUD();
    R.Audio.play('clear');
    requestLock();
  }
  function resetLevel() {
    world = P.createWorld(LEVELS[index]);
    levelElapsed = 0;
    $('death-flash').classList.remove('on');
    updateHUD();
  }
  function pauseGame() {
    if (mode !== 'play') return;
    mode = 'pause';
    exitLock();
    show('pause-screen');
    buildGrids();
  }
  function resumeGame() {
    if (mode !== 'pause') return;
    mode = 'play';
    hide('pause-screen');
    lastFrame = performance.now();
    requestLock();
  }
  function toMenu() {
    mode = 'menu';
    exitLock();
    hideAllOverlays();
    hide('hud');
    show('start-screen');
    buildGrids();
  }
  function onWin() {
    if (mode !== 'play') return;
    mode = 'complete';
    exitLock();
    if (!completed[index]) {
      completed[index] = true;
      totalTime += world.time;
    }
    R.Audio.play('win');
    buildGrids();
    $('complete-title').textContent = 'CHAMBER ' + (index + 1 < 10 ? '0' : '') + (index + 1) + ' · ' + LEVELS[index].name;
    $('complete-stats').textContent = '用时 ' + fmtTime(world.time) + ' · 累计 ' + fmtTime(totalTime) +
      ' · 已完成 ' + Object.keys(completed).length + ' / ' + LEVELS.length + ' 间测试室';
    $('btn-next').textContent = index + 1 < LEVELS.length ? '下一测试室 →' : '查看通关结算 →';
    show('complete-screen');
  }
  function onVictory() {
    mode = 'victory';
    hide('complete-screen');
    $('victory-stats').textContent = '全部 ' + LEVELS.length + ' 间测试室通过 · 累计用时 ' + fmtTime(totalTime);
    show('victory-screen');
  }

  var hudTick = 0;
  function updateHUD() {
    $('pip-a').classList.toggle('on', !!world.portals[0]);
    $('pip-b').classList.toggle('on', !!world.portals[1]);
    $('timer').textContent = fmtTime(mode === 'play' ? levelElapsed : world.time);
    if ((hudTick++ & 1) !== 0) return; // 准星射线检测降频至 30Hz，降低转视角 CPU 开销

    var ch = $('crosshair');
    var interact = $('interact');
    ch.className = '';
    interact.classList.add('hidden');

    if (world.player.heldCube >= 0) {
      interact.textContent = '[E] 放下配重方块';
      interact.classList.remove('hidden');
      ch.className = 'grab';
      return;
    }
    var eye = P.playerEye(world);
    var dir = M.vNorm(M.qRotateVec(world.player.q, [0, 0, -1]));
    var wall = P.raycast(world, eye, dir, 6.0, true);
    var best = -1, bestT = wall ? wall.t : 6.0;
    for (var i = 0; i < world.cubes.length; i++) {
      var c = world.cubes[i];
      var h = rayCube(eye, dir, c);
      if (h && h < bestT) { bestT = h; best = i; }
    }
    if (best >= 0) {
      interact.textContent = '[E] 拾取配重方块';
      interact.classList.remove('hidden');
      ch.className = 'grab';
      return;
    }
    var aim = P.raycast(world, eye, dir, 70, true);
    if (aim && aim.block && aim.block.portalable) {
      var b = P.portalBasis(aim.normal);
      ch.className = P.portalFits(world, aim, b) ? 'valid' : 'blocked';
    } else if (aim) {
      ch.className = 'blocked';
    }
  }
  function rayCube(o, d, c) {
    var r = c.half + 0.08;
    var tmin = -Infinity, tmax = Infinity;
    for (var i = 0; i < 3; i++) {
      var lo = c.p[i] - r, hi = c.p[i] + r;
      if (Math.abs(d[i]) < 1e-8) {
        if (o[i] < lo || o[i] > hi) return null;
      } else {
        var t1 = (lo - o[i]) / d[i], t2 = (hi - o[i]) / d[i];
        if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmax > 0.01 ? Math.max(tmin, 0.01) : null;
  }

  var MAX_EVENT_MOVE = 140;   // 单次事件位移超过此值视为指针锁定跳变
  var MAX_ANGLE_STEP = 0.16;  // 单次事件最大转角 ≈9.2°，杜绝视角瞬间打偏
  var lockGrace = 0;          // 指针锁定建立后的宽限事件数
  function rotateLook(dx, dy) {
    if (!isFinite(dx) || !isFinite(dy)) return;
    if (Math.abs(dx) > MAX_EVENT_MOVE || Math.abs(dy) > MAX_EVENT_MOVE) return;
    var sens = 0.0022;
    var dYaw = Math.max(-MAX_ANGLE_STEP, Math.min(MAX_ANGLE_STEP, -dx * sens));
    var dPitch = Math.max(-MAX_ANGLE_STEP, Math.min(MAX_ANGLE_STEP, -dy * sens));
    var pl = world.player;
    P.setViewAngles(pl, pl.yaw + dYaw, pl.pitch + dPitch);
  }

  function handleEvents() {
    for (var i = 0; i < world.events.length; i++) {
      var ev = world.events[i];
      switch (ev) {
        case 'teleport': R.Audio.play('teleport'); break;
        case 'pickup': R.Audio.play('pickup'); break;
        case 'drop': R.Audio.play('drop'); break;
        case 'jump': R.Audio.play('jump'); break;
        case 'button_on': R.Audio.play('button_on'); break;
        case 'button_off': R.Audio.play('button_off'); break;
        case 'death':
          R.Audio.play('death');
          $('death-flash').classList.add('on');
          toast('测试失败 · 正在重置测试室', 1100);
          break;
        case 'win': break;
      }
    }
  }

  /* ---------- 事件绑定 ---------- */
  function firePortal(button) {
    if (button !== 0 && button !== 2) return;
    var idx = button === 0 ? 0 : 1;
    var eye = P.playerEye(world);
    var dir = M.vNorm(M.qRotateVec(world.player.q, [0, 0, -1]));
    var res = P.placePortal(world, idx, eye, dir);
    if (res.ok) {
      R.Audio.play('portal');
      renderer.pulse();
      updateHUD();
    } else {
      R.Audio.play('invalid');
      toast(res.reason, 1000);
    }
  }
  document.addEventListener('mousemove', function (e) {
    if (mode !== 'play') return;
    if (lockHeld()) {
      if (lockGrace > 0) { lockGrace--; return; }
      rotateLook(e.movementX || 0, e.movementY || 0);
    } else if (lookDrag) {
      var dx = e.clientX - lastMouse[0], dy = e.clientY - lastMouse[1];
      lastMouse = [e.clientX, e.clientY];
      if (Math.hypot(e.clientX - dragStart[0], e.clientY - dragStart[1]) > 5) dragMoved = true;
      rotateLook(dx, dy);
    }
  });
  canvas.addEventListener('mousedown', function (e) {
    if (mode !== 'play') return;
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    if (!lockHeld()) {
      // 指针锁定不可用时退化为拖拽环视，松开且未拖动则视为点击
      lookDrag = true;
      dragButton = e.button;
      dragStart = [e.clientX, e.clientY];
      lastMouse = [e.clientX, e.clientY];
      dragMoved = false;
      requestLock();
      return;
    }
    firePortal(e.button);
  });
  document.addEventListener('mouseup', function (e) {
    if (!lookDrag) return;
    var btn = dragButton, moved = dragMoved;
    lookDrag = false;
    if (mode === 'play' && !moved && !lockHeld()) firePortal(btn);
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('pointerlockchange', function () {
    if (lockHeld()) {
      hadLock = true;
      lockGrace = 2;
      lookDrag = false;
    } else if (hadLock && mode === 'play') {
      hadLock = false;
      pauseGame();
    }
  });
  document.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (k === 'escape' || k === 'p') {
      if (mode === 'play') pauseGame(); else if (mode === 'pause') resumeGame();
      return;
    }
    if (mode !== 'play') return;
    if (k === 'w') input.forward = true;
    if (k === 's') input.back = true;
    if (k === 'a') input.left = true;
    if (k === 'd') input.right = true;
    if (k === ' ') { input.jump = true; e.preventDefault(); }
    if (k === 'e' && !e.repeat) {
      if (P.toggleCube(world)) updateHUD();
    }
    if (k === 'r' && !e.repeat) {
      resetLevel();
      toast('测试室已重置', 900);
    }
    if (k === 'c' && !e.repeat) {
      world.portals[0] = null; world.portals[1] = null;
      R.Audio.play('clear');
      updateHUD();
    }
    if (k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown') e.preventDefault();
  });
  document.addEventListener('keyup', function (e) {
    var k = e.key.toLowerCase();
    if (k === 'w') input.forward = false;
    if (k === 's') input.back = false;
    if (k === 'a') input.left = false;
    if (k === 'd') input.right = false;
    if (k === ' ') input.jump = false;
  });
  window.addEventListener('blur', function () {
    input = { forward: false, back: false, left: false, right: false, jump: false };
  });
  window.addEventListener('resize', function () { renderer.resize(); });

  // 按钮
  $('btn-start').onclick = function () { startLevel(0); };
  $('btn-resume').onclick = resumeGame;
  $('btn-restart').onclick = function () { resetLevel(); resumeGame(); };
  $('btn-levels').onclick = toMenu;
  $('btn-next').onclick = function () {
    if (index + 1 < LEVELS.length) startLevel(index + 1);
    else onVictory();
  };
  $('btn-replay').onclick = function () { startLevel(index); };
  $('btn-to-menu').onclick = toMenu;
  $('btn-victory-menu').onclick = function () { totalTime = 0; toMenu(); };
  $('btn-victory-replay').onclick = function () { totalTime = 0; completed = {}; startLevel(0); };
  function toggleAudio(btn) {
    var v = !R.Audio.isEnabled();
    R.Audio.setEnabled(v);
    $('btn-audio-start').textContent = '音效：' + (v ? '开' : '关');
    $('btn-audio-pause').textContent = '音效：' + (v ? '开' : '关');
  }
  $('btn-audio-start').onclick = toggleAudio;
  $('btn-audio-pause').onclick = toggleAudio;

  function frame(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) * 0.001));
    lastFrame = now;
    if (mode === 'play') {
      // 方向键作为指针锁定不可用时的备用视角控制
      var kd = 0, ku = 0;
      var keys = window.__riftKeys || {};
      if (keys.arrowleft) kd = -1;
      if (keys.arrowright) kd = 1;
      if (keys.arrowup) ku = -1;
      if (keys.arrowdown) ku = 1;
      if (kd || ku) rotateLook(kd * 420 * dt, ku * 420 * dt);

      P.step(world, input, dt);
      levelElapsed += dt;
      handleEvents();
      if (world.state === 'dead' && world.deathTimer <= 0) {
        resetLevel();
        toast('已回到测试起点', 900);
      }
      if (world.state === 'won') onWin();
      updateHUD();
    }
    if (mode === 'play') renderer.render(world);
    requestAnimationFrame(frame);
  }
  // 记录方向键状态用于备用视角
  window.__riftKeys = {};
  document.addEventListener('keydown', function (e) { window.__riftKeys[e.key.toLowerCase()] = true; });
  document.addEventListener('keyup', function (e) { window.__riftKeys[e.key.toLowerCase()] = false; });

  // 调试接口（不影响游戏逻辑）
  R.debug = function () {
    return {
      mode: mode, index: index,
      player: { p: world.player.p.slice(), q: world.player.q.slice(), v: world.player.v.slice() },
      portals: world.portals.map(function (p) { return p && { p: p.p.slice(), normal: p.normal.slice() }; }),
      blocks: world.blocks.length, state: world.state
    };
  };
  R.bench = function (n) {
    var g = renderer.gl;
    var t0 = performance.now();
    for (var i = 0; i < (n || 10); i++) { renderer.render(world); g.finish(); }
    return { ms: +((performance.now() - t0) / (n || 10)).toFixed(2), tier: renderer.quality() };
  };
  R.debugAction = function (action, arg) {
    if (action === 'aim') {
      P.setViewFromQ(world.player, M.qLook(M.vSub(arg, P.playerEye(world)), [0, 1, 0]));
    }
    if (action === 'fire') {
      var res = P.placePortal(world, arg, P.playerEye(world),
        M.vNorm(M.qRotateVec(world.player.q, [0, 0, -1])));
      if (res.ok) R.Audio.play('portal');
      updateHUD();
      return { ok: res.ok, reason: res.reason };
    }
    if (action === 'teleport') { world.player.p = arg.slice(); world.player.v = [0, 0, 0]; }
    return null;
  };

  buildGrids();
  updateLevelHUD();
  requestAnimationFrame(frame);
})(window);

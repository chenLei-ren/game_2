/* RIFTWORKS - 渲染器：递归裂隙视图、程序化材质与原创视觉（含视锥剔除与自适应画质） */
(function (root) {
  'use strict';
  var R = (root.RIFT = root.RIFT || {});
  var M = R.M, G = R.GL, P = R.P;

  var FOG = [0.035, 0.058, 0.082];
  var LIGHT = M.vNorm([0.42, 0.86, 0.28]);
  var PORTAL_COLORS = [[0.20, 0.92, 0.90], [1.00, 0.62, 0.22]];
  var FOV = 74 * Math.PI / 180;
  var TAN_HALF_FOV = Math.tan(FOV * 0.5);
  // 画质档位：外层/内层裂隙纹理比例、DPR 上限
  var TIERS = [
    { outer: 0.62, inner: 0.34, dpr: 1.4 },
    { outer: 0.46, inner: 0.22, dpr: 1.2 },
    { outer: 0.34, inner: 0.00, dpr: 1.0 }
  ];

  function normalMat3Into(m, out) {
    for (var c = 0; c < 3; c++) {
      var len2 = m[c * 4] * m[c * 4] + m[c * 4 + 1] * m[c * 4 + 1] + m[c * 4 + 2] * m[c * 4 + 2];
      var inv = len2 > 1e-8 ? 1 / len2 : 1;
      out[c * 3] = m[c * 4] * inv;
      out[c * 3 + 1] = m[c * 4 + 1] * inv;
      out[c * 3 + 2] = m[c * 4 + 2] * inv;
    }
    return out;
  }
  function modelBox(center, size) {
    return M.m4Mul(M.m4Translate(center), M.m4Scale(size));
  }
  function rotMat(q) {
    var b = M.qBasis(q);
    return M.m4FromBasis(b.right, b.up, b.back, [0, 0, 0]);
  }

  function create(canvas) {
    var recoil = 0, bobPhase = 0;
    var gl = canvas.getContext('webgl', { antialias: true, alpha: false, depth: true })
          || canvas.getContext('experimental-webgl', { antialias: true, alpha: false, depth: true });
    if (!gl) throw new Error('此浏览器不支持 WebGL');
    var sceneS = G.createProgram(gl, G.VS_SCENE, G.FS_SCENE);
    var portalS = G.createProgram(gl, G.VS_SCENE, G.FS_PORTAL);
    var box = G.createBoxMesh(gl);
    var quad = G.createQuadMesh(gl);
    var T = G.buildTextures(gl);
    var fboOuter = [G.createFBO(gl, 8, 8), G.createFBO(gl, 8, 8)];
    var fboInner = [G.createFBO(gl, 8, 8), G.createFBO(gl, 8, 8)];
    var nBuf = new Float32Array(9);
    var W = 1, H = 1, aspect = 1;
    var tier = 0, avgCost = 4, slowFrames = 0, fastFrames = 0;
    var curT = 0, curVP = null, curCam = null, curClip = null, curClipOn = 0;

    function resize() {
      var t = TIERS[tier];
      var dpr = Math.min(window.devicePixelRatio || 1, t.dpr);
      var w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      var h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (w === W && h === H) return;
      W = w; H = h; canvas.width = w; canvas.height = h;
      aspect = w / h;
      G.resizeFBO(gl, fboOuter[0], Math.max(2, Math.floor(w * t.outer)), Math.max(2, Math.floor(h * t.outer)));
      G.resizeFBO(gl, fboOuter[1], fboOuter[0].w, fboOuter[0].h);
      var iw = Math.max(2, Math.floor(w * t.inner)), ih = Math.max(2, Math.floor(h * t.inner));
      G.resizeFBO(gl, fboInner[0], iw, ih);
      G.resizeFBO(gl, fboInner[1], iw, ih);
    }

    /** 视锥粗剔除（带半径容差），避免为不可见几何提交绘制 */
    function inFrustum(camWorld, center, radius) {
      var fx = -camWorld[8], fy = -camWorld[9], fz = -camWorld[10];
      var rx = camWorld[0], ry = camWorld[1], rz = camWorld[2];
      var ux = camWorld[4], uy = camWorld[5], uz = camWorld[6];
      var dx = center[0] - camWorld[12], dy = center[1] - camWorld[13], dz = center[2] - camWorld[14];
      var depth = dx * fx + dy * fy + dz * fz;
      if (depth < -radius) return false;
      var d = Math.max(depth, 0.2);
      var lat = Math.abs(dx * rx + dy * ry + dz * rz);
      var vert = Math.abs(dx * ux + dy * uy + dz * uz);
      return lat <= d * TAN_HALF_FOV * aspect + radius + 0.5 &&
             vert <= d * TAN_HALF_FOV + radius + 0.5;
    }
    function portalVisible(camWorld, portal) {
      var dx = portal.p[0] - camWorld[12], dy = portal.p[1] - camWorld[13], dz = portal.p[2] - camWorld[14];
      // 只能看到正面
      if (M.vDot(portal.normal, [-dx, -dy, -dz]) < -0.1) return false;
      return inFrustum(camWorld, portal.p, 1.4);
    }

    /** 每个 pass 只提交一次公共 uniform */
    function beginScenePass(vp, camPos, clip, clipOn, time) {
      var u = sceneS.u;
      gl.useProgram(sceneS.prog);
      gl.uniformMatrix4fv(u.uMVP, false, vp);
      gl.uniform3fv(u.uLightDir, LIGHT);
      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform3fv(u.uFogColor, FOG);
      gl.uniform1f(u.uFogNear, 20);
      gl.uniform1f(u.uFogFar, 60);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uTile, 0.42);
      gl.uniform1i(u.uTex, 0);
      gl.uniform4fv(u.uClip, clip || [0, 1, 0, 1000]);
      gl.uniform1f(u.uClipOn, clipOn ? 1 : 0);
      G.bindMesh(gl, sceneS, box);
      curVP = vp; curCam = camPos; curClip = clip; curClipOn = clipOn ? 1 : 0; curT = time;
    }
    function drawBox(model, tex, tint, emissive, gloss, worldUV) {
      var u = sceneS.u;
      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniformMatrix3fv(u.uNormalMat, false, normalMat3Into(model, nBuf));
      gl.uniform1f(u.uWorldUV, worldUV ? 1 : 0);
      gl.uniform3fv(u.uTint, tint || [1, 1, 1]);
      gl.uniform3fv(u.uEmissive, emissive || [0, 0, 0]);
      gl.uniform1f(u.uGloss, gloss !== undefined ? gloss : 0.08);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawElements(gl.TRIANGLES, box.count, gl.UNSIGNED_SHORT, 0);
    }
    function beginPortalPass(vp, camPos, clip, clipOn, res, time) {
      var u = portalS.u;
      gl.useProgram(portalS.prog);
      gl.uniformMatrix4fv(u.uMVP, false, vp);
      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform3fv(u.uFogColor, FOG);
      gl.uniform2f(u.uResolution, res[0], res[1]);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uWorldUV, 0);
      gl.uniform1f(u.uTile, 1);
      gl.uniform1i(u.uViewTex, 0);
      gl.uniform4fv(u.uClip, clip || [0, 1, 0, 1000]);
      gl.uniform1f(u.uClipOn, clipOn ? 1 : 0);
      G.bindMesh(gl, portalS, quad);
    }
    function drawPortal(model, color, viewTex, active) {
      var u = portalS.u;
      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniformMatrix3fv(u.uNormalMat, false, normalMat3Into(model, nBuf));
      gl.uniform3fv(u.uColor, color);
      gl.uniform1f(u.uActive, active ? 1 : 0);
      gl.bindTexture(gl.TEXTURE_2D, viewTex || T.blank);
      gl.drawElements(gl.TRIANGLES, quad.count, gl.UNSIGNED_SHORT, 0);
    }

    function drawWorld(world, vp, camWorld, clip, clipOn, portalDraw, res, isMain) {
      var camPos = [camWorld[12], camWorld[13], camWorld[14]];
      var t = performance.now() * 0.001;
      beginScenePass(vp, camPos, clip, clipOn, t);
      var b, wuv;
      for (var i = 0; i < world.blocks.length; i++) {
        b = world.blocks[i];
        if (!inFrustum(camWorld, b.p, M.vLen(b.s) * 0.5)) continue;
        wuv = !b.portalable && b.mat !== 'hazard';
        drawBox(modelBox(b.p, b.s), T[b.mat] || T.wall, b.tint, b.emissive, b.gloss, wuv);
      }
      for (var j = 0; j < world.buttons.length; j++) {
        var btn = world.buttons[j];
        if (!inFrustum(camWorld, btn.p, 1.4)) continue;
        var press = btn.active ? 0.06 : 0;
        drawBox(modelBox([btn.p[0], btn.p[1] - 0.08 - press * 0.5, btn.p[2]],
                         [btn.size[0], 0.16 - press, btn.size[1]]),
                T.button, btn.active ? [0.45, 1.15, 0.72] : btn.tint,
                btn.active ? [0.08, 0.42, 0.20] : [0.08, 0.03, 0.0], 0.22, false);
      }
      for (var k = 0; k < world.doors.length; k++) {
        var d = world.doors[k];
        var dp = [d.p[0] + d.openOffset[0] * d.openT,
                  d.p[1] + d.openOffset[1] * d.openT,
                  d.p[2] + d.openOffset[2] * d.openT];
        if (!inFrustum(camWorld, dp, M.vLen(d.s) * 0.5)) continue;
        var open = d.openT > 0.9;
        drawBox(modelBox(dp, d.s), T.door,
          open ? [0.55, 1.25, 1.1] : [0.9, 0.95, 1.0],
          open ? [0.04, 0.22, 0.20] : [0.02, 0.06, 0.06], 0.28, false);
      }
      if (world.exit && inFrustum(camWorld, world.exit.p, M.vLen(world.exit.s) * 0.5)) {
        drawBox(modelBox(world.exit.p, world.exit.s), T.exit,
          [0.9, 1.1, 1.0], [0.22, 0.52, 0.44], 0.5, false);
      }
      for (var c = 0; c < world.cubes.length; c++) {
        var cube = world.cubes[c];
        if (!inFrustum(camWorld, cube.p, 0.7)) continue;
        var sz = cube.half * 2;
        drawBox(modelBox(cube.p, [sz, sz, sz]), T.cube,
          cube.held ? [1.15, 1.08, 0.95] : [1, 1, 1],
          cube.held ? [0.10, 0.06, 0.01] : [0.02, 0.012, 0.0], 0.35, false);
      }
      if (portalDraw) {
        beginPortalPass(vp, camPos, clip, clipOn, res, t);
        for (var pIdx = 0; pIdx < 2; pIdx++) {
          var pd = portalDraw[pIdx];
          if (!pd || !pd.portal || pd.hidden) continue;
          var P0 = pd.portal;
          if (!inFrustum(camWorld, P0.p, 1.4)) continue;
          drawPortal(M.m4Mul(P0.matrix, M.m4Scale([P0.w, P0.h, 1])),
                     PORTAL_COLORS[pIdx], pd.tex, pd.active);
        }
      }
      // 手持裂隙发生器（仅主视角）
      if (isMain) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        var bobX = Math.sin(bobPhase) * 0.008, bobY = Math.abs(Math.cos(bobPhase)) * 0.007;
        var base = M.m4Mul(camWorld, M.m4Translate([0.30 + bobX, -0.25 + bobY, -0.54 + recoil * 0.055]));
        base = M.m4Mul(base, rotMat(M.qAxisAngle([0, 0, 1], -0.10)));
        base = M.m4Mul(base, rotMat(M.qAxisAngle([1, 0, 0], -recoil * 0.14)));
        beginScenePass(vp, camPos, null, 0, t);
        function part(pos, size, tex, tint, em, gloss, rx, rz) {
          var m = M.m4Mul(base, M.m4Translate(pos));
          if (rx) m = M.m4Mul(m, rotMat(M.qAxisAngle([1, 0, 0], rx)));
          if (rz) m = M.m4Mul(m, rotMat(M.qAxisAngle([0, 0, 1], rz)));
          m = M.m4Mul(m, M.m4Scale(size));
          drawBox(m, tex, tint, em, gloss, false);
        }
        var C = PORTAL_COLORS[0], A = PORTAL_COLORS[1];
        var hasA = !!world.portals[0], hasB = !!world.portals[1];
        var coreCol = hasA && hasB ? C : (hasA ? C : (hasB ? A : [0.16, 0.42, 0.44]));
        var flash = 1 + recoil * 3.5;
        part([0, -0.105, 0.065], [0.062, 0.15, 0.075], T.gun, [0.85, 0.9, 0.95], [0, 0, 0], 0.30, 0.24);
        part([0, 0, 0], [0.105, 0.095, 0.24], T.gun, [0.95, 1.0, 1.05], [0.01, 0.02, 0.025], 0.42);
        part([0, 0.062, -0.02], [0.085, 0.035, 0.19], T.wall, [0.9, 0.95, 1.0], [0, 0, 0], 0.38);
        part([-0.072, 0.018, -0.155], [0.026, 0.056, 0.15], T.gun, [0.85, 0.9, 0.95], [0, 0, 0], 0.40, 0, -0.28);
        part([0.072, 0.018, -0.155], [0.026, 0.056, 0.15], T.gun, [0.85, 0.9, 0.95], [0, 0, 0], 0.40, 0, 0.28);
        for (var h = 0; h < 3; h++) {
          part([0.056, 0.0, 0.01 + h * 0.035], [0.01, 0.055, 0.014], T.wall, [0.6, 0.7, 0.78], [0, 0, 0], 0.25);
        }
        part([0, 0.015, -0.145], [0.072, 0.066, 0.06], T.wall, [0.7, 0.8, 0.85], [0, 0, 0], 0.35);
        part([0, 0.015, -0.178], [0.052, 0.048, 0.022], T.exit, [1, 1, 1],
          [coreCol[0] * 0.55 * flash, coreCol[1] * 0.55 * flash, coreCol[2] * 0.55 * flash], 0.7);
        part([0, 0.015, -0.208], [0.132, 0.094, 0.018], T.door, [0.8, 0.9, 0.95],
          [coreCol[0] * 0.14 * flash, coreCol[1] * 0.14 * flash, coreCol[2] * 0.14 * flash], 0.45);
        part([-0.028, 0.084, 0.035], [0.018, 0.012, 0.032], T.exit, [1, 1, 1],
          hasA ? [C[0] * 0.9, C[1] * 0.9, C[2] * 0.9] : [0.02, 0.05, 0.05], 0.6);
        part([0.028, 0.084, 0.035], [0.018, 0.012, 0.032], T.exit, [1, 1, 1],
          hasB ? [A[0] * 0.9, A[1] * 0.9, A[2] * 0.9] : [0.05, 0.03, 0.01], 0.6);
      }
    }

    function clipFor(portal) {
      return [portal.normal[0], portal.normal[1], portal.normal[2],
              -M.vDot(portal.normal, portal.p) + 0.02];
    }
    function virtualView(camWorld, a, b) {
      return M.m4Mul(P.portalTransform(a, b), camWorld);
    }
    function renderPass(fbo, world, virtualCamWorld, proj, clip, portalDraw, isMain) {
      var w = fbo ? fbo.w : W, h = fbo ? fbo.h : H;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo ? fbo.fb : null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(FOG[0], FOG[1], FOG[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var view = M.m4InvRigid(virtualCamWorld);
      var vp = M.m4Mul(proj, view);
      drawWorld(world, vp, virtualCamWorld, clip, !!clip, portalDraw, [w, h], isMain);
    }

    var lastT = performance.now();
    function render(world) {
      var frameStart = performance.now();
      resize();
      var now = frameStart;
      var rdt = Math.min(0.05, Math.max(0.001, (now - lastT) * 0.001));
      lastT = now;
      recoil = Math.max(0, recoil - rdt * 5.5);
      var hspeed = Math.sqrt(world.player.v[0] * world.player.v[0] + world.player.v[2] * world.player.v[2]);
      bobPhase += rdt * (world.player.grounded ? hspeed * 2.4 : 0.4);
      var proj = M.m4Perspective(FOV, aspect, 0.07, 140);
      var basis = M.qBasis(world.player.q);
      var eye = P.playerEye(world);
      var camWorld = M.m4FromBasis(basis.right, basis.up, basis.back, eye);
      var A = world.portals[0], B = world.portals[1];

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);

      var visA = A && portalVisible(camWorld, A);
      var visB = B && portalVisible(camWorld, B);
      var mainA = { portal: A, tex: T.blank, active: false };
      var mainB = { portal: B, tex: T.blank, active: false };

      if (A && B && (visA || visB)) {
        var clipB = clipFor(B), clipA = clipFor(A);
        var useInner = TIERS[tier].inner > 0;
        if (visA) {
          var camA = virtualView(camWorld, A, B);
          if (useInner) {
            var camA2 = virtualView(camA, A, B);
            renderPass(fboInner[0], world, camA2, proj, clipB,
              [{ portal: A, tex: T.blank, active: false }, { portal: B, hidden: true }], false);
          }
          renderPass(fboOuter[0], world, camA, proj, clipB,
            [{ portal: A, tex: useInner ? fboInner[0].tex : T.blank, active: useInner },
             { portal: B, hidden: true }], false);
          mainA = { portal: A, tex: fboOuter[0].tex, active: true };
        }
        if (visB) {
          var camB = virtualView(camWorld, B, A);
          if (useInner) {
            var camB2 = virtualView(camB, B, A);
            renderPass(fboInner[1], world, camB2, proj, clipA,
              [{ portal: A, hidden: true }, { portal: B, tex: T.blank, active: false }], false);
          }
          renderPass(fboOuter[1], world, camB, proj, clipA,
            [{ portal: A, hidden: true },
             { portal: B, tex: useInner ? fboInner[1].tex : T.blank, active: useInner }], false);
          mainB = { portal: B, tex: fboOuter[1].tex, active: true };
        }
      }
      renderPass(null, world, camWorld, proj, null, [mainA, mainB], true);

      // 自适应画质：综合渲染耗时与实际帧间隔（含迟滞，避免抖动）
      var cost = performance.now() - frameStart;
      avgCost = avgCost * 0.90 + cost * 0.10;
      var slow = avgCost > 12 || rdt > 0.022;
      var fast = avgCost < 5 && rdt < 0.014;
      if (slow) { slowFrames++; fastFrames = 0; }
      else if (fast) { fastFrames++; slowFrames = 0; }
      else { slowFrames = Math.max(0, slowFrames - 1); fastFrames = Math.max(0, fastFrames - 1); }
      if (slowFrames > 24 && tier < TIERS.length - 1) { tier++; slowFrames = 0; resize(); }
      else if (fastFrames > 150 && tier > 0) { tier--; fastFrames = 0; resize(); }
    }

    return {
      render: render, resize: resize, gl: gl,
      pulse: function () { recoil = 1; },
      quality: function () { return tier; }
    };
  }

  R.Renderer = { create: create, PORTAL_COLORS: PORTAL_COLORS };
})(window);

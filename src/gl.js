/* RIFTWORKS - WebGL 基础封装：着色器、网格、帧缓冲与程序化纹理 */
(function (root) {
  'use strict';
  var R = (root.RIFT = root.RIFT || {});
  var M = R.M;

  var VS_SCENE = [
    'attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUV;',
    'uniform mat4 uMVP; uniform mat4 uModel; uniform mat3 uNormalMat;',
    'uniform float uWorldUV; uniform float uTile;',
    'varying vec3 vWorld; varying vec3 vNormal; varying vec2 vUV;',
    'void main(){',
    '  vec4 w = uModel * vec4(aPos, 1.0);',
    '  vWorld = w.xyz; vNormal = normalize(uNormalMat * aNormal);',
    '  if (uWorldUV > 0.5) {',
    '    vec3 an = abs(aNormal);',
    '    if (an.y > 0.5) vUV = w.xz * uTile;',
    '    else if (an.x > 0.5) vUV = w.zy * uTile;',
    '    else vUV = w.xy * uTile;',
    '  } else vUV = aUV;',
    '  gl_Position = uMVP * uModel * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var FS_SCENE = [
    'precision highp float;',
    'varying vec3 vWorld; varying vec3 vNormal; varying vec2 vUV;',
    'uniform sampler2D uTex; uniform vec3 uTint; uniform vec3 uEmissive;',
    'uniform vec3 uLightDir; uniform vec3 uCamPos;',
    'uniform vec4 uClip; uniform float uClipOn;',
    'uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;',
    'uniform float uGloss; uniform float uTime;',
    'void main(){',
    '  if (uClipOn > 0.5 && dot(vWorld, uClip.xyz) + uClip.w < 0.0) discard;',
    '  vec4 tex = texture2D(uTex, vUV);',
    '  vec3 n = normalize(vNormal);',
    '  vec3 viewDir = normalize(uCamPos - vWorld);',
    '  float diff = max(dot(n, uLightDir), 0.0);',
    '  float fill = max(dot(n, normalize(vec3(-0.55, 0.30, -0.78))), 0.0) * 0.30;',
    '  float hemi = 0.15 + 0.10 * n.y;',
    '  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);',
    '  vec3 lit = tex.rgb * uTint * (0.30 + diff * 0.68 + fill + hemi);',
    '  vec3 h = normalize(uLightDir + viewDir);',
    '  lit += vec3(pow(max(dot(n, h), 0.0), 40.0) * uGloss * (0.7 + 0.5 * fresnel));',
    '  lit += uTint * fresnel * 0.035;',
    '  float pulse = 0.90 + 0.10 * sin(uTime * 2.1 + vWorld.x * 0.35 + vWorld.z * 0.35);',
    '  lit += uEmissive * pulse * (1.0 + fresnel * 0.35);',
    '  float dist = length(uCamPos - vWorld);',
    '  lit = mix(lit, uFogColor, smoothstep(uFogNear, uFogFar, dist));',
    '  gl_FragColor = vec4(lit, tex.a);',
    '}'
  ].join('\n');

  var FS_PORTAL = [
    'precision highp float;',
    'varying vec3 vWorld; varying vec3 vNormal; varying vec2 vUV;',
    'uniform sampler2D uViewTex; uniform vec2 uResolution;',
    'uniform vec3 uColor; uniform float uTime; uniform float uActive;',
    'uniform vec4 uClip; uniform float uClipOn; uniform vec3 uCamPos;',
    'uniform vec3 uFogColor;',
    'void main(){',
    '  if (uClipOn > 0.5 && dot(vWorld, uClip.xyz) + uClip.w < 0.0) discard;',
    '  vec2 p = vUV * 2.0 - 1.0;',
    '  vec2 q = abs(p) - vec2(0.76, 0.76);',
    '  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.20;',
    '  if (d > 0.022) discard;',
    '  float a = atan(p.y, p.x);',
    '  float r = length(p);',
    '  float swirl = sin(a * 7.0 + uTime * 2.8 - d * 28.0) * 0.5 + 0.5;',
    '  float swirl2 = sin(a * 13.0 - uTime * 3.6 + r * 22.0) * 0.5 + 0.5;',
    '  float grain = sin(p.x * 19.0 + uTime * 1.7) * sin(p.y * 23.0 - uTime * 1.9) * 0.5 + 0.5;',
    '  float rim = smoothstep(-0.20, -0.015, d);',
    '  float hot = smoothstep(-0.055, 0.005, d);',
    '  float spark = smoothstep(0.66, 0.98, swirl * 0.52 + swirl2 * 0.30 + grain * 0.18);',
    '  vec3 col;',
    '  if (uActive > 0.5) {',
    '    vec2 suv = gl_FragCoord.xy / uResolution;',
    '    float warp = smoothstep(-0.32, 0.0, d) * 0.006;',
    '    suv += normalize(p + vec2(0.0001)) * warp * (0.5 + 0.5 * cos(uTime * 3.0 + a * 5.0));',
    '    vec3 view = texture2D(uViewTex, clamp(suv, vec2(0.002), vec2(0.998))).rgb;',
    '    view = view * 0.93 + uColor * 0.04;',
    '    vec3 glow = uColor * (0.72 + 0.90 * spark) + vec3(1.0, 0.96, 0.90) * hot * 0.40;',
    '    col = mix(view, glow, rim * 0.92);',
    '    col += uColor * exp(-abs(d + 0.105) * 20.0) * 0.38;',
    '    col *= 1.0 - smoothstep(-0.26, 0.02, d) * 0.12;',
    '  } else {',
    '    col = vec3(0.025, 0.04, 0.06) + uColor * (rim * (0.70 + 0.85 * spark) + hot * 0.35);',
    '  }',
    '  float dist = length(uCamPos - vWorld);',
    '  col = mix(col, uFogColor, smoothstep(30.0, 52.0, dist));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile error: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
    }
    var u = {};
    var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return {
      prog: p, u: u,
      aPos: gl.getAttribLocation(p, 'aPos'),
      aNormal: gl.getAttribLocation(p, 'aNormal'),
      aUV: gl.getAttribLocation(p, 'aUV')
    };
  }

  function createMesh(gl, pos, norm, uv, idx) {
    function buf(data, target) {
      var b = gl.createBuffer();
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return b;
    }
    return {
      pos: buf(new Float32Array(pos), gl.ARRAY_BUFFER),
      norm: buf(new Float32Array(norm), gl.ARRAY_BUFFER),
      uv: buf(new Float32Array(uv), gl.ARRAY_BUFFER),
      idx: buf(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER),
      count: idx.length
    };
  }

  function bindMesh(gl, shader, mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos);
    gl.enableVertexAttribArray(shader.aPos);
    gl.vertexAttribPointer(shader.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.norm);
    gl.enableVertexAttribArray(shader.aNormal);
    gl.vertexAttribPointer(shader.aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv);
    gl.enableVertexAttribArray(shader.aUV);
    gl.vertexAttribPointer(shader.aUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
  }

  /** 单位立方体 [-0.5,0.5]^3，每面独立法线与 UV */
  function createBoxMesh(gl) {
    var f = [
      { n: [0, 0, 1],  v: [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]] },
      { n: [0, 0,-1],  v: [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]] },
      { n: [1, 0, 0],  v: [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]] },
      { n: [-1,0, 0],  v: [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]] },
      { n: [0, 1, 0],  v: [[-0.5,0.5,0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5],[-0.5,0.5,-0.5]] },
      { n: [0,-1, 0],  v: [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5],[-0.5,-0.5,0.5]] }
    ];
    var pos = [], norm = [], uv = [], idx = [];
    var quadUV = [[0,0],[1,0],[1,1],[0,1]];
    for (var i = 0; i < f.length; i++) {
      var base = i * 4;
      for (var j = 0; j < 4; j++) {
        pos.push.apply(pos, f[i].v[j]);
        norm.push.apply(norm, f[i].n);
        uv.push(quadUV[j][0], quadUV[j][1]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return createMesh(gl, pos, norm, uv, idx);
  }

  /** 单位平面 XY，法线 +Z */
  function createQuadMesh(gl) {
    return createMesh(gl,
      [-0.5,-0.5,0, 0.5,-0.5,0, 0.5,0.5,0, -0.5,0.5,0],
      [0,0,1, 0,0,1, 0,0,1, 0,0,1],
      [0,0, 1,0, 1,1, 0,1],
      [0,1,2, 0,2,3]);
  }

  function createFBO(gl, w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb: fb, tex: tex, w: w, h: h };
  }

  function resizeFBO(gl, fbo, w, h) {
    if (fbo.w === w && fbo.h === h) return;
    fbo.w = w; fbo.h = h;
    gl.bindTexture(gl.TEXTURE_2D, fbo.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  function uploadTexture(gl, canvas, repeat) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var m = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, m);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, m);
    return tex;
  }

  function solidTexture(gl, r, g, b) {
    var c = document.createElement('canvas');
    c.width = c.height = 2;
    var ctx = c.getContext('2d');
    ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
    ctx.fillRect(0, 0, 2, 2);
    return uploadTexture(gl, c, false);
  }

  /* ---------- 程序化纹理：完全原创的工业测试室视觉 ---------- */
  function makeCanvas(size, draw) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    return c;
  }

  function grain(g, s, count, alpha) {
    var seed = 9173;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    for (var i = 0; i < count; i++) {
      var v = rnd() > 0.5 ? 255 : 0;
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (alpha * rnd()).toFixed(3) + ')';
      g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  }
  function bolt(g, x, y, r) {
    g.fillStyle = 'rgba(8,14,20,0.65)';
    g.beginPath(); g.arc(x, y, r + 1, 0, 6.283); g.fill();
    g.fillStyle = '#7893a4';
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(12,20,28,0.75)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x - r * 0.65, y); g.lineTo(x + r * 0.65, y); g.stroke();
  }

  function buildTextures(gl) {
    var T = {};

    // 暗色结构墙：分层钢制舱壁、倒角接缝、铆钉与导光槽
    T.wall = uploadTexture(gl, makeCanvas(256, function (g, s) {
      var gr = g.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, '#2b394b'); gr.addColorStop(0.5, '#233040'); gr.addColorStop(1, '#1c2735');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(130,175,200,0.07)'; g.lineWidth = 1;
      for (var i = 16; i < s; i += 16) {
        g.beginPath(); g.moveTo(i + 0.5, 0); g.lineTo(i + 0.5, s); g.stroke();
      }
      // 上下横向结构带
      g.fillStyle = 'rgba(10,17,25,0.45)'; g.fillRect(0, 0, s, 10); g.fillRect(0, s - 10, s, 10);
      g.fillStyle = 'rgba(140,180,205,0.12)'; g.fillRect(0, 10, s, 2); g.fillRect(0, s - 12, s, 2);
      // 中央嵌板与散热格栅
      g.fillStyle = 'rgba(10,17,26,0.30)'; g.fillRect(20, 34, s - 40, s - 68);
      g.strokeStyle = 'rgba(125,170,195,0.16)'; g.lineWidth = 1.5;
      g.strokeRect(20.5, 34.5, s - 41, s - 69);
      g.fillStyle = 'rgba(8,13,20,0.55)';
      for (var v = 0; v < 5; v++) g.fillRect(36, 50 + v * 9, 44, 4);
      g.fillStyle = 'rgba(90,220,215,0.10)'; g.fillRect(0, 124, s, 8);
      g.fillStyle = 'rgba(150,235,230,0.18)'; g.fillRect(0, 126, s, 2);
      bolt(g, 12, 20, 2.5); bolt(g, s - 12, 20, 2.5);
      bolt(g, 12, s - 20, 2.5); bolt(g, s - 12, s - 20, 2.5);
      g.fillStyle = 'rgba(175,205,220,0.18)'; g.font = 'bold 10px monospace';
      g.fillText('RW // 07', 164, 62);
      grain(g, s, 900, 0.05);
    }), true);

    // 可附着陶瓷面板：暖瓷白、双倒角边框、蚀刻斜纹、定位准星与编号
    T.panel = uploadTexture(gl, makeCanvas(512, function (g, s) {
      var gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, '#e6eef0'); gr.addColorStop(0.55, '#d5e0e5'); gr.addColorStop(1, '#c4d2d9');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      for (var y = 0; y < s; y += 24) g.fillRect(0, y, s, 2);
      g.strokeStyle = 'rgba(60,88,104,0.11)'; g.lineWidth = 1;
      for (var k = -s; k < s * 2; k += 26) {
        g.beginPath(); g.moveTo(k, 0); g.lineTo(k + s, s); g.stroke();
      }
      // 外倒角与内嵌框
      g.strokeStyle = 'rgba(28,48,62,0.62)'; g.lineWidth = 8; g.strokeRect(4, 4, s - 8, s - 8);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.strokeRect(11, 11, s - 22, s - 22);
      g.strokeStyle = 'rgba(40,66,82,0.30)'; g.lineWidth = 2; g.strokeRect(26, 26, s - 52, s - 52);
      // 定位角标
      var c = 42;
      g.strokeStyle = 'rgba(32,58,74,0.55)'; g.lineWidth = 5;
      [[16,16,1,1],[s-16,16,-1,1],[16,s-16,1,-1],[s-16,s-16,-1,-1]].forEach(function (p) {
        g.beginPath();
        g.moveTo(p[0], p[1] + p[3] * c); g.lineTo(p[0], p[1]);
        g.lineTo(p[0] + p[2] * c, p[1]); g.stroke();
      });
      // 中央裂隙校准圆环
      g.strokeStyle = 'rgba(42,74,90,0.28)'; g.lineWidth = 3;
      g.beginPath(); g.arc(256, 256, 86, 0, 6.283); g.stroke();
      g.setLineDash([10, 14]);
      g.beginPath(); g.arc(256, 256, 108, 0, 6.283); g.stroke();
      g.setLineDash([]);
      [[-118,0],[118,0],[0,-118],[0,118]].forEach(function (p) {
        g.fillStyle = 'rgba(42,74,90,0.35)';
        g.fillRect(256 + p[0] - (p[0] ? 0 : 2), 256 + p[1] - (p[1] ? 0 : 2),
                   p[0] ? 14 : 4, p[1] ? 14 : 4);
      });
      g.fillStyle = 'rgba(38,66,80,0.42)'; g.font = 'bold 20px monospace'; g.textAlign = 'center';
      g.fillText('RIFT SURFACE // 01', 256, 266);
      g.font = 'bold 13px monospace'; g.textAlign = 'left'; g.fillText('α / β', 40, 62);
      g.textAlign = 'right'; g.fillText('RW-LAB', s - 40, s - 46);
      grain(g, s, 1800, 0.04);
    }), false);

    // 地面：菱形防滑钢板 + 检修缝与螺栓
    T.floor = uploadTexture(gl, makeCanvas(256, function (g, s) {
      g.fillStyle = '#1d2835'; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(130,172,195,0.13)'; g.lineWidth = 1;
      for (var i = -s; i < s * 2; i += 28) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke();
        g.beginPath(); g.moveTo(i + s, 0); g.lineTo(i, s); g.stroke();
      }
      g.strokeStyle = 'rgba(8,14,21,0.72)'; g.lineWidth = 4;
      g.strokeRect(2, 2, s - 4, s - 4);
      g.strokeStyle = 'rgba(140,180,200,0.12)'; g.lineWidth = 1;
      g.strokeRect(6.5, 6.5, s - 13, s - 13);
      bolt(g, 14, 14, 2); bolt(g, s - 14, 14, 2);
      bolt(g, 14, s - 14, 2); bolt(g, s - 14, s - 14, 2);
      grain(g, s, 800, 0.05);
    }), true);

    // 天花：条栅与嵌入式冷光带
    T.ceiling = uploadTexture(gl, makeCanvas(256, function (g, s) {
      g.fillStyle = '#161f2a'; g.fillRect(0, 0, s, s);
      for (var x = 0; x < s; x += 32) {
        g.fillStyle = '#222f3d'; g.fillRect(x, 0, 20, s);
        g.fillStyle = 'rgba(8,13,20,0.6)'; g.fillRect(x + 20, 0, 4, s);
        g.fillStyle = 'rgba(140,175,195,0.06)'; g.fillRect(x + 2, 0, 2, s);
      }
      g.fillStyle = 'rgba(45,210,205,0.16)'; g.fillRect(0, 120, s, 16);
      g.fillStyle = 'rgba(150,245,240,0.28)'; g.fillRect(0, 126, s, 4);
      grain(g, s, 500, 0.04);
    }), true);

    // 琥珀配重方块：机加工合金、斜切高光、能量核心与警示边
    T.cube = uploadTexture(gl, makeCanvas(512, function (g, s) {
      var gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, '#d3a462'); gr.addColorStop(0.5, '#b58445'); gr.addColorStop(1, '#966a34');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(50,30,12,0.30)'; g.lineWidth = 2;
      for (var i = 20; i < s; i += 16) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke();
      }
      // 倒角外框
      g.strokeStyle = '#2c2015'; g.lineWidth = 20; g.strokeRect(10, 10, s - 20, s - 20);
      g.strokeStyle = '#f2d79d'; g.lineWidth = 4; g.strokeRect(24, 24, s - 48, s - 48);
      g.strokeStyle = 'rgba(48,30,14,0.65)'; g.lineWidth = 2; g.strokeRect(34, 34, s - 68, s - 68);
      // 四角警示条
      g.fillStyle = '#2b2015';
      [[40,40],[s-40,40],[40,s-40],[s-40,s-40]].forEach(function (p) {
        g.save(); g.translate(p[0], p[1]); g.rotate(-0.7);
        for (var b = 0; b < 3; b++) g.fillRect(-18 + b * 12, -6, 6, 12);
        g.restore();
      });
      bolt(g, 58, 58, 6); bolt(g, s - 58, 58, 6);
      bolt(g, 58, s - 58, 6); bolt(g, s - 58, s - 58, 6);
      // 核心徽记
      g.fillStyle = '#241b12';
      g.beginPath(); g.arc(256, 256, 96, 0, 6.283); g.fill();
      var core = g.createRadialGradient(256, 256, 10, 256, 256, 82);
      core.addColorStop(0, '#ffe7ae'); core.addColorStop(0.55, '#e8a44d'); core.addColorStop(1, '#8a5622');
      g.strokeStyle = core; g.lineWidth = 9;
      g.beginPath(); g.arc(256, 256, 76, 0, 6.283); g.stroke();
      g.beginPath(); g.moveTo(256, 194); g.lineTo(310, 292); g.lineTo(202, 292); g.closePath(); g.stroke();
      g.fillStyle = '#f6d99a'; g.font = 'bold 20px monospace'; g.textAlign = 'center';
      g.fillText('MASS / 42', 256, 420);
      grain(g, s, 1400, 0.04);
    }), false);

    // 导光装饰条：深灰外壳 + 分段青色扩散条
    T.accent = uploadTexture(gl, makeCanvas(256, function (g, s) {
      g.fillStyle = '#1a2732'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(8,13,20,0.6)'; g.fillRect(0, 92, s, 72);
      var gr = g.createLinearGradient(0, 100, 0, 156);
      gr.addColorStop(0, '#2a9c98'); gr.addColorStop(0.45, '#74f5ec'); gr.addColorStop(1, '#1f8a8a');
      g.fillStyle = gr; g.fillRect(0, 106, s, 44);
      g.fillStyle = 'rgba(255,255,255,0.60)'; g.fillRect(0, 116, s, 5);
      g.fillStyle = 'rgba(8,14,20,0.55)';
      for (var x = 0; x < s; x += 32) g.fillRect(x, 104, 7, 48);
    }), true);

    // 危险底面：警戒斜纹 + 磨损
    T.hazard = uploadTexture(gl, makeCanvas(256, function (g, s) {
      g.fillStyle = '#45121c'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#e04958';
      for (var k = -s; k < s * 2; k += 56) {
        g.beginPath();
        g.moveTo(k, 0); g.lineTo(k + 28, 0);
        g.lineTo(k + 28 + s, s); g.lineTo(k + s, s);
        g.closePath(); g.fill();
      }
      g.fillStyle = 'rgba(18,6,10,0.28)'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(255,190,190,0.10)';
      for (var y = 0; y < s; y += 8) g.fillRect(0, y, s, 1);
      grain(g, s, 1200, 0.12);
    }), true);

    // 压力板：八角金属基座 + 同心发光环 + 配重标记
    T.button = uploadTexture(gl, makeCanvas(512, function (g, s) {
      g.fillStyle = '#1f2c37'; g.fillRect(0, 0, s, s);
      g.strokeStyle = '#5b7485'; g.lineWidth = 10; g.strokeRect(8, 8, s - 16, s - 16);
      g.strokeStyle = 'rgba(10,16,22,0.7)'; g.lineWidth = 4; g.strokeRect(22, 22, s - 44, s - 44);
      // 同心环
      g.strokeStyle = '#c7833b'; g.lineWidth = 12;
      g.beginPath(); g.arc(256, 256, 178, 0, 6.283); g.stroke();
      g.strokeStyle = '#f0bd72'; g.lineWidth = 4;
      g.beginPath(); g.arc(256, 256, 154, 0, 6.283); g.stroke();
      g.fillStyle = '#d99042';
      g.beginPath(); g.arc(256, 256, 86, 0, 6.283); g.fill();
      g.strokeStyle = '#1f2c37'; g.lineWidth = 6;
      g.beginPath(); g.arc(256, 256, 72, 0, 6.283); g.stroke();
      g.fillStyle = '#1f2c37'; g.font = 'bold 76px monospace'; g.textAlign = 'center';
      g.fillText('W', 256, 284);
      for (var a = 0; a < 8; a++) {
        var th = a * 0.7854 + 0.3927;
        bolt(g, 256 + Math.cos(th) * 216, 256 + Math.sin(th) * 216, 6);
      }
      grain(g, s, 1000, 0.05);
    }), false);

    // 出口门：装甲横肋 + 能量菱徽 + 警示底带
    T.door = uploadTexture(gl, makeCanvas(512, function (g, s) {
      var gr = g.createLinearGradient(0, 0, s, 0);
      gr.addColorStop(0, '#2a3c4c'); gr.addColorStop(0.5, '#354c5e'); gr.addColorStop(1, '#273746');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(10,17,24,0.7)'; g.lineWidth = 8; g.strokeRect(4, 4, s - 8, s - 8);
      for (var x = 24; x < s; x += 64) {
        g.fillStyle = 'rgba(10,18,26,0.35)'; g.fillRect(x, 16, 10, s - 32);
        g.fillStyle = 'rgba(150,190,210,0.08)'; g.fillRect(x + 10, 16, 3, s - 32);
      }
      g.fillStyle = 'rgba(60,220,210,0.12)'; g.fillRect(48, 48, s - 96, s - 96);
      g.strokeStyle = '#5fe5da'; g.lineWidth = 5; g.strokeRect(48, 48, s - 96, s - 96);
      g.beginPath(); g.moveTo(256, 108); g.lineTo(380, 256); g.lineTo(256, 404); g.lineTo(132, 256); g.closePath(); g.stroke();
      g.fillStyle = 'rgba(95,229,218,0.20)';
      g.beginPath(); g.moveTo(256, 148); g.lineTo(340, 256); g.lineTo(256, 364); g.lineTo(172, 256); g.closePath(); g.fill();
      g.fillStyle = '#e8a44d'; g.fillRect(0, s - 34, s, 14);
      g.fillStyle = '#241c15';
      for (var k = 0; k < s; k += 44) g.fillRect(k, s - 34, 20, 14);
      grain(g, s, 1400, 0.05);
    }), false);

    // 出口光幕：流动扫描线与柔和光晕
    T.exit = uploadTexture(gl, makeCanvas(256, function (g, s) {
      var gr = g.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, '#1b9f96'); gr.addColorStop(0.5, '#a6ffea'); gr.addColorStop(1, '#1b9f96');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(255,255,255,0.26)';
      for (var y = 0; y < s; y += 18) g.fillRect(0, y, s, 3);
      g.fillStyle = 'rgba(10,40,40,0.16)';
      for (var x = 0; x < s; x += 32) g.fillRect(x, 0, 3, s);
    }), true);

    // 传送枪机身：拉丝深色合金、精密刻线与双色状态条
    T.gun = uploadTexture(gl, makeCanvas(256, function (g, s) {
      var gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, '#394857'); gr.addColorStop(0.5, '#273340'); gr.addColorStop(1, '#1b242e');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(150,190,210,0.12)'; g.lineWidth = 1;
      for (var y = 0; y < s; y += 6) {
        g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(s, y + 0.5); g.stroke();
      }
      g.fillStyle = 'rgba(10,16,22,0.5)'; g.fillRect(0, 0, s, 18); g.fillRect(0, s - 18, s, 18);
      g.fillStyle = 'rgba(76,224,216,0.35)'; g.fillRect(0, 28, s, 5);
      g.fillStyle = 'rgba(242,169,78,0.35)'; g.fillRect(0, s - 33, s, 5);
      bolt(g, 18, 54, 4); bolt(g, s - 18, 54, 4);
      bolt(g, 18, s - 54, 4); bolt(g, s - 18, s - 54, 4);
      grain(g, s, 700, 0.05);
    }), false);

    T.blank = solidTexture(gl, 6, 10, 16);
    return T;
  }

  R.GL = {
    VS_SCENE: VS_SCENE, FS_SCENE: FS_SCENE, FS_PORTAL: FS_PORTAL,
    compile: compile, createProgram: createProgram,
    createBoxMesh: createBoxMesh, createQuadMesh: createQuadMesh,
    bindMesh: bindMesh, createFBO: createFBO, resizeFBO: resizeFBO,
    buildTextures: buildTextures
  };
})(window);

/* RIFTWORKS - 七个原创测试室（由易到难） */
(function (root) {
  'use strict';
  var R = (root.RIFT = root.RIFT || {});

  function B(x0, x1, y0, y1, z0, z1, mat, opt) {
    var o = opt || {};
    return {
      p: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5],
      s: [x1 - x0, y1 - y0, z1 - z0],
      mat: mat || 'wall',
      solid: o.solid !== false,
      portalable: !!o.portalable,
      uvScale: o.uvScale || 1,
      tint: o.tint || [1, 1, 1],
      emissive: o.emissive || [0, 0, 0],
      gloss: o.gloss !== undefined ? o.gloss : 0.08
    };
  }
  /** 壳层：内空间 [x0,x1]×[y0,y1]×[z0,z1]，墙体厚 0.5 向外 */
  function shell(x0, x1, y0, y1, z0, z1, opt) {
    var o = opt || {}, b = [];
    if (o.floor !== false) b.push(B(x0, x1, y0 - 0.5, y0, z0, z1, 'floor'));
    if (o.ceil !== false) b.push(B(x0, x1, y1, y1 + 0.5, z0, z1, 'ceiling'));
    if (o.west !== false) b.push(B(x0 - 0.5, x0, o.minY !== undefined ? o.minY : y0, y1, z0, z1, 'wall'));
    if (o.east !== false) b.push(B(x1, x1 + 0.5, o.minY !== undefined ? o.minY : y0, y1, z0, z1, 'wall'));
    if (o.north !== false) b.push(B(x0, x1, o.minY !== undefined ? o.minY : y0, y1, z0 - 0.5, z0, 'wall'));
    if (o.south !== false) b.push(B(x0, x1, o.minY !== undefined ? o.minY : y0, y1, z1, z1 + 0.5, 'wall'));
    return b;
  }
  function panelZ(z, x0, x1, y0, y1, side) {
    return side > 0 ? B(x0, x1, y0, y1, z, z + 0.08, 'panel', { portalable: true })
                    : B(x0, x1, y0, y1, z - 0.08, z, 'panel', { portalable: true });
  }
  function panelX(x, z0, z1, y0, y1, side) {
    return side > 0 ? B(x, x + 0.08, y0, y1, z0, z1, 'panel', { portalable: true })
                    : B(x - 0.08, x, y0, y1, z0, z1, 'panel', { portalable: true });
  }
  function panelY(y, x0, x1, z0, z1, side) {
    return side > 0 ? B(x0, x1, y, y + 0.08, z0, z1, 'panel', { portalable: true })
                    : B(x0, x1, y - 0.08, y, z0, z1, 'panel', { portalable: true });
  }
  function accent(x0, x1, y0, y1, z0, z1) { return B(x0, x1, y0, y1, z0, z1, 'accent', { emissive: [0.05, 0.28, 0.27] }); }
  /** 非实体导光装饰：只参与渲染，不影响碰撞、射线与裂隙附着 */
  function lamp(x0, x1, y0, y1, z0, z1, warm) {
    return B(x0, x1, y0, y1, z0, z1, 'accent', {
      solid: false,
      emissive: warm ? [0.30, 0.16, 0.03] : [0.05, 0.30, 0.30],
      gloss: 0.45
    });
  }
  function exitGate(p, s) {
    return { p: p, s: s };
  }
  function pad(x, z, size) { return { p: [x, 0.08, z], size: [size, size] }; }

  var LEVELS = [];

  /* ---------- 01 初次裂隙：跨越断崖 ---------- */
  (function () {
    var b = shell(-6, 6, 0, 6, -10, 9, { floor: false, minY: -4.5 });
    b.push(B(-6, 6, -0.5, 0, 3, 9, 'floor'));        // 起始地面
    b.push(B(-6, 6, -0.5, 0, -10, -2, 'floor'));     // 对岸地面
    b.push(B(-6, 6, -4.8, -4.3, -2, 3, 'hazard'));   // 断崖底部危险区
    b.push(panelX(-6, 4, 7, 0.2, 3.2, +1));          // 起始侧西墙面板
    b.push(panelZ(-10, -2, 2, 0.2, 3.2, +1));        // 对岸北墙面板
    b.push(accent(-6, -5.9, 0.1, 0.35, 3, 9));
    b.push(accent(5.9, 6, 0.1, 0.35, -10, -2));
    b.push(lamp(-5.7, 5.7, 0.015, 0.075, 2.85, 2.98, true));   // 断崖边缘警示灯带
    b.push(lamp(-5.7, 5.7, 0.015, 0.075, -2.02, -1.89, true));
    b.push(lamp(-2.6, 2.6, 5.72, 5.84, -9.92, -9.80));          // 出口上方冷光
    LEVELS.push({
      name: '初次裂隙', sub: 'FIRST RIFT',
      hint: '在身旁的浅色陶瓷面板放置 α 裂隙，再把 β 裂隙射到对岸墙面，穿过它抵达出口。',
      spawn: [0, 0, 7], yaw: 0, killY: -4,
      blocks: b, cubes: [], buttons: [], doors: [],
      exit: exitGate([4, 1.2, -8.4], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 02 拾级而上：垂直攀升 ---------- */
  (function () {
    var b = shell(-6, 6, 0, 9, -8, 7);
    b.push(B(-6, 6, 0, 4, -8, -2, 'wall'));          // 高台
    b.push(B(-6, 6, 3.85, 4, -2, -1.7, 'accent', { emissive: [0.06, 0.30, 0.29] }));
    b.push(lamp(-5.8, 5.8, 0.015, 0.075, -1.9, -1.78));
    b.push(lamp(-2.4, 2.4, 8.72, 8.84, -7.92, -7.80));
    b.push(panelZ(7, -2, 2, 0.2, 3.2, -1));          // 低处：南墙
    b.push(panelZ(-8, -2, 2, 5.7, 8.5, +1));         // 高处：高台后墙（可越过高台前缘瞄准）
    LEVELS.push({
      name: '拾级而上', sub: 'UPWARD',
      hint: '跳跃无法登上四米高台。把两端裂隙分别连到低墙与高台后墙，一步跨越高度差。',
      spawn: [0, 0, 5], yaw: 0, killY: -4,
      blocks: b, cubes: [], buttons: [], doors: [],
      exit: exitGate([0, 5.2, -5.2], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 03 重量之钥：方块与压力板 ---------- */
  (function () {
    var b = shell(-7, 7, 0, 6, -9, 7, { east: false });
    b.push(B(7, 7.5, 0, 6, -9, -2, 'wall'));         // 东墙北段
    b.push(B(7, 7.5, 0, 6, 2, 7, 'wall'));           // 东墙南段
    b.push(B(1, 6, 0, 2.5, -8, -3, 'wall'));         // 存放方块的架子
    b.push(B(1, 6, 2.35, 2.5, -3, -2.75, 'accent', { emissive: [0.28, 0.16, 0.04] }));
    b.push(B(7.5, 11, -0.5, 0, -3, 3, 'floor'));     // 出口小室
    b.push(B(7.5, 11, 6, 6.5, -3, 3, 'ceiling'));
    b.push(B(11, 11.5, 0, 6, -3, 3, 'wall'));
    b.push(B(7.5, 11, 0, 6, -3.5, -3, 'wall'));
    b.push(B(7.5, 11, 0, 6, 3, 3.5, 'wall'));
    b.push(lamp(7.02, 7.12, 4.26, 4.40, -2.05, 2.05));
    b.push(lamp(1.1, 5.9, 2.45, 2.56, -3.05, -2.92, true));
    b.push(panelZ(7, -2, 2, 0.2, 3.2, -1));          // 低处
    b.push(panelZ(-9, 1.5, 5.5, 2.65, 5.35, +1));    // 高台后方墙面
    var btn = pad(-3, 0, 1.8); btn.id = 'b1';
    LEVELS.push({
      name: '重量之钥', sub: 'WEIGHTED KEY',
      hint: '登上高台取得琥珀色配重方块（靠近后按 E 拾取/放下），放到压力板上打开东侧出口门。',
      spawn: [0, 0, 5], yaw: 0, killY: -4,
      blocks: b,
      cubes: [[3.5, 2.84, -5.5]],
      buttons: [btn],
      doors: [{ id: 'd1', p: [7.25, 2.1, 0], s: [0.5, 4.2, 4], requires: ['b1'], openOffset: [0, 4.6, 0] }],
      exit: exitGate([9.5, 1.2, 0], [0.35, 2.4, 2.4])
    });
  })();

  /* ---------- 04 动量之跃：自由落体转水平弹射 ---------- */
  (function () {
    var b = shell(-16, 16, -5, 18, -6, 6, { floor: false });
    b.push(B(-16, 4, -0.5, 0, -6, 6, 'floor'));       // 起始地面
    b.push(B(-16, 16, -5.5, -5, -6, 6, 'hazard'));    // 深渊危险底面
    b.push(B(7, 16, -5, 0, -4, 4, 'wall'));           // 出口平台
    b.push(B(-3, 0, 0, 4, -2, 2, 'wall'));            // 下层落点平台
    b.push(B(-8, -4, 0, 11, -5, 5, 'wall'));          // 高塔（顶面 y=11）
    b.push(B(-10.2, -9.6, 0, 18, -3, 3, 'wall'));     // 弹射/登顶壁
    b.push(accent(-8.02, -7.92, 8.5, 10.5, -1.6, 1.6));
    b.push(lamp(-2.95, -0.05, 3.95, 4.03, -1.96, -1.84, true));  // 落点平台边缘
    b.push(lamp(-4.08, -3.96, 10.95, 11.04, -4.8, 4.8));         // 塔顶边缘
    b.push(lamp(7.02, 7.16, 0.015, 0.09, -3.8, 3.8));            // 出口平台边缘
    b.push(panelZ(6, -11.5, -8.5, 0.1, 2.6, -1));     // 低处南墙（登顶入口）
    b.push(panelX(-9.6, -1.5, 1.5, 12.1, 15.0, +1));  // 高处东向壁（登顶出口 + 弹射出口）
    b.push(panelY(4, -2.7, -0.3, -1.7, 1.7, +1));     // 下层平台地面裂隙
    LEVELS.push({
      name: '动量之跃', sub: 'MOMENTUM LEAP',
      hint: '先连通低墙与高处东向壁登上高塔；再把低处的一端移到塔东下层平台，从塔顶坠入地面裂隙，水平弹射至对岸。',
      spawn: [-9, 0, 4], yaw: Math.PI, killY: -4.6,
      blocks: b, cubes: [], buttons: [], doors: [],
      exit: exitGate([12, 1.2, 0], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 05 双钥：双配重协同 ---------- */
  (function () {
    var b = shell(-8, 8, 0, 7, -8, 8);
    b.push(B(2, 7, 0, 1.9, 1, 6, 'wall'));            // 东侧低台（仍高于跳跃）
    b.push(B(2, 7, 1.75, 1.9, 1, 1.25, 'accent', { emissive: [0.28, 0.16, 0.04] }));
    b.push(lamp(2.05, 6.95, 1.92, 2.00, 1.05, 1.18, true));
    b.push(lamp(-1.9, 1.9, 0.015, 0.08, -5.22, -5.10));
    b.push(B(-8, -2, 0, 7, -5.8, -5.2, 'wall'));
    b.push(B(2, 8, 0, 7, -5.8, -5.2, 'wall'));
    b.push(panelZ(8, -2, 2, 0.2, 3.2, -1));           // 低处南墙
    b.push(panelX(8, 2, 5, 2.6, 5.3, -1));            // 东墙高处（朝向低台）
    var b1 = pad(-5, -2, 1.8); b1.id = 'b1';
    var b2 = pad(5, -2, 1.8); b2.id = 'b2';
    LEVELS.push({
      name: '双钥', sub: 'TWIN WEIGHTS',
      hint: '两枚压力板必须同时受压。先用裂隙登上东侧低台取出第二块配重，再分别安放。',
      spawn: [0, 0, 6], yaw: 0, killY: -4,
      blocks: b,
      cubes: [[-4, 0.34, 3], [4.5, 2.24, 3.5]],
      buttons: [b1, b2],
      doors: [{ id: 'd1', p: [0, 2.1, -5.5], s: [4, 4.2, 0.6], requires: ['b1', 'b2'], openOffset: [0, 4.6, 0] }],
      exit: exitGate([0, 1.2, -7.1], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 06 折射回廊：隔窗布门与方块传送 ---------- */
  (function () {
    var b = shell(-8, 8, 0, 7, -9, 8);
    // 中央隔墙，仅留高窗 x[-2,2] y[2.6,5.6]
    b.push(B(-8, -2, 0, 7, -0.4, 0.4, 'wall'));
    b.push(B(2, 8, 0, 7, -0.4, 0.4, 'wall'));
    b.push(B(-2, 2, 0, 2.6, -0.4, 0.4, 'wall'));
    b.push(B(-2, 2, 5.6, 7, -0.4, 0.4, 'wall'));
    b.push(accent(-2, 2, 2.5, 2.65, -0.45, 0.45));
    b.push(lamp(-1.9, 1.9, 0.015, 0.08, 0.45, 0.56));
    b.push(lamp(-5.9, -2.1, 4.22, 4.35, -7.22, -7.10));
    b.push(B(-8, -6, 0, 7, -7.8, -7.2, 'wall'));
    b.push(B(-2, 8, 0, 7, -7.8, -7.2, 'wall'));      // 出口门上方留空，可越门瞄准
    b.push(panelZ(8, -2, 2, 0.2, 3.2, -1));          // 起始室南墙
    b.push(panelZ(-9, -5.5, -2.5, 3.6, 6.2, +1));    // 对室北墙，需透过高窗与门洞上方瞄准
    b.push(panelZ(-0.4, -5.5, -2.5, 0.2, 3.2, -1));  // 对室地面可达的低面板（用于往返）
    var b1 = pad(-5, 4, 1.8); b1.id = 'b1';
    LEVELS.push({
      name: '折射回廊', sub: 'REFRACTION HALL',
      hint: '先透过高窗与门洞上方把一端裂隙送到对岸高处；过去后把该端改放到对岸低处面板，即可带着配重方块往返并压下压力板。',
      spawn: [0, 0, 6], yaw: 0, killY: -4,
      blocks: b,
      cubes: [[-4, 0.34, -3.5]],
      buttons: [b1],
      doors: [{ id: 'd1', p: [-4, 2.1, -7.5], s: [4, 4.2, 0.6], requires: ['b1'], openOffset: [0, 4.6, 0] }],
      exit: exitGate([-4, 1.2, -8.6], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 07 终局裂隙：全机制综合 ---------- */
  (function () {
    var b = shell(-16, 16, -5, 18, -6, 6, { floor: false });
    b.push(B(-16, 4, -0.5, 0, -6, 6, 'floor'));       // 起始地面
    b.push(B(-16, 16, -5.5, -5, -6, 6, 'hazard'));
    b.push(B(7, 16, -5, 0, -4, 4, 'wall'));           // 出口平台
    b.push(B(11.7, 12.3, 0, 6, -4, -1.5, 'wall'));    // 出口门旁墙
    b.push(B(11.7, 12.3, 0, 6, 1.5, 4, 'wall'));
    b.push(B(-3, 0, 0, 4, -2, 2, 'wall'));            // 下层落点平台
    b.push(B(-8, -4, 0, 11, -5, 5, 'wall'));          // 高塔
    b.push(B(-10.2, -9.6, 0, 18, -3, 3, 'wall'));     // 弹射/登顶壁
    b.push(B(1, 5, 0, 2.0, -5, -2, 'wall'));          // 配重架
    b.push(B(1, 5, 1.85, 2.0, -2, -1.75, 'accent', { emissive: [0.28, 0.16, 0.04] }));
    b.push(lamp(-2.95, -0.05, 3.95, 4.03, -1.96, -1.84, true));
    b.push(lamp(-4.08, -3.96, 10.95, 11.04, -4.8, 4.8));
    b.push(lamp(7.02, 7.16, 0.015, 0.09, -3.8, 3.8));
    b.push(lamp(11.62, 11.74, 4.06, 4.20, -1.45, 1.45));
    b.push(panelZ(6, -11.5, -8.5, 0.1, 2.6, -1));     // 低处
    b.push(panelX(-9.6, -1.5, 1.5, 12.1, 15.0, +1));  // 高处东向壁
    b.push(panelY(4, -2.7, -0.3, -1.7, 1.7, +1));     // 下层地面
    b.push(panelZ(-6, 1.5, 4.5, 2.2, 4.9, +1));       // 配重架后墙
    var b1 = pad(2, 4, 1.8); b1.id = 'b1';
    var b2 = pad(-12, 4, 1.8); b2.id = 'b2';
    LEVELS.push({
      name: '终局裂隙', sub: 'FINAL CONVERGENCE',
      hint: '先收集两块配重压住压力板，再沿环廊完成登塔与动量弹射；出口门位于弹射落点前方。',
      spawn: [-9, 0, 4], yaw: Math.PI, killY: -4.6,
      blocks: b,
      cubes: [[2, 0.34, 1], [3, 2.34, -3.5]],
      buttons: [b1, b2],
      doors: [{ id: 'd1', p: [12, 2, 0], s: [0.6, 4, 3], requires: ['b1', 'b2'], openOffset: [0, 4.4, 0] }],
      exit: exitGate([14.5, 1.2, 0], [0.35, 2.4, 2.4])
    });
  })();

  /* ---------- 08 双窗回廊：双侧高窗与双配重协同 ---------- */
  (function () {
    var b = shell(-8, 8, 0, 7, -9, 8);
    // 中央隔墙，左右各开一扇高窗 x[-6,-2] / x[2,6]，y[2.6,5.6]
    b.push(B(-8, -6, 0, 7, -0.4, 0.4, 'wall'));
    b.push(B(-6, -2, 0, 2.6, -0.4, 0.4, 'wall'));
    b.push(B(-6, -2, 5.6, 7, -0.4, 0.4, 'wall'));
    b.push(B(-2, 2, 0, 7, -0.4, 0.4, 'wall'));
    b.push(B(2, 6, 0, 2.6, -0.4, 0.4, 'wall'));
    b.push(B(2, 6, 5.6, 7, -0.4, 0.4, 'wall'));
    b.push(B(6, 8, 0, 7, -0.4, 0.4, 'wall'));
    b.push(accent(-6, -2, 2.5, 2.65, -0.45, 0.45));
    b.push(accent(2, 6, 2.5, 2.65, -0.45, 0.45));
    b.push(B(-8, -6, 0, 7, -7.8, -7.2, 'wall'));
    b.push(B(-2, 8, 0, 7, -7.8, -7.2, 'wall'));   // 出口门上方留空
    b.push(lamp(-5.9, -2.1, 0.015, 0.08, 0.45, 0.56));
    b.push(lamp(-5.9, -2.1, 4.22, 4.35, -7.22, -7.10));
    b.push(panelZ(8, -2, 2, 0.2, 3.2, -1));          // 起始室南墙
    b.push(panelZ(-9, -5.5, -2.5, 3.6, 6.2, +1));    // 对室北墙高处（左窗瞄准）
    b.push(panelZ(-0.4, 2.5, 5.5, 0.2, 3.2, -1));    // 对室低处（往返，不挡左窗视线）
    var b1 = pad(-5, 4, 1.8); b1.id = 'b1';
    var b2 = pad(-5, -4, 1.8); b2.id = 'b2';
    LEVELS.push({
      name: '双窗回廊', sub: 'TWIN APERTURES',
      hint: '从左窗与门洞上方把一端送到对岸高处；先安放对岸配重，再把该端改放到对岸低处面板，回去取另一块配重。',
      spawn: [-3, 0, 6], yaw: 0, killY: -4,
      blocks: b, cubes: [[-4, 0.34, 2], [-3, 0.34, -3]],
      buttons: [b1, b2],
      doors: [{ id: 'd1', p: [-4, 2.1, -7.5], s: [4, 4.2, 0.6], requires: ['b1', 'b2'], openOffset: [0, 4.6, 0] }],
      exit: exitGate([-4, 1.2, -8.6], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 09 阶跃回廊：三层垂直攀升与配重随行 ---------- */
  (function () {
    var b = shell(-7, 7, 0, 14, -10, 8);
    b.push(B(-7, 7, 0, 2.6, -3, 1, 'wall'));          // 第一层台阶
    b.push(B(-7, 7, 0, 5.2, -6, -3, 'wall'));         // 第二层台阶
    b.push(B(-7, 7, 0, 7.8, -10, -6, 'wall'));        // 第三层台阶
    b.push(accent(-7, 7, 2.45, 2.6, -3, -2.85, { emissive: [0.06, 0.30, 0.29] }));
    b.push(lamp(-6.8, 6.8, 0.015, 0.08, 0.95, 1.08));
    b.push(lamp(-6.8, 6.8, 5.05, 5.18, -3.08, -2.95));
    b.push(lamp(-2.4, 2.4, 7.65, 7.78, -6.08, -5.95, true));
    b.push(panelZ(8, -2, 2, 0.2, 3.2, -1));           // 起始南墙
    b.push(panelZ(-3, -5.5, -2.5, 3.0, 5.7, +1));     // 二层前壁（落至一层）
    b.push(panelZ(-6, 4, 6.5, 5.6, 8.3, +1));         // 三层前壁（落至二层）
    b.push(panelZ(-10, -5.5, -2.5, 8.3, 11.0, +1));   // 后墙高处（避开出口门视线）
    var b1 = pad(-4, -9, 1.8); b1.id = 'b1'; b1.p[1] = 7.88;
    LEVELS.push({
      name: '阶跃回廊', sub: 'STEP LADDER',
      hint: '逐层重新布门：把入口放在当前层前方的面板、出口放在更高处墙面，逐层攀升；带上第二层的配重登上顶层。',
      spawn: [0, 0, 5], yaw: 0, killY: -4,
      blocks: b, cubes: [[4, 5.54, -4]],
      buttons: [b1],
      doors: [{ id: 'd1', p: [0, 9.8, -8.2], s: [4, 4, 0.5], requires: ['b1'], openOffset: [0, 4.4, 0] }],
      exit: exitGate([0, 9.0, -9.4], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 10 动量中继：携带配重完成弹射 ---------- */
  (function () {
    var b = shell(-16, 16, -5, 18, -6, 6, { floor: false });
    b.push(B(-16, 4, -0.5, 0, -6, 6, 'floor'));
    b.push(B(-16, 16, -5.5, -5, -6, 6, 'hazard'));
    b.push(B(7, 16, -5, 0, -4, 4, 'wall'));           // 中间平台
    b.push(B(11.7, 12.3, 0, 6, -4, -1.5, 'wall'));
    b.push(B(11.7, 12.3, 0, 6, 1.5, 4, 'wall'));
    b.push(B(-3, 0, 0, 4, -2, 2, 'wall'));            // 下层落点平台
    b.push(B(-8, -4, 0, 11, -5, 5, 'wall'));          // 高塔
    b.push(B(-10.2, -9.6, 0, 18, -3, 3, 'wall'));     // 弹射/登顶壁
    b.push(lamp(-2.95, -0.05, 3.95, 4.03, -1.96, -1.84, true));
    b.push(lamp(-4.08, -3.96, 10.95, 11.04, -4.8, 4.8));
    b.push(lamp(7.02, 7.16, 0.015, 0.09, -3.8, 3.8));
    b.push(panelZ(6, -11.5, -8.5, 0.1, 2.6, -1));
    b.push(panelX(-9.6, -1.5, 1.5, 12.1, 15.0, +1));
    b.push(panelY(4, -2.7, -0.3, -1.7, 1.7, +1));
    var b1 = pad(8.5, 3, 1.8); b1.id = 'b1';
    LEVELS.push({
      name: '动量中继', sub: 'MOMENTUM RELAY',
      hint: '先登上高塔取走配重，再把它带进下层地面裂隙——带着动量与配重一同飞越深渊，压住对岸压力板。',
      spawn: [-9, 0, 4], yaw: Math.PI, killY: -4.6,
      blocks: b, cubes: [[-6, 11.34, 0]],
      buttons: [b1],
      doors: [{ id: 'd1', p: [12, 2, 0], s: [0.6, 4, 3], requires: ['b1'], openOffset: [0, 4.4, 0] }],
      exit: exitGate([14.5, 1.2, 0], [0.35, 2.4, 2.4])
    });
  })();

  /* ---------- 11 悬空配重：高台按钮与双配重调度 ---------- */
  (function () {
    var b = shell(-8, 8, 0, 8, -9, 8);
    b.push(B(2, 7, 0, 3.0, -8, -2, 'wall'));          // 高台
    b.push(B(2, 7, 2.85, 3.0, -2, -1.75, 'accent', { emissive: [0.28, 0.16, 0.04] }));
    b.push(B(-8, -2, 0, 8, -7.8, -7.2, 'wall'));
    b.push(B(2, 8, 0, 3.0, -7.8, -7.2, 'wall'));      // 右侧矮墙：地面不可翻越，高台可通行
    b.push(lamp(2.05, 6.95, 3.02, 3.10, -7.95, -7.82, true));
    b.push(panelZ(8, -2, 2, 0.2, 3.2, -1));           // 起始南墙
    b.push(panelZ(-9, 2.5, 6.5, 3.4, 6.0, +1));       // 北墙东段（落至高台，亦可返回）
    var b1 = pad(-5, -2, 1.8); b1.id = 'b1';
    var b2 = pad(6, -5, 1.8); b2.id = 'b2'; b2.p[1] = 3.08;
    LEVELS.push({
      name: '悬空配重', sub: 'ELEVATED LOAD',
      hint: '把一块配重带上高台压住高处压力板，另一块压住地面压力板；携带配重穿过裂隙即可带回。',
      spawn: [0, 0, 6], yaw: 0, killY: -4,
      blocks: b, cubes: [[-4, 0.34, 4], [0, 0.34, 2]],
      buttons: [b1, b2],
      doors: [{ id: 'd1', p: [0, 2.1, -7.5], s: [4, 4.2, 0.6], requires: ['b1', 'b2'], openOffset: [0, 4.6, 0] }],
      exit: exitGate([0, 1.2, -8.6], [2.4, 2.4, 0.35])
    });
  })();

  /* ---------- 12 终局回廊：密室、双配重与动量弹射全综合 ---------- */
  (function () {
    var b = shell(-16, 16, -5, 18, -6, 6, { floor: false });
    b.push(B(-16, 4, -0.5, 0, -6, 6, 'floor'));
    b.push(B(-16, 16, -5.5, -5, -6, 6, 'hazard'));
    b.push(B(7, 16, -5, 0, -4, 4, 'wall'));           // 出口平台
    b.push(B(11.7, 12.3, 0, 6, -4, -1.5, 'wall'));
    b.push(B(11.7, 12.3, 0, 6, 1.5, 4, 'wall'));
    b.push(B(-3, 0, 0, 4, -2, 2, 'wall'));            // 下层落点平台
    b.push(B(-8, -4, 0, 11, -5, 5, 'wall'));          // 高塔
    b.push(B(-10.2, -9.6, 0, 18, -3, 3, 'wall'));     // 弹射/登顶壁
    b.push(B(1, 5, 0, 2.0, -5, -2, 'wall'));          // 配重架
    // 西侧密室 x[-15,-11], z[2,6]，北墙留高窗 y[1.2,4.6]
    b.push(B(-15.2, -15, 0, 5, 2, 6, 'wall'));
    b.push(B(-11, -10.6, 0, 5, 2, 6, 'wall'));
    b.push(B(-15, -11, 5, 5.6, 2, 6, 'ceiling'));
    b.push(B(-15, -11, 0, 1.2, 1.5, 2, 'wall'));
    b.push(B(-15, -11, 4.6, 5, 1.5, 2, 'wall'));
    b.push(accent(-14.6, -11.4, 1.1, 1.25, 1.45, 1.55));
    b.push(lamp(-2.95, -0.05, 3.95, 4.03, -1.96, -1.84, true));
    b.push(lamp(-4.08, -3.96, 10.95, 11.04, -4.8, 4.8));
    b.push(lamp(7.02, 7.16, 0.015, 0.09, -3.8, 3.8));
    b.push(panelZ(6, -10.5, -8.2, 0.1, 2.6, -1));     // 起始低处（密室与高塔之间）
    b.push(panelX(-9.6, -1.5, 1.5, 12.1, 15.0, +1));  // 高处东向壁
    b.push(panelY(4, -2.7, -0.3, -1.7, 1.7, +1));     // 下层地面
    b.push(panelZ(-6, 1.5, 4.5, 2.2, 4.9, +1));       // 配重架后墙
    b.push(panelZ(6, -14.5, -11.5, 0.2, 3.0, -1));    // 密室内南墙（透过北窗可见）
    var b1 = pad(2, 4, 1.8); b1.id = 'b1';
    var b2 = pad(-12, 4, 1.8); b2.id = 'b2';
    var b3 = pad(-2, 4, 1.8); b3.id = 'b3';
    LEVELS.push({
      name: '终局回廊', sub: 'GRAND CONVERGENCE',
      hint: '先透过西侧密室高窗取出第三块配重；再集齐三块配重压下全部压力板，最后完成登塔与动量弹射。',
      spawn: [-9, 0, 4], yaw: Math.PI, killY: -4.6,
      blocks: b, cubes: [[2, 0.34, 1], [3, 2.34, -3.5], [-13, 0.34, 4]],
      buttons: [b1, b2, b3],
      doors: [{ id: 'd1', p: [12, 2, 0], s: [0.6, 4, 3], requires: ['b1', 'b2', 'b3'], openOffset: [0, 4.4, 0] }],
      exit: exitGate([14.5, 1.2, 0], [0.35, 2.4, 2.4])
    });
  })();

  R.LEVELS = LEVELS;
})(window);

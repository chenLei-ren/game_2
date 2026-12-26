/* RIFTWORKS - 轻量数学库（列主序 mat4，右手坐标系，Y 轴向上） */
(function (root) {
  'use strict';
  var R = (root.RIFT = root.RIFT || {});

  function v3(x, y, z) { return [x || 0, y || 0, z || 0]; }
  function vCopy(a) { return [a[0], a[1], a[2]]; }
  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vNeg(a) { return [-a[0], -a[1], -a[2]]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0]];
  }
  function vLen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function vDist(a, b) { return vLen(vSub(a, b)); }
  function vNorm(a) {
    var l = vLen(a);
    return l > 1e-8 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
  }
  function vLerp(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            a[2] + (b[2] - a[2]) * t];
  }
  function vClamp(a, lo, hi) {
    return [Math.max(lo[0], Math.min(hi[0], a[0])),
            Math.max(lo[1], Math.min(hi[1], a[1])),
            Math.max(lo[2], Math.min(hi[2], a[2]))];
  }

  function m4Identity() {
    var m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  }
  function m4Mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
                       a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }
  function m4FromBasis(right, up, back, pos) {
    var m = new Float32Array(16);
    m[0] = right[0]; m[1] = right[1]; m[2] = right[2]; m[3] = 0;
    m[4] = up[0];    m[5] = up[1];    m[6] = up[2];    m[7] = 0;
    m[8] = back[0];  m[9] = back[1];  m[10] = back[2]; m[11] = 0;
    m[12] = pos[0];  m[13] = pos[1];  m[14] = pos[2];  m[15] = 1;
    return m;
  }
  function m4Translate(p) { return m4FromBasis([1, 0, 0], [0, 1, 0], [0, 0, 1], p); }
  function m4Scale(s) {
    var m = m4Identity();
    m[0] = s[0]; m[5] = s[1]; m[10] = s[2];
    return m;
  }
  function m4Perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy * 0.5);
    var m = new Float32Array(16);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) / (near - far);
    m[11] = -1;
    m[14] = (2 * far * near) / (near - far);
    return m;
  }
  /** 刚体矩阵求逆（旋转正交 + 平移） */
  function m4InvRigid(m) {
    var o = new Float32Array(16);
    o[0] = m[0]; o[1] = m[4]; o[2] = m[8];
    o[4] = m[1]; o[5] = m[5]; o[6] = m[9];
    o[8] = m[2]; o[9] = m[6]; o[10] = m[10];
    o[12] = -(m[0] * m[12] + m[1] * m[13] + m[2] * m[14]);
    o[13] = -(m[4] * m[12] + m[5] * m[13] + m[6] * m[14]);
    o[14] = -(m[8] * m[12] + m[9] * m[13] + m[10] * m[14]);
    o[15] = 1;
    return o;
  }
  function m4TransformPoint(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
            m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
            m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  }
  function m4TransformDir(m, d) {
    return [m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
            m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
            m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
  }
  /** 从列向量构造旋转矩阵对应的四元数 [x,y,z,w] */
  function qFromMat3(right, up, back) {
    var m00 = right[0], m01 = up[0], m02 = back[0];
    var m10 = right[1], m11 = up[1], m12 = back[1];
    var m20 = right[2], m21 = up[2], m22 = back[2];
    var tr = m00 + m11 + m22, s, q;
    if (tr > 0) {
      s = Math.sqrt(tr + 1) * 2;
      q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
    } else if (m00 > m11 && m00 > m22) {
      s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    } else if (m11 > m22) {
      s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
    } else {
      s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
    }
    return qNorm(q);
  }
  function qNorm(q) {
    var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    return l > 1e-8 ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [0, 0, 0, 1];
  }
  function qMul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }
  function qAxisAngle(axis, ang) {
    var a = vNorm(axis), h = ang * 0.5, s = Math.sin(h);
    return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)];
  }
  function qRotateVec(q, v) {
    var qv = [q[0], q[1], q[2]];
    var t = vScale(vCross(qv, v), 2);
    return vAdd(vAdd(v, vScale(t, q[3])), vCross(qv, t));
  }
  function qBasis(q) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var xx = x * x, yy = y * y, zz = z * z;
    var xy = x * y, xz = x * z, yz = y * z;
    var wx = w * x, wy = w * y, wz = w * z;
    return {
      right: [1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy)],
      up: [2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx)],
      back: [2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy)]
    };
  }
  function qSlerp(a, b, t) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
    if (d > 0.9995) {
      return qNorm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
                    a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]);
    }
    var th = Math.acos(Math.min(1, d)), s = Math.sin(th);
    var s0 = Math.sin((1 - t) * th) / s, s1 = Math.sin(t * th) / s;
    return [a[0] * s0 + b[0] * s1, a[1] * s0 + b[1] * s1,
            a[2] * s0 + b[2] * s1, a[3] * s0 + b[3] * s1];
  }
  function qLook(forward, upHint) {
    var f = vNorm(forward);
    var r = vCross(f, upHint || [0, 1, 0]);
    if (vLen(r) < 1e-6) r = vCross(f, [0, 0, 1]);
    r = vNorm(r);
    var u = vNorm(vCross(r, f));
    return qFromMat3(r, u, vNeg(f));
  }
  /** 绕 Y 轴偏航 + 俯仰的四元数（用于出生朝向） */
  function qYawPitch(yaw, pitch) {
    return qNorm(qMul(qAxisAngle([0, 1, 0], yaw), qAxisAngle([1, 0, 0], pitch)));
  }

  R.M = {
    v3: v3, vCopy: vCopy, vAdd: vAdd, vSub: vSub, vScale: vScale, vNeg: vNeg,
    vDot: vDot, vCross: vCross, vLen: vLen, vDist: vDist, vNorm: vNorm,
    vLerp: vLerp, vClamp: vClamp,
    m4Identity: m4Identity, m4Mul: m4Mul, m4FromBasis: m4FromBasis,
    m4Translate: m4Translate, m4Scale: m4Scale, m4Perspective: m4Perspective,
    m4InvRigid: m4InvRigid, m4TransformPoint: m4TransformPoint,
    m4TransformDir: m4TransformDir,
    qFromMat3: qFromMat3, qNorm: qNorm, qMul: qMul, qAxisAngle: qAxisAngle,
    qRotateVec: qRotateVec, qBasis: qBasis, qSlerp: qSlerp, qLook: qLook,
    qYawPitch: qYawPitch
  };
})(window);

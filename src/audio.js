/* RIFTWORKS - WebAudio 程序化音效（无外部音频素材） */
(function (root) {
  'use strict';
  var R = (root.RIFT = root.RIFT || {});
  var ctx = null, enabled = true;

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, endFreq, dur, type, vol, delay) {
    var c = ensure();
    if (!c) return;
    var t = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (endFreq && endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.08, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function play(name) {
    if (!enabled) return;
    switch (name) {
      case 'portal':
        tone(260, 880, 0.22, 'triangle', 0.09);
        tone(520, 1320, 0.28, 'sine', 0.05, 0.04);
        break;
      case 'invalid':
        tone(160, 110, 0.12, 'square', 0.045);
        break;
      case 'teleport':
        tone(420, 120, 0.24, 'sine', 0.10);
        tone(180, 640, 0.20, 'triangle', 0.06, 0.02);
        break;
      case 'pickup':
        tone(330, 520, 0.09, 'triangle', 0.06);
        break;
      case 'drop':
        tone(300, 170, 0.10, 'triangle', 0.05);
        break;
      case 'jump':
        tone(140, 220, 0.08, 'sine', 0.035);
        break;
      case 'button_on':
        tone(440, 660, 0.14, 'sine', 0.09);
        tone(660, 880, 0.18, 'sine', 0.06, 0.09);
        break;
      case 'button_off':
        tone(380, 240, 0.14, 'sine', 0.06);
        break;
      case 'death':
        tone(240, 60, 0.55, 'sawtooth', 0.09);
        tone(120, 45, 0.6, 'triangle', 0.07, 0.05);
        break;
      case 'win':
        [392, 523, 659, 784].forEach(function (f, i) {
          tone(f, f * 1.01, 0.30, 'triangle', 0.08, i * 0.10);
        });
        break;
      case 'clear':
        tone(330, 660, 0.18, 'sine', 0.06);
        break;
    }
  }

  R.Audio = {
    play: play,
    setEnabled: function (v) { enabled = !!v; if (enabled) ensure(); },
    isEnabled: function () { return enabled; }
  };
})(window);

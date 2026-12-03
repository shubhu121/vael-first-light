import { SPECIES } from '../game/species.js';
import { wrapDeg } from '../core/math.js';

const PX = 4; // compass pixels per degree
const HALF = 230; // half the compass width
const PROGRESS_C = 2 * Math.PI * 18;

/** DOM heads-up display, codex, pause menu and title/ending screens. */
export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $('hud'),
    tape: $('compass-tape'),
    marks: $('compass-marks'),
    pips: $('pips'),
    objective: $('objective'),
    motes: $('motes-count'),
    tod: $('tod-label'),
    dial: $('tod-dial').firstElementChild,
    reticle: $('reticle'),
    progress: $('reticle-progress'),
    target: $('target'),
    targetName: $('target-name'),
    targetHint: $('target-hint'),
    hint: $('hint'),
    disc: $('discovery'),
    discThumb: $('disc-thumb'),
    discName: $('disc-name'),
    discLatin: $('disc-latin'),
    discText: $('disc-text'),
    diag: $('diag'),
    codex: $('codex'),
    grid: $('codex-grid'),
    pause: $('pause'),
    title: $('title'),
    kicker: $('title-kicker'),
    sub: $('title-sub'),
    begin: $('begin'),
    keep: $('btn-keep'),
    endStats: $('end-stats'),
    fade: $('fade')
  };

  const cache = new Map();
  const setText = (node, text) => {
    if (cache.get(node) !== text) {
      cache.set(node, text);
      node.textContent = text;
    }
  };

  // Compass tape: ticks every 15 degrees, labels every 45.
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  for (let d = -360; d <= 720; d += 15) {
    const tick = document.createElement('i');
    tick.className = 'tick' + (d % 45 === 0 ? ' major' : '');
    tick.style.left = d * PX + 'px';
    el.tape.appendChild(tick);
    if (d % 45 === 0) {
      const lab = document.createElement('span');
      lab.className = 'dir' + (d % 90 === 0 ? ' card' : '');
      lab.textContent = names[(((d % 360) + 360) % 360) / 45];
      lab.style.left = d * PX + 'px';
      el.tape.appendChild(lab);
    }
  }
  const pool = [];
  for (let i = 0; i < 14; i++) {
    const m = document.createElement('i');
    m.className = 'cmark';
    m.style.display = 'none';
    el.marks.appendChild(m);
    pool.push(m);
  }
  const pips = SPECIES.map(() => {
    const p = document.createElement('i');
    p.className = 'pip';
    el.pips.appendChild(p);
    return p;
  });

  let hintTimer = 0;
  let discTimer = 0;
  let lastProgress = -1;

  return {
    el,
    /** Per-frame HUD refresh. */
    update(s) {
      el.tape.style.transform = 'translateX(' + (-s.heading * PX).toFixed(1) + 'px)';
      let i = 0;
      for (const m of s.marks) {
        if (i >= pool.length) break;
        const rel = wrapDeg(m.bearing - s.heading);
        const cl = Math.max(-52, Math.min(52, rel));
        const node = pool[i++];
        node.style.display = '';
        node.style.left = (HALF + cl * PX).toFixed(1) + 'px';
        node.className = 'cmark' + (m.home ? ' home' : '') + (Math.abs(rel) > 52 ? ' edge' : '');
      }
      for (; i < pool.length; i++) pool[i].style.display = 'none';
      setText(el.motes, s.motes + ' / ' + s.moteTotal);
      setText(el.tod, s.todLabel);
      el.dial.style.transform = 'translateY(' + (-Math.max(-6, Math.min(16, s.sunEl)) * 0.8).toFixed(1) + 'px)';
      setText(el.objective, s.objective);
      if (s.progress !== lastProgress) {
        lastProgress = s.progress;
        el.progress.style.strokeDashoffset = (PROGRESS_C * (1 - s.progress)).toFixed(1);
      }
    },
    setTarget(name, hint, lock) {
      if (name) {
        setText(el.targetName, name);
        setText(el.targetHint, hint);
        el.target.classList.add('on');
      } else {
        el.target.classList.remove('on');
      }
      el.reticle.classList.toggle('lock', !!lock);
    },
    setFound(found) {
      SPECIES.forEach((sp, i) => pips[i].classList.toggle('on', found.has(sp.id)));
    },
    showHint(text, seconds = 6) {
      el.hint.textContent = text;
      el.hint.classList.add('on');
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => el.hint.classList.remove('on'), seconds * 1000);
    },
    fillDiscovery(sp, thumb) {
      el.discThumb.style.backgroundImage = 'url(' + thumb + ')';
      setText(el.discName, sp.name);
      setText(el.discLatin, sp.latin);
      setText(el.discText, sp.text);
    },
    setDiscoveryVisible(on) {
      el.disc.classList.toggle('on', on);
    },
    showDiscovery(sp, thumb) {
      this.fillDiscovery(sp, thumb);
      this.setDiscoveryVisible(true);
      clearTimeout(discTimer);
      discTimer = setTimeout(() => this.setDiscoveryVisible(false), 10000);
    },
    hideDiscovery() {
      el.disc.classList.remove('on');
    },
    renderCodex(found, thumbs) {
      el.grid.textContent = '';
      for (const sp of SPECIES) {
        const ok = found.has(sp.id);
        const d = document.createElement('div');
        d.className = 'entry' + (ok ? '' : ' locked');
        const thumb = document.createElement('div');
        thumb.className = 'thumb';
        if (ok) thumb.style.backgroundImage = 'url(' + thumbs[sp.id] + ')';
        else thumb.textContent = '?';
        const h = document.createElement('h3');
        h.textContent = ok ? sp.name : 'Uncatalogued';
        const lat = document.createElement('div');
        lat.className = 'latin';
        lat.textContent = ok ? sp.latin : 'Habitat';
        const p = document.createElement('p');
        p.textContent = ok ? sp.text : sp.hint;
        d.append(thumb, h, lat, p);
        el.grid.appendChild(d);
      }
    },
    setHudVisible(v) {
      el.hud.classList.toggle('off', !v);
    },
    setDiag(text) {
      el.diag.textContent = text;
    },
    toggleDiag() {
      el.diag.classList.toggle('hidden');
      return !el.diag.classList.contains('hidden');
    },
    showPause(v) {
      el.pause.classList.toggle('hidden', !v);
    },
    showCodex(v) {
      el.codex.classList.toggle('hidden', !v);
    },
    titleReady() {
      el.begin.disabled = false;
      el.begin.textContent = 'Begin survey';
      el.title.classList.add('loaded');
    },
    titleError(message) {
      el.begin.textContent = message;
    },
    hideTitle() {
      el.title.classList.add('off');
    },
    showEnding(stats) {
      el.title.classList.add('ending');
      setText(el.kicker, 'Survey complete');
      setText(el.sub, 'First Light');
      el.endStats.textContent = '';
      for (const [label, value] of stats) {
        const d = document.createElement('div');
        d.textContent = label;
        const b = document.createElement('b');
        b.textContent = value;
        d.appendChild(b);
        el.endStats.appendChild(d);
      }
      el.endStats.classList.remove('hidden');
      el.begin.textContent = 'New survey';
      el.keep.classList.remove('hidden');
      el.title.classList.remove('off');
    },
    fade(on) {
      el.fade.classList.toggle('on', on);
    },
    bindSettings(s, onChange, handlers) {
      const sens = $('opt-sens');
      const fov = $('opt-fov');
      const vol = $('opt-vol');
      const q = $('opt-quality');
      sens.value = s.sens;
      fov.value = s.fov;
      vol.value = s.vol;
      q.value = s.quality;
      const outs = () => {
        $('out-sens').textContent = Number(sens.value).toFixed(2);
        $('out-fov').textContent = fov.value;
        $('out-vol').textContent = Math.round(vol.value * 100);
      };
      outs();
      sens.addEventListener('input', () => {
        s.sens = Number(sens.value);
        outs();
        onChange('sens', s.sens);
      });
      fov.addEventListener('input', () => {
        s.fov = Number(fov.value);
        outs();
        onChange('fov', s.fov);
      });
      vol.addEventListener('input', () => {
        s.vol = Number(vol.value);
        outs();
        onChange('vol', s.vol);
      });
      q.addEventListener('change', () => {
        s.quality = q.value;
        onChange('quality', s.quality);
      });
      $('btn-resume').addEventListener('click', handlers.resume);
      $('btn-restart').addEventListener('click', handlers.restart);
    }
  };
}

import { TRACKS, ROMAN, ALBUM_END, fmtTime, trackAt } from '../data/tracks.js';
import { ABOUT } from '../data/content.js';
import { PRESETS, COMPASS, SCORE_PALETTE } from '../data/moods.js';
import { LANDMARKS } from '../world/terrain.js';
import { CHANNELS } from '../audio/mix.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, f) => a + (b - a) * f;

const LIGHTS_KEY = 'endless-tide-lights-v1';
export function loadLights() {
  try {
    return JSON.parse(localStorage.getItem(LIGHTS_KEY) || '[]') || [];
  } catch {
    return [];
  }
}
function saveLights(l) {
  try {
    localStorage.setItem(LIGHTS_KEY, JSON.stringify(l));
  } catch {
    /* storage unavailable */
  }
}

export function createUI(h) {
  // h: handlers { onSeek, onToggle, onPanel(name|null), onCompass(weights), getTime, getScore, setScore,
  //               currentMood, onRelease(text), onAgain, onSound, getMix, onMix, onMixHeard, onMixReset, onFull, onToggleMode, onTravel }
  const mat = $('#mat');
  const voidEl = $('#void');
  const coverText = $('#cover-text');
  const titlecard = $('#titlecard');
  const whisper = $('#whisper');
  const hint = $('#hint');
  const promptEl = $('#interact-prompt');
  const modeBtn = $('#btn-mode');
  const hud = $('#hud');
  const panel = $('#panel');
  const body = $('.panel-body', panel);
  const end = $('#end');
  const toastEl = $('#toast');
  const ytWrap = $('#yt-wrap');

  // ---------------- cover
  function setCover(visible, open) {
    const W = innerWidth;
    const H = innerHeight;
    if (visible <= 0.001) {
      mat.style.opacity = voidEl.style.opacity = coverText.style.opacity = 0;
      return;
    }
    const S = Math.min(W, H) * (W < 720 ? 0.92 : 0.84);
    const card = { x: (W - S) / 2, y: (H - S) / 2, w: S, h: S };
    const win0 = { x: card.x + 0.095 * S, y: card.y + 0.148 * S, w: 0.8 * S, h: 0.51 * S };
    const e = ease(open);
    // scale the whole card so that its window ends up filling the screen
    const sx = W / win0.w;
    const sy = H / win0.h;
    const cardF = { x: -(win0.x - card.x) * sx, y: -(win0.y - card.y) * sy, w: card.w * sx, h: card.h * sy };
    const c = { x: lerp(card.x, cardF.x, e), y: lerp(card.y, cardF.y, e), w: lerp(card.w, cardF.w, e), h: lerp(card.h, cardF.h, e) };
    const w = { x: lerp(win0.x, 0, e), y: lerp(win0.y, 0, e), w: lerp(win0.w, W, e), h: lerp(win0.h, H, e) };
    const rect = (r) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z`;
    mat.style.clipPath = `path(evenodd, "${rect(c)} ${rect(w)}")`;
    voidEl.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z ${rect(c)}")`;
    mat.style.opacity = visible;
    voidEl.style.opacity = visible * (1 - e);
    coverText.style.opacity = visible * Math.max(0, 1 - e * 2.2);
    coverText.style.left = c.x + 'px';
    coverText.style.top = c.y + 'px';
    coverText.style.width = c.w + 'px';
    coverText.style.height = c.h + 'px';
    coverText.style.setProperty('--card', S + 'px');
  }

  // ---------------- title card, whisper, hint
  let titleN = 0;
  function setTitle(track) {
    const n = track ? track.n : 0;
    if (n === titleN) return;
    titleN = n;
    if (!track) {
      titlecard.classList.remove('on');
      return;
    }
    const fill = () => {
      if (titleN !== n) return;
      $('.tc-kanji', titlecard).textContent = track.kanji;
      $('.tc-num', titlecard).textContent = `${ROMAN[track.n - 1]} · ${track.season.toUpperCase()}`;
      $('.tc-romaji', titlecard).textContent = track.title === track.romaji || track.n === 8 ? track.title : `${track.romaji} — ${track.title}`;
      $('.tc-meaning', titlecard).textContent = track.n === 8 ? `${track.romaji} · ${track.meaning}` : track.meaning;
      $('.tc-line', titlecard).textContent = track.line;
      $('.tc-credit', titlecard).textContent = track.credit;
      titlecard.classList.add('on');
    };
    if (titlecard.classList.contains('on')) {
      titlecard.classList.remove('on');
      setTimeout(fill, 1500);
    } else fill();
  }

  let whisperText = null;
  function setWhisper(text) {
    if (text === whisperText) return;
    whisperText = text;
    if (!text) {
      whisper.classList.remove('on');
      return;
    }
    if (whisper.classList.contains('on')) {
      whisper.classList.remove('on');
      setTimeout(() => {
        if (whisperText === text) {
          whisper.textContent = text;
          whisper.classList.add('on');
        }
      }, 1200);
    } else {
      whisper.textContent = text;
      whisper.classList.add('on');
    }
  }

  let hintText = null;
  function setHint(text) {
    if (text === hintText) return;
    hintText = text;
    if (text) hint.textContent = text;
    hint.classList.toggle('on', !!text);
  }

  // ---------------- HUD & timeline
  const tl = $('#timeline');
  const segs = TRACKS.map((t) => {
    const s = document.createElement('div');
    s.className = 'seg';
    s.style.flex = String(t.duration);
    s.innerHTML = `<div class="seg-line"><div class="seg-fill"></div></div><div class="seg-label">${ROMAN[t.n - 1]} · ${esc(t.kanji)} <em style="font-family:var(--serif)">${esc(t.title)}</em></div>`;
    tl.appendChild(s);
    return { el: s, fill: $('.seg-fill', s), t };
  });
  // keep the last label inside the screen
  segs[segs.length - 1].el.querySelector('.seg-label').style.cssText += 'left:auto;right:0;';
  segs[segs.length - 2].el.querySelector('.seg-label').style.cssText += 'left:auto;right:0;';
  tl.addEventListener('click', (e) => {
    const seg = e.target.closest('.seg');
    if (!seg) return;
    const s = segs.find((x) => x.el === seg);
    const r = seg.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    h.onSeek(s.t.start + f * s.t.duration);
  });
  tl.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'ArrowRight') h.onSeek(h.getTime() + 10);
    if (e.key === 'ArrowLeft') h.onSeek(h.getTime() - 10);
  });

  tl.setAttribute('aria-valuemin', '0');
  tl.setAttribute('aria-valuemax', ALBUM_END);
  // A browser may suppress the next synthetic click after a two-finger
  // gesture. Allow a thumb to open Places or interact even while walking.
  for (const button of document.querySelectorAll('#bearing, #interact-prompt, #hud button')) {
    button.addEventListener('touchend', e => {
      if (!e.cancelable || !document.body.classList.contains('explore')) return;
      const t = e.changedTouches[0];
      if (!button.contains(document.elementFromPoint(t.clientX, t.clientY))) return;
      e.preventDefault();
      button.click();
    }, { passive: false });
  }

  const playBtn = $('#btn-play');
  playBtn.addEventListener('click', () => h.onToggle());
  modeBtn?.addEventListener('click', () => h.onToggleMode && h.onToggleMode());

  // ---------------- sound: a small mixing desk above its button
  const soundBtn = $('#btn-sound');
  const mixer = $('#mixer');
  function renderMixer() {
    const { mix, on, album, quiet } = h.getMix();
    mixer.innerHTML = `<header><h2>Sound</h2>
        <button class="switch" role="switch" aria-checked="${on}" aria-label="Harp and coast sounds"><i></i></button></header>
      ${CHANNELS.filter((c) => c.id !== 'album' || album).map((c) => `<label><span>${c.label}</span>
        <input type="range" min="0" max="100" step="1" value="${mix[c.id]}" data-mix="${c.id}" style="--v:${mix[c.id]}%" aria-label="${c.label} volume">
        <output>${mix[c.id]}</output></label>`).join('')}
      <footer><small>${album ? (quiet ? 'The coast is quiet under the album. Move Sea or Wind to hear it.' : '') : 'Wind and rain follow the weather.'}</small>
        <button class="reset">Reset</button></footer>`;
    mixer.classList.toggle('off', !on);
  }
  function showMixer(on) {
    if (on) renderMixer();
    mixer.hidden = !on;
    soundBtn.setAttribute('aria-expanded', String(on));
    document.body.classList.toggle('mixing', on);
  }
  soundBtn.addEventListener('click', () => showMixer(mixer.hidden));
  mixer.addEventListener('input', (e) => {
    const { mix: id } = e.target.dataset, value = Number(e.target.value);
    e.target.style.setProperty('--v', value + '%');
    e.target.nextElementSibling.textContent = value;
    h.onMix(id, value);
    const { on } = h.getMix();
    mixer.classList.toggle('off', !on);
    $('.switch', mixer).setAttribute('aria-checked', on);
  });
  mixer.addEventListener('change', (e) => h.onMixHeard(e.target.dataset.mix));
  // Give the keys back to the walker once a slider has been let go.
  mixer.addEventListener('pointerup', (e) => e.target.matches('input') && setTimeout(() => e.target.blur()));
  mixer.addEventListener('click', (e) => {
    const action = e.target.closest('button');
    if (!action) return;
    const name = action.className;
    name === 'reset' ? h.onMixReset() : h.onSound();
    renderMixer();
    $('.' + name, mixer).focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!mixer.hidden && !e.target.closest('#mixer, #btn-sound')) showMixer(false);
  });
  $('#btn-full').addEventListener('click', () => h.onFull());
  const extras = $('#btn-extras');
  const hideExtras = () => extras.setAttribute('aria-expanded', 'false');
  extras.addEventListener('click', () => {
    extras.setAttribute('aria-expanded', String(extras.getAttribute('aria-expanded') !== 'true'));
  });
  document.addEventListener('click', e => { if (e.target !== extras) hideExtras(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !mixer.hidden) {
      showMixer(false);
      soundBtn.focus();
    }
    if (e.key === 'Escape' && extras.getAttribute('aria-expanded') === 'true') {
      hideExtras();
      extras.focus();
    }
  });

  function setTime(t, playing) {
    const tr = trackAt(t);
    for (const s of segs) {
      const f = Math.max(0, Math.min(1, (t - s.t.start) / s.t.duration));
      s.fill.style.width = f * 100 + '%';
      s.el.classList.toggle('current', s.t === tr);
    }
    $('.now-num').textContent = ROMAN[tr.n - 1];
    $('.now-title').textContent = `${tr.kanji}`;
    $('.now-time').textContent = `${fmtTime(t)} / ${fmtTime(ALBUM_END)}`;
    tl.setAttribute('aria-valuenow', Math.floor(t));
    tl.setAttribute('aria-valuetext', fmtTime(t));
    playBtn.classList.toggle('paused', !playing);
  }

  // idle hiding
  let idleTimer = null;
  function wake() {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!panel.classList.contains('open') && mixer.hidden) document.body.classList.add('idle');
    }, 3800);
  }
  ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach((ev) => addEventListener(ev, wake, { passive: true }));

  // ---------------- panels
  let current = null;
  let previousFocus;
  document.querySelectorAll('[data-panel]').forEach((b) =>
    b.addEventListener('click', () => (current === b.dataset.panel ? closePanel() : openPanel(b.dataset.panel)))
  );
  $('.panel-close', panel).addEventListener('click', () => closePanel());

  function openPanel(name) {
    if (!current) previousFocus = document.activeElement;
    if (extras.getAttribute('aria-expanded') === 'true') previousFocus = extras;
    hideExtras();
    showMixer(false);
    current = name;
    toastEl.classList.remove('on');
    panel.inert = false;
    body.scrollTop = 0;
    document.body.classList.add('panel-open');
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    document.querySelectorAll('.menu [data-panel]').forEach((b) => b.classList.toggle('active', b.dataset.panel === name));
    ({ about: renderAbout, moods: renderMoods, score: renderScore, tide: renderTide, places: renderPlaces })[name]();
    h.onPanel(name);
    $('.panel-close', panel).focus({ preventScroll: true });
  }
  function closePanel() {
    if (!current) return;
    const was = current;
    panel.inert = true;
    current = null;
    document.body.classList.remove('panel-open');
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    document.querySelectorAll('.menu [data-panel]').forEach((b) => b.classList.remove('active'));
    h.onPanel(null, was);
    previousFocus?.focus({ preventScroll: true });
  }

  function renderPlaces() {
    body.innerHTML = `<h2>Places</h2>
      <p class="chart-intro">Choose a place to visit it, or pin a bearing to find it yourself.</p>
      <canvas class="chart" width="800" height="536" role="img" aria-label="Coastal relief chart. The dotted Michi path winds from the beach past the garden to the house."></canvas>
      <div class="places-grid">${LANDMARKS.map(lm => {
        const pinned = h.wayfinder.target === lm.id;
        return `<div class="place-row">
          <button class="place-card" data-place="${lm.id}"><span class="p-jp" lang="ja">${esc(lm.jp)}</span><span class="p-en">${esc(lm.label)}</span></button>
          <button data-guide="${lm.id}" aria-label="${pinned ? 'Clear' : 'Pin'} bearing: ${esc(lm.label)}" title="${pinned ? 'Clear bearing' : 'Pin bearing'}" aria-pressed="${pinned}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C8 16 5 13 5 9a7 7 0 0 1 14 0c0 4-3 7-7 12Z"/><circle cx="12" cy="9" r="2.5"/></svg>
          </button></div>`;
      }).join('')}</div>
      <h3>Exploring</h3>
      <p class="muted touch-help">Use the left stick to walk. Push to its edge to run. Drag the view to turn, tap for a ripple. Hold Dive or Up in the sea. Tap a prompt to interact.</p>
      <p class="muted key-help"><strong>ZQSD / WASD / arrows</strong> to move · <strong>Shift</strong> to run · Drag or click to look, <strong>Esc</strong> to release · <strong>J / L</strong> to turn · <strong>PgUp / PgDn</strong> to tilt · <strong>Space</strong> to jump or rise · <strong>C / Ctrl</strong> to dive · <strong>E</strong> to interact · <strong>R</strong> for a ripple · <strong>Home</strong> to return to the beach · <strong>V</strong> for Cinema.</p>`;
    h.wayfinder.drawChart($('.chart', body));
    body.querySelectorAll('[data-place]').forEach(b => b.addEventListener('click', () => {
      const lm = LANDMARKS.find(x => x.id === b.dataset.place);
      closePanel();
      h.onTravel(lm);
    }));
    body.querySelectorAll('[data-guide]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.guide;
      closePanel();
      h.onGuide(h.wayfinder.target === id ? null : id);
    }));
  }

  function renderAbout(tab = 'artist') {
    body.innerHTML = `<h2>Endless Tide</h2><p class="muted" lang="ja">ゆくえなき夜に · 朝川朋之</p>
      <div class="tabs">${ABOUT.map((a) => `<button data-tab="${a.id}" class="${a.id === tab ? 'active' : ''}">${a.title}</button>`).join('')}</div>
      <div class="about-body">${ABOUT.find((a) => a.id === tab).html}</div>`;
    body.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => renderAbout(b.dataset.tab)));
    body.scrollTop = 0;
  }

  // Moods: a hexagonal compass of the six emotions
  let puck = { x: 0, y: 0 };
  function compassWeights() {
    const pts = COMPASS.map((_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / COMPASS.length;
      return [Math.cos(a), Math.sin(a)];
    });
    const w = pts.map(([x, y]) => 1 / (Math.pow((puck.x - x) ** 2 + (puck.y - y) ** 2, 1.6) + 0.02));
    const centre = 1 / (Math.pow(puck.x ** 2 + puck.y ** 2, 1.6) + 0.02) * 0.6;
    const sum = w.reduce((a, b) => a + b, 0) + centre;
    return { weights: w.map((x) => x / sum), centre: centre / sum };
  }
  function renderMoods() {
    const R = 120;
    const pts = COMPASS.map((c, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / COMPASS.length;
      return { ...c, x: Math.cos(a), y: Math.sin(a) };
    });
    body.innerHTML = `<h2>Moods</h2>
      <p>Shape the sea yourself. The six emotions of the album, the way its author hears them. Drag the light between them.</p>
      <svg class="compass" viewBox="-170 -170 340 340">
        <polygon points="${pts.map((p) => `${p.x * R},${p.y * R}`).join(' ')}" fill="rgba(233,230,220,0.03)" stroke="rgba(233,230,220,0.18)" />
        ${pts.map((p) => `<line x1="0" y1="0" x2="${p.x * R}" y2="${p.y * R}" stroke="rgba(233,230,220,0.08)"/>`).join('')}
        ${pts.map((p) => `<text x="${p.x * (R + 26)}" y="${p.y * (R + 26) + 5}" text-anchor="middle">${p.label}</text>`).join('')}
        <circle class="puck" r="9" cx="${puck.x * R}" cy="${puck.y * R}" />
      </svg>
      <p class="muted">The album is paused while the compass is open. Close this panel to return to it.</p>`;
    const svg = $('.compass', body);
    const pk = $('.puck', svg);
    let drag = false;
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      let x = ((e.clientX - r.left) / r.width) * 340 - 170;
      let y = ((e.clientY - r.top) / r.height) * 340 - 170;
      const l = Math.hypot(x, y);
      if (l > R) {
        x *= R / l;
        y *= R / l;
      }
      puck = { x: x / R, y: y / R };
      pk.setAttribute('cx', x);
      pk.setAttribute('cy', y);
      h.onCompass(compassWeights());
    };
    svg.addEventListener('pointerdown', (e) => {
      drag = true;
      svg.setPointerCapture(e.pointerId);
      move(e);
    });
    svg.addEventListener('pointermove', (e) => drag && move(e));
    svg.addEventListener('pointerup', () => (drag = false));
    h.onCompass(compassWeights());
  }

  // Score: annotate the album with your own reading
  function renderScore() {
    const t = h.getTime();
    const tr = trackAt(t);
    const score = h.getScore();
    const marks = (score[tr.n] || []).slice().sort((a, b) => a[0] - b[0]);
    const cur = h.currentMood();
    body.innerHTML = `<h2>Score</h2>
      <p>Listen, and when the music turns, mark what you feel. The sea will follow your reading of the album. Your marks replace the original score for that piece.</p>
      <p class="score-now">Now: <strong>${ROMAN[tr.n - 1]} · <span lang="ja">${esc(tr.kanji)}</span></strong> at <strong>${fmtTime(t - tr.start)}</strong> · feeling <strong>${esc(PRESETS[cur]?.label || cur)}</strong></p>
      <h3>Mark this moment as…</h3>
      <div class="palette">${SCORE_PALETTE.map((k) => `<button data-k="${k}" class="${k === cur ? 'current' : ''}">${esc(PRESETS[k].label)}</button>`).join('')}</div>
      <h3>Your marks for this piece</h3>
      ${
        marks.length
          ? `<ul class="marks">${marks
              .map((m, i) => `<li><span class="t" data-seek="${tr.start + m[0]}">${fmtTime(m[0])}</span><span class="n">${esc(PRESETS[m[1]]?.label || m[1])}</span><button data-del="${i}" aria-label="Remove">×</button></li>`)
              .join('')}</ul>`
          : `<p class="muted">None yet. The original score is playing.</p>`
      }
      <div class="btn-row">
        ${marks.length ? '<button class="btn" id="sc-clear">Restore original for this piece</button>' : ''}
      </div>
      <h3>Keep it</h3>
      <div class="btn-row">
        <button class="btn" id="sc-copy">Copy as JSON</button>
        ${window.__NO_EMBED ? '' : '<button class="btn" id="sc-export">Download</button>'}
        <label class="btn" style="cursor:pointer">Import<input type="file" accept="application/json" id="sc-import" hidden></label>
      </div>
      <p class="muted">Your score is saved in this browser. Copy it to share your reading of the album, or to bake it into the site.</p>`;
    body.querySelectorAll('.palette [data-k]').forEach((b) =>
      b.addEventListener('click', () => {
        const now = h.getTime();
        const tr2 = trackAt(now);
        const s = { ...h.getScore() };
        const list = (s[tr2.n] || []).slice();
        const rel = Math.round((now - tr2.start) * 10) / 10;
        if (!list.length) list.push([0, tr2.moods[0][1], 0]);
        list.push([rel, b.dataset.k, 6]);
        s[tr2.n] = list;
        h.setScore(s);
        toast(`Marked “${PRESETS[b.dataset.k].label}” at ${fmtTime(rel)}`);
        renderScore();
      })
    );
    body.querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', () => {
        const s = { ...h.getScore() };
        const list = (s[tr.n] || []).slice().sort((a, c) => a[0] - c[0]);
        list.splice(Number(b.dataset.del), 1);
        if (list.length) s[tr.n] = list;
        else delete s[tr.n];
        h.setScore(s);
        renderScore();
      })
    );
    body.querySelectorAll('[data-seek]').forEach((el) => el.addEventListener('click', () => h.onSeek(Number(el.dataset.seek))));
    $('#sc-clear', body)?.addEventListener('click', () => {
      const s = { ...h.getScore() };
      delete s[tr.n];
      h.setScore(s);
      renderScore();
    });
    const json = () => JSON.stringify(h.getScore(), null, 1);
    $('#sc-copy', body).addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(json());
        toast('Score copied');
      } catch {
        toast('The browser refused to copy');
      }
    });
    $('#sc-export', body)?.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json()], { type: 'application/json' }));
      a.download = 'endless-tide-score.json';
      a.click();
    });
    $('#sc-import', body).addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const s = JSON.parse(await f.text());
        h.setScore(s);
        toast('Score imported');
        renderScore();
      } catch {
        toast('That file is not a score');
      }
    });
  }

  // Leave your tide
  function renderTide() {
    const lights = loadLights();
    body.innerHTML = `<h2>Leave your tide</h2>
      <p>What did this album do to you? Write it down. It becomes a light, and the tide takes it out to sea with the others.</p>
      <textarea id="tide-text" rows="5" maxlength="400" placeholder="A memory, a person, a night…"></textarea>
      <div style="height:10px"></div>
      <input type="text" id="tide-name" maxlength="40" placeholder="Your name (optional)" />
      <div class="btn-row"><button class="btn solid" id="tide-go">Release it</button></div>
      <p class="muted">For now your lights stay in this browser. They drift past during the last piece.</p>
      ${lights.length ? `<h3>Your lights</h3><ul class="lights">${lights.slice().reverse().map((l) => `<li>${esc(l.text)}<small>${esc(l.name || 'anonymous')} · ${new Date(l.at).toLocaleDateString()}</small></li>`).join('')}</ul>` : ''}`;
    $('#tide-go', body).addEventListener('click', () => {
      const text = $('#tide-text', body).value.trim();
      if (!text) return;
      const name = $('#tide-name', body).value.trim();
      const l = loadLights();
      l.push({ text, name, at: Date.now() });
      saveLights(l);
      h.onRelease(text);
      toast('Your light is on the tide');
      renderTide();
    });
  }

  // ---------------- misc
  let toastTimer = null;
  function toast(msg, ms = 2600) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
  }

  $('#btn-again').addEventListener('click', () => h.onAgain());

  return {
    setCover,
    setTitle,
    setWhisper,
    setHint,
    setTime,
    openPanel,
    closePanel,
    get panel() {
      return current;
    },
    refreshScore() {
      if (current !== 'score') return;
      const t = h.getTime();
      const tr = trackAt(t);
      const cur = h.currentMood();
      const now = $('.score-now', body);
      if (now) now.innerHTML = `Now: <strong>${ROMAN[tr.n - 1]} · <span lang="ja">${esc(tr.kanji)}</span></strong> at <strong>${fmtTime(t - tr.start)}</strong> · feeling <strong>${esc(PRESETS[cur]?.label || cur)}</strong>`;
      body.querySelectorAll('.palette [data-k]').forEach((b) => b.classList.toggle('current', b.dataset.k === cur));
    },
    showHud(on) {
      hud.inert = !on;
      hud.classList.toggle('on', on);
    },
    showYT(on) {
      ytWrap.classList.toggle('on', on);
    },
    showEnd(on) {
      end.classList.toggle('on', on);
    },
    setSoundButton(on) {
      soundBtn.classList.toggle('off', !on);
    },
    setMode(explore) {
      document.body.classList.toggle('explore', explore);
      if (!explore) document.body.classList.remove('swimming');
      if (modeBtn) modeBtn.textContent = explore ? 'Cinema' : 'Explore';
    },
    setPrompt(kind) {
      const actions = { chair: 'Rest by the window', bench: 'Sit by the sea', swing: 'Push the swing', stand: 'Stand up' };
      $('span', promptEl).textContent = actions[kind] || '';
      promptEl.classList.toggle('on', !!kind);
    },
    toast,
    wake,
  };
}

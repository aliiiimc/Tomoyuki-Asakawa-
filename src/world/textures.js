import * as THREE from 'three';

// High-resolution procedural textures crafted on HTML5 Canvas with mipmaps & anisotropy:
// Gives every surface up close (terrain, bark, cedar planks, plaster, tatami, coastal props)
// rich tactile painterly grain without external image dependencies.

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function finalize(cv, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

// 1. Tileable 512x512 4-channel Terrain Micro-Detail Map (RGBA):
//    R: Fine sand wind-ripples & sparkling shell/pebble grains
//    G: Chiselled coastal cliff rock fractures & strata crevices
//    B: Lush botanical soil / clover / moss micro-patches
//    A: Hand-laid Michi stepping stones (tobi-ishi) & gravel texture
export function createTerrainDetailTexture() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const r = rng(101);

  // Pre-generate seamless periodic Voronoi / stepping stone centers for channel A & pebbles for R
  const stones = [];
  for (let i = 0; i < 38; i++) {
    stones.push({ x: r(), y: r(), rx: 0.06 + r() * 0.065, ry: 0.05 + r() * 0.055, shade: 0.65 + r() * 0.35 });
  }
  const pebbles = [];
  for (let i = 0; i < 240; i++) {
    pebbles.push({ x: r(), y: r(), rad: 0.004 + r() * 0.009, bright: r() });
  }

  const tau = Math.PI * 2;
  const pnoise = (u, v, fx, fy, ph) => Math.sin(u * fx * tau + ph) * Math.cos(v * fy * tau - ph * 0.7);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const idx = (y * S + x) * 4;

      // R: Sand ripples + fine grain
      const warp = 0.025 * pnoise(u, v, 3, 2, 1.1) + 0.012 * pnoise(u, v, 7, 5, 2.4);
      const rip = 0.5 + 0.32 * Math.sin((v * 14 + warp * 8 + Math.sin(u * tau * 2) * 0.25) * tau);
      const grain = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      let sand = rip * 0.78 + Math.abs(grain) * 0.22;

      // G: Stratified rock cracks & angular facets
      const s1 = pnoise(u, v, 4, 9, 0.4) * 0.5 + pnoise(u, v, 8, 19, 1.9) * 0.3 + pnoise(u, v, 17, 31, 3.2) * 0.2;
      const crack1 = Math.abs(Math.sin((v * 7 + u * 2 + s1 * 0.38) * Math.PI));
      const crack2 = Math.abs(Math.sin((u * 5 - v * 3 + s1 * 0.45) * Math.PI));
      const rock = Math.pow(Math.min(1, crack1 * 1.25), 0.45) * Math.pow(Math.min(1, crack2 * 1.35), 0.35) * (0.78 + 0.22 * Math.abs(grain));

      // B: Botanical meadow clover/moss clusters
      const m1 = 0.5 + 0.28 * pnoise(u, v, 5, 5, 0.7) + 0.18 * pnoise(u, v, 13, 11, 2.1) + 0.12 * pnoise(u, v, 29, 27, 4.3);
      const moss = Math.max(0, Math.min(1, m1 * 0.85 + Math.abs(grain) * 0.15));

      // A: Cobble / gravel / stepping stone height
      let stoneV = 0.28 + Math.abs(grain) * 0.22;
      for (let i = 0; i < stones.length; i++) {
        const st = stones[i];
        let dx = Math.abs(u - st.x); if (dx > 0.5) dx = 1 - dx;
        let dy = Math.abs(v - st.y); if (dy > 0.5) dy = 1 - dy;
        const nd = Math.hypot(dx / st.rx, dy / st.ry);
        if (nd < 1.0) {
          const dome = Math.sqrt(Math.max(0, 1 - nd * nd));
          stoneV = Math.max(stoneV, (0.45 + 0.55 * dome) * st.shade);
        }
      }

      d[idx] = Math.max(0, Math.min(255, sand * 255)) | 0;
      d[idx + 1] = Math.max(0, Math.min(255, rock * 255)) | 0;
      d[idx + 2] = Math.max(0, Math.min(255, moss * 255)) | 0;
      d[idx + 3] = Math.max(0, Math.min(255, stoneV * 255)) | 0;
    }
  }
  // Subtle 1px natural shell/quartz mineral flecks in R channel (no hard crater rings!)
  for (const p of pebbles) {
    const px = (p.x * S) | 0, py = (p.y * S) | 0;
    const idx = (py * S + px) * 4;
    d[idx] = Math.max(0, Math.min(255, d[idx] + (p.bright > 0.5 ? 38 : -28)));
  }
  ctx.putImageData(img, 0, 0);
  return finalize(cv, { srgb: false, repeat: true, aniso: 8 });
}

// 2. Plated Japanese Black Pine & Aged Oak Bark Texture (512x512)
export function createBarkTexture() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const r = rng(202);

  ctx.fillStyle = '#1b1410';
  ctx.fillRect(0, 0, S, S);

  // Plated vertical bark scales with warm reddish-brown akamatsu/kuromatsu undertones & deep crevices
  for (let i = 0; i < 420; i++) {
    const x = r() * S;
    const y = r() * S;
    const w = 8 + r() * 24;
    const h = 36 + r() * 95;
    const lum = 0.55 + r() * 0.65;
    // Deep fissure shadow next to bark plate
    ctx.fillStyle = 'rgba(10, 7, 5, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - 3, y - 2, w + 6, h + 4, 6);
    ctx.fill();

    // Warm textured bark plate
    const R = Math.min(255, (58 + r() * 22) * lum) | 0;
    const G = Math.min(255, (42 + r() * 16) * lum) | 0;
    const B = Math.min(255, (31 + r() * 12) * lum) | 0;
    ctx.fillStyle = `rgb(${R},${G},${B})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 5);
    ctx.fill();

    // Wrap vertically & horizontally for seamless tiling
    if (y + h > S) {
      ctx.fillRect(x, y - S, w, h);
    }
  }
  // Fine vertical striations & subtle sage lichen flecks
  for (let i = 0; i < 900; i++) {
    ctx.strokeStyle = r() > 0.5 ? 'rgba(95,72,54,0.18)' : 'rgba(12,8,6,0.28)';
    ctx.lineWidth = 1 + r() * 1.5;
    const x = r() * S, y = r() * S, len = 18 + r() * 55;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 4, y + len);
    ctx.stroke();
  }
  for (let i = 0; i < 55; i++) {
    ctx.fillStyle = `rgba(72, 92, 64, ${0.12 + r() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 4 + r() * 9, 3 + r() * 6, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalize(cv, { srgb: true, repeat: true, aniso: 8 });
}

// 3. High-res 1024x1024 Waxed Japanese Cedar Floorboards & Timber Texture
export function createCedarWoodTexture() {
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const r = rng(303);
  const planks = 10;
  const pw = S / planks;

  for (let p = 0; p < planks; p++) {
    const x0 = p * pw;
    const splitY = ((0.2 + r() * 0.6) * S) | 0;
    const sections = [[0, splitY], [splitY, S]];
    for (const [y0, y1] of sections) {
      const g = 0.78 + r() * 0.3;
      const baseR = (128 * g) | 0, baseG = (88 * g) | 0, baseB = (56 * g) | 0;
      const grad = ctx.createLinearGradient(x0, 0, x0 + pw, 0);
      grad.addColorStop(0, `rgb(${(baseR * 0.9) | 0},${(baseG * 0.9) | 0},${(baseB * 0.9) | 0})`);
      grad.addColorStop(0.5, `rgb(${baseR},${baseG},${baseB})`);
      grad.addColorStop(1, `rgb(${(baseR * 0.92) | 0},${(baseG * 0.92) | 0},${(baseB * 0.92) | 0})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, pw, y1 - y0);

      // Cathedral wood grain rings & fine fibers
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, pw, y1 - y0);
      ctx.clip();
      const knotX = x0 + (0.25 + r() * 0.5) * pw;
      const knotY = y0 + (0.25 + r() * 0.5) * (y1 - y0);
      for (let k = 0; k < 75; k++) {
        ctx.strokeStyle = k % 3 === 0 ? `rgba(165,120,78,${0.05 + r() * 0.08})` : `rgba(42,24,12,${0.06 + r() * 0.12})`;
        ctx.lineWidth = 0.8 + r() * 2.0;
        const gx = x0 + r() * pw;
        ctx.beginPath();
        ctx.moveTo(gx, y0);
        const pull = (gx - knotX) * 0.25;
        ctx.bezierCurveTo(gx - pull, (y0 + knotY) * 0.5, gx + pull, (knotY + y1) * 0.5, gx + (r() - 0.5) * 8, y1);
        ctx.stroke();
      }
      // Subtle wood knot
      if (r() < 0.55) {
        for (let ring = 4; ring >= 1; ring--) {
          ctx.fillStyle = `rgba(38, 21, 10, ${0.14 * (5 - ring)})`;
          ctx.beginPath();
          ctx.ellipse(knotX, knotY, ring * 2.6, ring * 5.2, (r() - 0.5) * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Horizontal plank joint bevel
      ctx.fillStyle = 'rgba(18, 10, 5, 0.78)';
      ctx.fillRect(x0, y0, pw, 2.5);
      ctx.fillStyle = 'rgba(180, 138, 96, 0.22)';
      ctx.fillRect(x0, y0 + 2.5, pw, 1.5);
    }
    // Vertical bevel groove between floorboards
    ctx.fillStyle = 'rgba(16, 9, 4, 0.85)';
    ctx.fillRect(x0, 0, 3, S);
    ctx.fillStyle = 'rgba(185, 142, 98, 0.22)';
    ctx.fillRect(x0 + 3, 0, 1.5, S);
  }
  return finalize(cv, { srgb: true, repeat: true, aniso: 8 });
}

// 4. Wabi-Sabi Earthen Juraku Plaster Wall Texture (512x512)
export function createPlasterTexture() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const r = rng(404);

  ctx.fillStyle = '#c8beae';
  ctx.fillRect(0, 0, S, S);

  // Soft sweeping trowel clouds
  for (let i = 0; i < 220; i++) {
    const g = r() > 0.5 ? 215 : 178;
    ctx.fillStyle = `rgba(${g},${(g * 0.95) | 0},${(g * 0.87) | 0}, 0.07)`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 24 + r() * 75, 16 + r() * 45, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine natural straw fibers & mineral sand grains embedded in Japanese clay plaster
  for (let i = 0; i < 1400; i++) {
    const x = r() * S, y = r() * S;
    if (r() < 0.35) {
      ctx.strokeStyle = `rgba(${145 + (r() * 50 | 0)}, ${128 + (r() * 40 | 0)}, 96, 0.28)`;
      ctx.lineWidth = 0.9;
      const a = r() * Math.PI * 2, l = 3 + r() * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    } else {
      ctx.fillStyle = r() > 0.5 ? 'rgba(90,80,68,0.22)' : 'rgba(242,236,224,0.22)';
      ctx.fillRect(x, y, 1.4, 1.4);
    }
  }
  return finalize(cv, { srgb: true, repeat: true, aniso: 4 });
}

// 5. Woven Igusa Tatami / Rush Rug Texture with Brocade Border (512x512)
export function createTatamiTexture() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const r = rng(505);

  ctx.fillStyle = '#9e9772';
  ctx.fillRect(0, 0, S, S);
  // Fine woven rush reeds
  for (let y = 0; y < S; y += 2) {
    const shade = 0.92 + 0.14 * Math.sin(y * 0.35) + (r() - 0.5) * 0.08;
    ctx.fillStyle = `rgb(${(158 * shade) | 0},${(151 * shade) | 0},${(112 * shade) | 0})`;
    ctx.fillRect(0, y, S, 1.5);
  }
  for (let x = 0; x < S; x += 6) {
    ctx.fillStyle = 'rgba(60, 56, 36, 0.14)';
    ctx.fillRect(x, 0, 1, S);
  }
  // Indigo-slate Japanese brocade border (heri) along left & right edges
  const bw = 24;
  ctx.fillStyle = '#253337';
  ctx.fillRect(0, 0, bw, S);
  ctx.fillRect(S - bw, 0, bw, S);
  ctx.strokeStyle = 'rgba(188, 178, 142, 0.35)';
  ctx.lineWidth = 1.2;
  for (let y = 0; y < S; y += 14) {
    for (const bx of [bw / 2, S - bw / 2]) {
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx + 6, y + 7);
      ctx.lineTo(bx, y + 14);
      ctx.lineTo(bx - 6, y + 7);
      ctx.closePath();
      ctx.stroke();
    }
  }
  return finalize(cv, { srgb: true, repeat: false, aniso: 8 });
}

// 6. Framed Whistler / Hokusai Nocturne Artwork for the Atelier Wall (512x384)
export function createNocturnePrintTexture() {
  const W = 512, H = 384;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const r = rng(606);

  // Cream washi paper mat
  ctx.fillStyle = '#eae4d6';
  ctx.fillRect(0, 0, W, H);
  const mx = 46, my = 42, iw = W - mx * 2, ih = H - my * 2;

  // Nocturne indigo-teal sky & sea wash
  const sky = ctx.createLinearGradient(0, my, 0, my + ih * 0.58);
  sky.addColorStop(0, '#132226');
  sky.addColorStop(0.7, '#344c4d');
  sky.addColorStop(1, '#8ea09a');
  ctx.fillStyle = sky;
  ctx.fillRect(mx, my, iw, ih * 0.58);

  const sea = ctx.createLinearGradient(0, my + ih * 0.58, 0, my + ih);
  sea.addColorStop(0, '#2a4142');
  sea.addColorStop(1, '#0c1618');
  ctx.fillStyle = sea;
  ctx.fillRect(mx, my + ih * 0.58, iw, ih * 0.42);

  // Silvery moon shimmer on water
  for (let i = 0; i < 95; i++) {
    const t = i / 95;
    const y = my + ih * (0.58 + t * 0.4);
    const spread = (14 + t * 65) * (0.4 + r() * 0.6);
    ctx.fillStyle = `rgba(232, 228, 210, ${0.42 * (1 - t * 0.65)})`;
    ctx.fillRect(mx + iw * 0.44 + (r() - 0.5) * spread, y, 8 + r() * 26, 1.6);
  }
  // Diagonal cover hill & subtle pine silhouettes
  ctx.fillStyle = '#091010';
  ctx.beginPath();
  ctx.moveTo(mx + iw * 0.18, my + ih);
  ctx.lineTo(mx + iw, my + ih * 0.54);
  ctx.lineTo(mx + iw, my + ih);
  ctx.closePath();
  ctx.fill();

  // Subtle red hanko artist seal in corner of mat
  ctx.fillStyle = '#9e3a2e';
  ctx.fillRect(W - mx - 18, H - my + 10, 12, 12);

  return finalize(cv, { srgb: true, repeat: false, aniso: 4 });
}

// Four kinds of foliage on one 1024 px sheet, seen as small sprays that the
// canopies turn in every direction: 0 pine needles, 1 cherry blossom,
// 2 broad leaves, 3 hydrangea. Colours are bled under the transparent texels
// so that the mip chain never draws a dark outline.
export function createFoliageAtlas() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S * 2;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const r = rng(77);
  const tau = Math.PI * 2;
  const rand = (a, b) => a + (b - a) * r();
  const inCell = (i, draw) => {
    ctx.save();
    ctx.translate((i % 2) * S, Math.floor(i / 2) * S);
    ctx.beginPath();
    ctx.rect(0, 0, S, S);
    ctx.clip();
    draw();
    ctx.restore();
  };

  inCell(0, () => {
    // Fascicles radiating from short twigs, darker underneath.
    for (let layer = 0; layer < 3; layer++) {
      for (let k = 0; k < 15; k++) {
        const a = rand(0, tau), d = Math.sqrt(r()) * 142;
        const x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d;
        const n = 34, lit = 0.42 + layer * 0.24 + rand(-0.08, 0.1);
        for (let i = 0; i < n; i++) {
          const b = tau * i / n + rand(-0.12, 0.12), l = rand(58, 98);
          ctx.strokeStyle = `rgb(${88 * lit + 18},${150 * lit + 24},${92 * lit + 16})`;
          ctx.lineWidth = rand(2.4, 4.2);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(b) * l * 0.55, y + Math.sin(b) * l * 0.55 - 5, x + Math.cos(b + 0.10) * l, y + Math.sin(b + 0.10) * l);
          ctx.stroke();
        }
      }
    }
  });

  const blossom = (x, y, size, turn, tone, squash) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1, squash);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate(tau * i / 5);
      const g = ctx.createLinearGradient(0, 0, 0, -size);
      g.addColorStop(0, `rgb(${232 * tone},${140 * tone},${166 * tone})`);
      g.addColorStop(0.42, `rgb(${250 * tone},${198 * tone},${212 * tone})`);
      g.addColorStop(1, `rgb(${255 * tone},${231 * tone},${236 * tone})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-size * 0.62, -size * 0.35, -size * 0.48, -size * 1.02, -size * 0.10, -size);
      ctx.lineTo(0, -size * 0.86);
      ctx.lineTo(size * 0.10, -size);
      ctx.bezierCurveTo(size * 0.48, -size * 1.02, size * 0.62, -size * 0.35, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = `rgb(${196 * tone},${70 * tone},${104 * tone})`;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.15, 0, tau);
    ctx.fill();
    ctx.fillStyle = `rgb(${255 * tone},${222 * tone},${132 * tone})`;
    for (let i = 0; i < 7; i++) {
      const a = tau * i / 7;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * size * 0.32, Math.sin(a) * size * 0.32, size * 0.045, 0, tau);
      ctx.fill();
    }
    ctx.restore();
  };
  inCell(1, () => {
    for (let i = 0; i < 175; i++) {
      const a = rand(0, tau), d = Math.sqrt(r()) * 202;
      blossom(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, rand(21, 35), rand(0, tau), 0.66 + 0.34 * Math.min(1, i / 120), rand(0.55, 1));
    }
  });

  const leaf = (x, y, l, w, turn, c) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-w, -l * 0.3, -w * 0.8, -l * 0.8, 0, -l);
    ctx.bezierCurveTo(w * 0.8, -l * 0.8, w, -l * 0.3, 0, 0);
    ctx.fill();
    ctx.strokeStyle = `rgb(${c[0] * 1.3 + 10},${c[1] * 1.2 + 10},${c[2] * 1.2 + 8})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -l * 0.92);
    ctx.stroke();
    ctx.restore();
  };
  const leaves = (count, reach) => {
    for (let i = 0; i < count; i++) {
      const a = rand(0, tau), d = Math.sqrt(r()) * reach;
      const lit = 0.50 + 0.50 * i / count + rand(-0.08, 0.06);
      leaf(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, rand(58, 96), rand(17, 28), a + Math.PI / 2 + rand(-0.8, 0.8),
        [rand(74, 112) * lit, rand(136, 168) * lit, rand(48, 72) * lit]);
    }
  };
  inCell(2, () => leaves(125, 150));
  inCell(3, () => {
    leaves(46, 150);
    for (const [x, y, R, hue] of [[178, 184, 92, 0], [336, 214, 100, 1], [236, 344, 96, 2]]) {
      for (let i = 0; i < 95; i++) {
        const a = rand(0, tau), d = Math.sqrt(r()) * R;
        const lit = 0.60 + 0.40 * (i / 95) - 0.12 * d / R;
        const base = [[132, 156, 240], [170, 140, 232], [112, 178, 238]][hue].map((v) => (v + rand(-14, 22)) * lit);
        ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, s = rand(8, 12), t = rand(0, tau);
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.arc(px + Math.cos(t + k * tau / 4) * s * 0.72, py + Math.sin(t + k * tau / 4) * s * 0.72, s * 0.72, 0, tau);
          ctx.fill();
        }
        ctx.fillStyle = `rgb(${236 * lit},${238 * lit},${210 * lit})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.6, 0, tau);
        ctx.fill();
      }
    }
  });

  const img = ctx.getImageData(0, 0, 2 * S, 2 * S), px = img.data;
  const under = [[52, 92, 56], [240, 190, 206], [70, 116, 46], [96, 122, 128]];
  for (let y = 0, i = 0; y < 2 * S; y++) {
    for (let x = 0; x < 2 * S; x++, i += 4) {
      if (px[i + 3] > 24) continue;
      const c = under[(x >= S ? 1 : 0) + (y >= S ? 2 : 0)];
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(px.buffer), 2 * S, 2 * S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

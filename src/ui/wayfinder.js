import { LANDMARKS, TRAILS, PIER_POS, clamp, terrainHeight } from '../world/terrain.js';
import { BRIDGE, CHERRY, GARDEN_TRAILS, PLANKS, STAGE, STALL, VERANDA, nearGarden } from '../world/lagoon.js';

// Small charts of the playable mesh, generated lazily. World x points right,
// -z north. Markers and the bearing use the same anchors. The whole island on
// one, the water garden twice and a half as large on the other.
const W = 400, H = 268;
const CHARTS = {
  island: { scale: 1.55, x: -45, z: 36, step: 8, bar: 50 },
  lagoon: { scale: 0.42, x: 128, z: 82, step: 1.5, bar: 20 },
};
const label = {
  beach: 'Pier', path: 'Michi', hill: 'Bench', garden: 'Swing', room: 'House', deep: 'Deep',
  veranda: 'Veranda', maples: 'Falls', stall: 'Flowers', harp: 'Harp', cherry: 'Cherry', bridge: 'Bridge',
};
const SHORE = [176, 181, 149], WATER = [24, 52, 64], LAND = [53, 76, 66];
function relief(chart) {
  if (chart.relief) return chart.relief;
  const { scale, x: cx, z: cz, step } = chart, close = step < 4;
  const canvas = chart.relief = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const heights = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const idx = j * W + i;
      const y = terrainHeight((i - W / 2) * scale + cx, (j - H / 2) * scale + cz);
      heights[idx] = y;
      const left = i ? heights[idx - 1] : y;
      const above = j ? heights[idx - W] : y;
      const shade = clamp((2 * y - above - left) * (close ? 26 : 8), -20, 30);
      const contour = Math.floor(y / step) !== Math.floor(left / step) || Math.floor(y / step) !== Math.floor(above / step);
      const sea = y < 0;
      const v = (sea ? Math.max(-18, y * (close ? 4 : 0.32)) : y * (close ? 1.5 : 0.53)) + shade + (contour ? sea ? 5 : close ? 9 : 14 : 0);
      const coast = sea && (above >= 0 || left >= 0) || !sea && (above < 0 || left < 0);
      const rgb = coast ? SHORE : sea ? WATER : LAND;
      for (let k = 0; k < 3; k++) img.data[4 * idx + k] = rgb[k] + v;
      img.data[4 * idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createWayfinder(player, house, foliage) {
  const marker = document.getElementById('bearing');
  const needle = marker.querySelector('svg');
  const caption = marker.querySelector('span');
  const distance = marker.querySelector('small');
  const anchors = new Map([
    ['beach', { x: PIER_POS.x, z: PIER_POS.z + 6 }],
    ['hill', foliage.benchPos],
    ['garden', foliage.swingPos],
    ['room', house.chairWorld],
    ['veranda', VERANDA],
    ['stall', STALL],
    ['harp', STAGE],
    ['cherry', CHERRY],
    ['bridge', BRIDGE],
    ['maples', { x: 91.5, z: 88 }],
  ]);
  const points = LANDMARKS.map(({ id, region = 'coast', pos: [x, y, z] }) => {
    const at = anchors.get(id) || { x, y, z };
    return { id, region, name: label[id], x: at.x, z: at.z };
  });
  let target = null;
  function drawChart(el, name = 'island') {
    const ctx = el.getContext('2d'), chart = CHARTS[name], close = name === 'lagoon';
    const project = (x, z) => [W / 2 + (x - chart.x) / chart.scale, H / 2 + (z - chart.z) / chart.scale];
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.drawImage(relief(chart), 0, 0);
    ctx.strokeStyle = '#f5d397';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (const trail of close ? [...GARDEN_TRAILS, PLANKS] : TRAILS) {
      ctx.moveTo(...project(...trail[0]));
      for (let i = 1; i < trail.length; i++) ctx.lineTo(...project(...trail[i]));
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#f8eac4';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('N', W - 24, 22);
    ctx.beginPath();
    ctx.moveTo(W - 24, 37);
    ctx.lineTo(W - 20, 26);
    ctx.lineTo(W - 16, 37);
    ctx.lineTo(W - 20, 34);
    ctx.fill();
    ctx.fillText(chart.bar + ' m', 15, H - 18);
    ctx.fillRect(15, H - 13, chart.bar / chart.scale, 1);
    if (player.enabled) {
      const [x, z] = project(player.position.x, player.position.z);
      const px = clamp(x, 10, W - 10), py = clamp(z, 10, H - 10);
      if (!close || (px === x && py === z)) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-player.yaw);
      ctx.fillStyle = '#81f4eb';
      ctx.strokeStyle = '#062829';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(6, 7);
      ctx.lineTo(0, 4);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      }
      if ((px !== x || py !== z) && !close) {
        ctx.fillStyle = '#81f4eb';
        ctx.fillText('Off chart', clamp(px + 12, 12, W - 66), clamp(py, 17, H - 12));
      }
    }
    // On the island the garden is one name; its own chart gives the others.
    const names = close ? points.filter((p) => p.region === 'garden')
      : [...points.filter((p) => p.region === 'coast' || p === target), { id: 'lagoon', name: 'Garden', x: STAGE.x, z: STAGE.z }];
    for (const point of names) {
      const [x, z] = project(point.x, point.z);
      const ink = point === target ? '#ffe39c' : '#fff5dc';
      const alignLeft = ['beach', 'path', 'bridge', 'lagoon'].includes(point.id);
      const offset = alignLeft ? -9 : 9;
      ctx.beginPath();
      ctx.arc(x, z, point === target ? 5 : 3, 0, 2 * Math.PI);
      ctx.strokeStyle = '#0a1518';
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.stroke();
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.textAlign = alignLeft ? 'right' : 'left';
      ctx.strokeText(point.name, x + offset, z + 4);
      ctx.fillText(point.name, x + offset, z + 4);
    }
  }
  function update(depth) {
    const { position: p, yaw } = player;
    const to = point => Math.hypot(point.x - p.x, point.z - p.z);
    const nearest = points.reduce((a, b) => to(a) < to(b) ? a : b);
    const current = LANDMARKS.find(lm => lm.id === nearest.id);
    const garden = nearGarden(p.x, p.z);
    let name = player.swimming ? garden ? 'Lagoon' : 'Open sea' : to(nearest) < (garden ? 14 : 45) ? current.label : garden ? 'Water garden' : 'Coast';
    let detail = player.swimming && depth > 0.5 ? Math.round(depth) + ' m deep' : 'Places';
    let angle = yaw;
    if (target) {
      name = target.name;
      const meters = to(target);
      detail = meters < 3 ? target.id === 'deep' && depth < 14 ? 'Dive' : 'Here' : Math.round(meters) + ' m';
      angle += Math.atan2(target.x - p.x, p.z - target.z);
    } else if (player.atEdge) {
      name = 'Far shore';
      detail = 'Return via Places';
    }
    needle.style.transform = 'rotate(' + angle.toFixed(3) + 'rad)';
    if (caption.textContent !== name) caption.textContent = name;
    if (distance.textContent !== detail) distance.textContent = detail;
    document.body.classList.toggle('swimming', player.swimming);
  }
  return {
    drawChart, update,
    get target() { return target?.id; },
    pointTo(id) {
      target = points.find(p => p.id === id) || null;
      marker.classList.toggle('pinned', !!target);
    },
  };
}

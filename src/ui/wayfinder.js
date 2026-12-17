import { LANDMARKS, TRAILS, PIER_POS, clamp, terrainHeight } from '../world/terrain.js';

// A small chart of the playable mesh, generated lazily. World x points
// right, -z north. Chart markers and the bearing use the same anchors.
const W = 400, H = 268, SCALE = 1.55, CENTER_X = -45, CENTER_Z = 36;
const label = { beach: 'Pier', path: 'Michi', hill: 'Bench', garden: 'Swing', room: 'House', deep: 'Deep' };
const SHORE = [176, 181, 149], WATER = [24, 52, 64], LAND = [53, 76, 66];
let relief;
function reliefChart() {
  if (relief) return relief;
  relief = document.createElement('canvas');
  relief.width = W;
  relief.height = H;
  const ctx = relief.getContext('2d');
  const img = ctx.createImageData(W, H);
  const heights = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const idx = j * W + i;
      const y = terrainHeight((i - W / 2) * SCALE + CENTER_X, (j - H / 2) * SCALE + CENTER_Z);
      heights[idx] = y;
      const left = i ? heights[idx - 1] : y;
      const above = j ? heights[idx - W] : y;
      const shade = clamp((2 * y - above - left) * 8, -20, 30);
      const contour = Math.floor(y / 8) !== Math.floor(left / 8) || Math.floor(y / 8) !== Math.floor(above / 8);
      const sea = y < 0;
      const v = (sea ? Math.max(-18, y * 0.32) : y * 0.53) + shade + (contour ? sea ? 5 : 14 : 0);
      const coast = sea && (above >= 0 || left >= 0) || !sea && (above < 0 || left < 0);
      const rgb = coast ? SHORE : sea ? WATER : LAND;
      for (let k = 0; k < 3; k++) img.data[4 * idx + k] = rgb[k] + v;
      img.data[4 * idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return relief;
}
const project = (x, z) => [W / 2 + (x - CENTER_X) / SCALE, H / 2 + (z - CENTER_Z) / SCALE];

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
  ]);
  const points = LANDMARKS.map(({ id, pos: [x, y, z] }) => ({ id, name: label[id], ...(anchors.get(id) || { x, y, z }) }));
  let target = null;
  function drawChart(el) {
    const ctx = el.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.drawImage(reliefChart(), 0, 0);
    ctx.strokeStyle = '#f5d397';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (const trail of TRAILS) {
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
    ctx.fillText('50 m', 15, H - 18);
    ctx.fillRect(15, H - 13, 50 / SCALE, 1);
    if (player.enabled) {
      const [x, z] = project(player.position.x, player.position.z);
      const px = clamp(x, 10, W - 10), py = clamp(z, 10, H - 10);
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
      if (px !== x || py !== z) {
        ctx.fillStyle = '#81f4eb';
        ctx.fillText('Off chart', clamp(px + 12, 12, W - 66), clamp(py, 17, H - 12));
      }
    }
    for (const point of points) {
      const [x, z] = project(point.x, point.z);
      const ink = point === target ? '#ffe39c' : '#fff5dc';
      const alignLeft = point.id === 'beach' || point.id === 'path';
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
    let name = player.swimming ? 'Open sea' : to(nearest) < 45 ? current.label : 'Coast';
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

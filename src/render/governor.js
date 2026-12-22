// Keeps the sea moving. Watches the median frame time and trades resolution
// and grass for fluidity, one step at a time. It only ever steps back up once,
// so that a machine sitting on the edge does not pulse between two levels.
export function createGovernor({ enabled = true, onChange, levels = 4 } = {}) {
  const samples = [];
  let last = 0, level = 0, settle = 0, raised = false;
  return {
    get level() { return level; },
    tick(now) {
      const dt = now - last;
      last = now;
      // Ignore background tabs, shader compilation and the frames after a change.
      if (!enabled || dt <= 0 || dt > 400) return;
      if (settle < 50) { settle++; return; }
      samples.push(dt);
      if (samples.length < 60) return;
      const median = samples.sort((a, b) => a - b)[30];
      samples.length = 0;
      if (median > 24 && level < levels - 1) level++;
      else if (median < 9.5 && level > 0 && !raised) { level--; raised = true; }
      else return;
      settle = 0;
      onChange(level);
    },
  };
}

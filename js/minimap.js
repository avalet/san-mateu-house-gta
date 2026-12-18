/**
 * GTA-style 2D radar minimap showing the exact trapezoidal footprint of
 * 19 Carrer St Francesc, stairwell, rooftop terrace / street, and player arrow.
 */
export class RadarMinimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  draw(pos, yaw, floor, discoveredSet) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = 13.5; // pixels per meter

    ctx.clearRect(0, 0, w, h);

    // Dark radar backing
    ctx.fillStyle = '#0d1520';
    ctx.fillRect(0, 0, w, h);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let g = -6; g <= 6; g++) {
      const gx = cx + g * scale;
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
      const gy = cy + g * scale;
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }

    // Center world around player smoothly
    const toSX = (wx) => cx + (wx - pos.x) * scale;
    const toSY = (wz) => cy - (wz - pos.z) * scale; // +Z (North street) points UP on screen? Wait: in our Three.js +Z is North (street), so screen Y decreases for +Z -> North is UP!

    ctx.save();

    // Street (z in [0, 6])
    ctx.fillStyle = floor === 0 ? '#2b323d' : '#1b222c';
    ctx.fillRect(toSX(-6.5), toSY(6.0), 13.0 * scale, 6.0 * scale);
    ctx.strokeStyle = '#6e7c91';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(toSX(-6.5), toSY(6.0), 13.0 * scale, 6.0 * scale);

    // Opposite garage highlight
    ctx.fillStyle = '#7e2a24';
    ctx.fillRect(toSX(-1.6), toSY(6.1), 3.2 * scale, 0.35 * scale);

    // Neighbor footprints
    ctx.fillStyle = '#28303b';
    ctx.fillRect(toSX(-6.0), toSY(0.0), 4.53 * scale, 7.5 * scale);
    ctx.fillStyle = floor === 3 ? '#2c3440' : '#3a3426';
    ctx.fillRect(toSX(1.47), toSY(0.0), 4.53 * scale, 7.5 * scale);

    // Main trapezoidal house footprint
    ctx.beginPath();
    ctx.moveTo(toSX(-1.22), toSY(-0.35));
    ctx.lineTo(toSX(1.22),  toSY(-0.35));
    ctx.lineTo(toSX(1.00),  toSY(-8.12));
    ctx.lineTo(toSX(-1.22), toSY(-8.12));
    ctx.closePath();
    ctx.fillStyle = floor === 3 ? '#3b4a5e' : '#7a6752';
    ctx.fill();
    ctx.strokeStyle = '#e8c47a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rooftop L-shaped terrace on floor 3
    if (floor === 3) {
      ctx.fillStyle = '#a85134';
      ctx.fillRect(toSX(0.55), toSY(0.0), 3.60 * scale, 4.06 * scale);
      ctx.strokeStyle = '#f2c166';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(toSX(0.55), toSY(0.0), 3.60 * scale, 4.06 * scale);
    }

    // Stairwell indicator
    ctx.fillStyle = 'rgba(255, 224, 130, 0.38)';
    ctx.fillRect(toSX(-0.65), toSY(-3.35), 1.80 * scale, 1.60 * scale);

    // Front green door bar
    ctx.fillStyle = '#25c24f';
    ctx.fillRect(toSX(-0.85), toSY(0.05), 1.70 * scale, 0.25 * scale);

    // Unvisited landmark blips
    const blips = [
      { id: 'front_door',  x: 0.0,  z: -0.25, f: 0 },
      { id: 'balcony_1f',  x: 0.55, z: -0.10, f: 1 },
      { id: 'attic_2f',    x: 0.0,  z: -6.20, f: 2 },
      { id: 'bulkhead_3f', x: -0.4, z: -2.50, f: 3 },
      { id: 'terrace_3f',  x: 2.30, z: -2.00, f: 3 },
    ];
    for (const b of blips) {
      if (discoveredSet.has(b.id)) continue;
      ctx.beginPath();
      ctx.arc(toSX(b.x), toSY(b.z), b.f === floor ? 4 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = b.f === floor ? '#ffd24d' : 'rgba(255,210,77,0.45)';
      ctx.fill();
    }

    ctx.restore();

    // Player arrow at center
    ctx.save();
    ctx.translate(cx, cy);
    // In our world, yaw=0 faces -Z (into house, DOWN on screen -> rotate PI)
    ctx.rotate(yaw + Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0a0e14';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Floor pill inside radar
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(6, h - 22, 46, 16);
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 10px system-ui, sans-serif';
    const flLabels = ['RDC', '1F', '2F', 'ROOF'];
    ctx.fillText(flLabels[floor] || 'RDC', 12, h - 10);

    // North badge at top
    ctx.fillStyle = '#0a0e14';
    ctx.beginPath();
    ctx.arc(cx, 12, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 15);
    ctx.textAlign = 'left';
  }
}

// Small text labels / speech bubbles that float above a character (CanvasTexture sprite, drawn on top, never lit).
import * as THREE from 'three';

function wrap(g, text, maxW) {
  const words = String(text).split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}

/** @returns {THREE.Sprite} sprite whose scale is in metres; call disposeTag() when done */
export function makeTag(text, { color = '#ffffff', border = null, width = 2.4, font = 26, maxLines = 3 } = {}) {
  const W = 512, c = document.createElement('canvas'); c.width = W; c.height = 192; const g = c.getContext('2d');
  g.font = `600 ${font}px system-ui, sans-serif`; const lines = wrap(g, text, W - 70).slice(0, maxLines);
  const lh = Math.round(font * 1.25), h = 26 + lines.length * lh, x0 = 14, y0 = 192 - h - 12, w0 = W - 28, r = 16;
  g.fillStyle = 'rgba(10,16,24,0.84)'; if (border) { g.strokeStyle = border; g.lineWidth = 3; }
  g.beginPath(); g.moveTo(x0 + r, y0); g.arcTo(x0 + w0, y0, x0 + w0, y0 + h, r); g.arcTo(x0 + w0, y0 + h, x0, y0 + h, r); g.arcTo(x0, y0 + h, x0, y0, r); g.arcTo(x0, y0, x0 + w0, y0, r); g.closePath(); g.fill(); if (border) g.stroke();
  g.fillStyle = color; g.textBaseline = 'top'; lines.forEach((l, i) => g.fillText(l, x0 + 18, y0 + 13 + i * lh));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); s.scale.set(width, width * 192 / W, 1); s.renderOrder = 999; s.userData.tag = true;
  keepReadable(s);
  return s;
}
/** Keeps a floating sprite readable: shrinks it when the camera is closer than 5 m, grows it (up to 2.2x) beyond 35 m.
 *  Call after the sprite's base scale is set. */
export function keepReadable(sprite) {
  const bw = sprite.scale.x, bh = sprite.scale.y, p = new THREE.Vector3();
  sprite.onBeforeRender = function (_r, _s, camera) {
    this.getWorldPosition(p); const d = p.distanceTo(camera.position);
    const k = d < 5 ? Math.max(0.25, d / 5) : d > 35 ? Math.min(2.2, d / 35) : 1;
    if (Math.abs(this.scale.x - bw * k) > 1e-4) { this.scale.set(bw * k, bh * k, 1); this.updateMatrixWorld(true); }
  };
  return sprite;
}
export function disposeTag(s) { if (!s) return; if (s.parent) s.parent.remove(s); if (s.material) { if (s.material.map) s.material.map.dispose(); s.material.dispose(); } }

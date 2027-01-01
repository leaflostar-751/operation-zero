// Things lying in the world that the hero (or a partner) picks up by walking close: antidote sample vials, supply crates, and
// mission beacons (a tall light beam). Cheap: one small mesh + one additive beam each, at most MAX at the same time.
import * as THREE from 'three';
import { makeTag, disposeTag } from '../ui/Tag3D.js';

const MAX = 36;
const beamGeo = new THREE.CylinderGeometry(0.22, 0.22, 1, 10, 1, true);
const vialGeo = new THREE.CapsuleGeometry(0.07, 0.2, 4, 8);
const crateGeo = new THREE.BoxGeometry(0.55, 0.42, 0.42);

export class WorldItems {
  constructor({ scene, physics, hero }) { this.scene = scene; this.physics = physics; this.hero = hero; this.items = []; this.t = 0; this._o = new THREE.Vector3(); this._d = new THREE.Vector3(0, -1, 0); }

  groundAt(x, z, fallback) { this._o.set(x, (fallback ?? 3) + 6, z); const h = this.physics && this.physics.ready ? this.physics.castRay(this._o, this._d, 24) : null; return h ? h.point.y : (fallback ?? 0); }

  /** @param {{kind:'vial'|'crate'|'beacon', x:number, z:number, label?:string, color?:number, ttl?:number, radius?:number, data?:any, onPickup?:Function, beamH?:number}} o */
  add(o) {
    // full: the oldest sample vial goes first; crates and beacons (the story needs them) are only dropped when nothing else is left
    while (this.items.length >= MAX) this.remove(this.items.find((i) => i.kind === 'vial') || this.items.find((i) => i.kind === 'crate') || this.items[0]);
    const color = o.color ?? (o.kind === 'vial' ? 0x55ff9a : o.kind === 'crate' ? 0xffc04a : 0x6ad0ff);
    const y = this.groundAt(o.x, o.z, this.hero.position.y);
    const g = new THREE.Group(); g.position.set(o.x, y, o.z);
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4, metalness: 0.1 });
    let body = null;
    if (o.kind === 'vial') { body = new THREE.Mesh(vialGeo, mat); body.position.y = 0.55; }
    else if (o.kind === 'crate') { body = new THREE.Mesh(crateGeo, mat); body.position.y = 0.36; }
    if (body) g.add(body);
    const beamH = o.beamH ?? (o.kind === 'beacon' ? 70 : o.kind === 'crate' ? 22 : 3.2);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o.kind === 'vial' ? 0.3 : 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    const bw = o.kind === 'beacon' ? 2.2 : o.kind === 'vial' ? 0.35 : 1; beam.scale.set(bw, beamH, bw); beam.position.y = beamH / 2; g.add(beam);
    let tag = null; if (o.label) { tag = makeTag(o.label, { color: '#ffffff', border: '#' + color.toString(16).padStart(6, '0'), width: 2.0, font: 24, maxLines: 2 }); tag.position.y = (o.kind === 'beacon' ? 3.2 : 1.45); g.add(tag); }
    this.scene.add(g);
    const it = { kind: o.kind, x: o.x, z: o.z, y, group: g, body, beam, tag, mat, ttl: o.ttl ?? Infinity, radius: o.radius ?? (o.kind === 'beacon' ? 5 : 1.7), data: o.data, onPickup: o.onPickup, label: o.label, age: 0 };
    this.items.push(it); return it;
  }

  remove(it) {
    const i = this.items.indexOf(it); if (i < 0) return; this.items.splice(i, 1);
    this.scene.remove(it.group); disposeTag(it.tag); it.mat.dispose(); it.beam.material.dispose();
  }

  clear(kind) { for (const it of [...this.items]) if (!kind || it.kind === kind) this.remove(it); }

  /** @param {{who:string,pos:THREE.Vector3}[]} pickers */
  update(dt, pickers) {
    this.t += dt;
    for (const it of [...this.items]) {
      it.age += dt;
      if (it.body) { it.body.rotation.y += dt * 1.6; it.body.position.y = (it.kind === 'vial' ? 0.55 : 0.36) + Math.sin(this.t * 2.4 + it.x) * 0.06; }
      if (it.age > it.ttl) { this.remove(it); continue; }
      if (it.ttl - it.age < 8) it.group.visible = Math.floor(this.t * 6) % 2 === 0;   // about to vanish: blink
      if (!it.onPickup) continue;
      for (const p of pickers) {
        if (it.kind === 'beacon' && p.who !== 'hero') continue;
        if (Math.hypot(p.pos.x - it.x, p.pos.z - it.z) <= it.radius && Math.abs(p.pos.y - it.y) < 3.5) { const keep = it.onPickup(p.who, it); if (keep !== true) this.remove(it); break; }
      }
    }
  }
}

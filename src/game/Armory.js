// The ARMORY: a small shop building near the spawn. Standing at its counter and pressing E (USE on a phone) opens the gun shop.
import * as THREE from 'three';
import { makeTag } from '../ui/Tag3D.js';

export class Armory {
  constructor({ scene, physics, hero, items, story, getCity, spawn }) {
    Object.assign(this, { scene, physics, hero, items, story, getCity, spawn });
    this.shop = null;       // the GunShop UI, set by main.js
    this.pos = null;        // { x, y, z, yaw, doorX, doorZ }
    this.prompt = '';
    this.group = null;
  }
  city() { return this.getCity ? this.getCity() : null; }

  place() {
    if (this.pos) return;
    const city = this.city(); if (!city) return;
    const cx = this.spawn ? this.spawn.x : 0, cz = this.spawn ? this.spawn.z : 4;
    const lab = this.story && this.story.lab;
    for (let r = 14; r <= 46; r += 4) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + r * 0.55 + 1.2, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      if (lab && Math.hypot(x - lab.x, z - lab.z) < 22) continue;
      if (city.hitsBuilding && city.hitsBuilding(x, z)) continue;
      if (city.canalClearance && city.canalClearance(x, z) < 8) continue;
      if (city.blockersNear && city.blockersNear(x, z, 7).length) continue;
      if (city.roadClearance && city.roadClearance(x, z) < 6) continue;
      this.build(x, z, Math.atan2(cx - x, cz - z)); return;
    }
    this.build(cx - 14, cz - 10, 0);
  }

  build(x, z, yaw) {
    const y = this.items.groundAt(x, z, this.hero.position.y);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw;
    const wall = new THREE.MeshStandardMaterial({ color: 0x59634a, roughness: 0.85 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.7 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xd98a2b, roughness: 0.6 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x1d3342, roughness: 0.1, metalness: 0.3, emissive: 0x0a2233, emissiveIntensity: 0.5 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.7 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.8 });
    const box = (w, h, d, m, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
    box(6.0, 2.7, 4.0, wall, 0, 1.35, 0);                // main block
    box(6.5, 0.25, 4.5, roof, 0, 2.82, 0);               // roof
    box(6.5, 0.12, 0.3, trim, 0, 2.62, 2.3);             // orange awning edge
    box(4.4, 0.12, 1.4, trim, 0, 2.5, 2.7);              // awning
    box(0.12, 2.3, 0.12, metal, -2.0, 1.15, 3.3); box(0.12, 2.3, 0.12, metal, 2.0, 1.15, 3.3);   // awning posts
    box(1.0, 2.0, 0.08, glass, -1.6, 1.15, 2.02);        // door glass
    box(2.4, 1.0, 0.08, glass, 1.3, 1.5, 2.02);          // shop window
    box(2.6, 0.9, 0.7, wood, 1.3, 0.45, 2.45);           // counter in front of the window
    box(0.12, 2.6, 0.12, roof, -2.7, 4.1, -1.5);         // antenna
    box(0.45, 0.45, 0.45, new THREE.MeshStandardMaterial({ color: 0xffa03a, emissive: 0xff8a1a, emissiveIntensity: 1.6 }), -2.7, 5.5, -1.5);
    // a rack of little gun silhouettes on the roof sign
    for (let i = 0; i < 5; i++) box(0.08, 0.9 - (i % 2) * 0.25, 0.08, metal, -0.8 + i * 0.4, 3.4, 2.1);
    const tag = makeTag('ARMORY', { color: '#ffd9a0', border: '#ffa03a', width: 2.2, font: 34, maxLines: 1 }); tag.position.set(0, 4.5, 0); g.add(tag);
    this.scene.add(g); this.group = g;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // the counter is on the +Z (front) side of the building; stand there
    this.pos = { x, y, z, yaw, doorX: x + s * 3.2, doorZ: z + c * 3.2 };
    if (this.physics && this.physics.createFixedBox) this.physics.createFixedBox(x, y + 1.4, z, 3.1, 1.4, 2.1, new THREE.Euler(0, yaw, 0));
    this.beacon = this.items.add({ kind: 'beacon', x, z, beamH: 60, color: 0xffa03a });
  }

  dist(p) { return this.pos ? Math.hypot(p.x - this.pos.doorX, p.z - this.pos.doorZ) : 1e9; }
  near() { return this.pos && this.dist(this.hero.position) < 5.5; }

  /** E / USE pressed: true when it opened the shop (so the press is used up) */
  interact() {
    if (!this.near() || !this.shop) return false;
    this.shop.show(); return true;
  }

  update() {
    if (!this.pos) this.place();
    this.prompt = this.near() && this.shop && !this.shop.open ? 'E: ARMORY – bandooken, attachments, goli' : '';
  }
}

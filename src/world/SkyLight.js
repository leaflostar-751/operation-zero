// Real-sky ambient light (image-based lighting) that follows the game clock.
// Five CC0 Poly Haven HDRIs (public/assets/hdri/ibl/*.exr, ~0.7 MB in total) are blended on the GPU for the current hour,
// turned into a PMREM and used as scene.environment. Only ambient light and reflections come from them: the visible sky is the
// weather system's own sky layer, and the sun/moon are still the directional light (the bright sun disc inside each HDRI is clipped,
// otherwise the sun would light the scene twice). Each HDRI is turned so its own sun sits in the game's sun direction.
// If any file is missing, init() returns false and the game keeps its old procedural environment.
import * as THREE from 'three';
import { assetUrl } from '../utils/assetUrl.js';

// hour -> which HDRI is at full strength (linear blend between neighbours); sun is at the horizon at 6:00 and 18:00
const KEYS = [[0, 'night'], [4.8, 'night'], [6.0, 'sunrise'], [8.0, 'park'], [12.0, 'sky'], [16.0, 'park'], [18.0, 'sunset'], [19.6, 'night'], [24, 'night']];
const FILES = ['night', 'sunrise', 'park', 'sky', 'sunset'];
const CLIP = 6.0;            // max radiance kept (sun disc removed)
const REFRESH_HOURS = 0.25;  // re-blend every 12.5 s of real time (1 game hour = 50 s)

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
uniform sampler2D tA; uniform sampler2D tB; uniform float t; uniform float offA; uniform float offB; uniform float gainA; uniform float gainB;
varying vec2 vUv;
void main(){
  vec3 a = min(texture2D(tA, vec2(vUv.x + offA, vUv.y)).rgb, vec3(${CLIP.toFixed(1)})) * gainA;
  vec3 b = min(texture2D(tB, vec2(vUv.x + offB, vUv.y)).rgb, vec3(${CLIP.toFixed(1)})) * gainB;
  gl_FragColor = vec4(mix(a, b, t), 1.0);
}`;

const azimuthU = (d) => Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5; // same mapping three.js uses for equirectangular maps

export class SkyLight {
  constructor(renderer, scene, assetLoader) {
    this.renderer = renderer; this.scene = scene; this.loader = assetLoader;
    this.maps = {}; this.sunU = {};
    this.envRT = null; this.ready = false; this._lastHour = -99; this._lastKey = '';
    this.gain = { night: 1, sunrise: 1, park: 1, sky: 1, sunset: 1 };
  }

  async init(hour = 10, sunDir = new THREE.Vector3(0, 1, 0.5)) {
    try {
      for (const n of FILES) {
        const tex = await this.loader.exrLoader.loadAsync(assetUrl(`/assets/hdri/ibl/${n}.exr`));
        tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
        this.maps[n] = tex;
        this.sunU[n] = n === 'night' ? null : this._brightestU(tex);
      }
    } catch (e) { console.warn('[SkyLight] not available, keeping the procedural environment', e && e.message); this.dispose(); return false; }
    const W = 1024, H = 512;
    this.blendRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
    this.blendRT.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.blendRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: { tA: { value: null }, tB: { value: null }, t: { value: 0 }, offA: { value: 0 }, offB: { value: 0 }, gainA: { value: 1 }, gainB: { value: 1 } } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene(); this.qScene.add(this.quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.pmrem = new THREE.PMREMGenerator(this.renderer); this.pmrem.compileEquirectangularShader();
    this.ready = true;
    this.update(hour, sunDir, true);
    return true;
  }

  /** u (0..1) of the brightest pixel = where the HDRI's own sun is */
  _brightestU(tex) {
    const { data, width, height } = tex.image; const stride = data.length / (width * height);
    const f = THREE.DataUtils.fromHalfFloat; const half = data instanceof Uint16Array;
    let best = -1, bi = 0;
    for (let i = 0; i < width * height; i++) { const g = half ? f(data[i * stride + 1]) : data[i * stride + 1]; if (g > best) { best = g; bi = i; } }
    return ((bi % width) + 0.5) / width;
  }

  _blendFor(hour) {
    let i = 0; while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
    const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1]; const t = h1 > h0 ? Math.min(1, Math.max(0, (hour - h0) / (h1 - h0))) : 0;
    return { a, b, t: t * t * (3 - 2 * t) };
  }

  /** hour 0..24; sunDir = direction toward the sun (world). Cheap when nothing changed enough. */
  update(hour, sunDir, force = false) {
    if (!this.ready) return;
    const moved = Math.min(Math.abs(hour - this._lastHour), 24 - Math.abs(hour - this._lastHour));
    if (!force && moved < REFRESH_HOURS) return;
    this._lastHour = hour;
    const { a, b, t } = this._blendFor(((hour % 24) + 24) % 24);
    const uG = azimuthU(sunDir);
    const u = this.mat.uniforms;
    u.tA.value = this.maps[a]; u.tB.value = this.maps[b]; u.t.value = t; u.gainA.value = this.gain[a]; u.gainB.value = this.gain[b];
    u.offA.value = this.sunU[a] == null ? 0 : this.sunU[a] - uG; u.offB.value = this.sunU[b] == null ? 0 : this.sunU[b] - uG;
    const r = this.renderer; const prevRT = r.getRenderTarget(); const prevAuto = r.autoClear; const prevXr = r.xr.enabled; const prevShadow = r.shadowMap.autoUpdate;
    r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.autoClear = true;
    r.setRenderTarget(this.blendRT); r.render(this.qScene, this.qCam);
    this.envRT = this.pmrem.fromEquirectangular(this.blendRT.texture, this.envRT);
    r.setRenderTarget(prevRT); r.autoClear = prevAuto; r.xr.enabled = prevXr; r.shadowMap.autoUpdate = prevShadow;
    this.scene.environment = this.envRT.texture;
  }

  get texture() { return this.envRT ? this.envRT.texture : null; }

  dispose() {
    for (const k of Object.keys(this.maps)) this.maps[k].dispose();
    this.maps = {}; this.ready = false;
    this.blendRT?.dispose(); this.envRT?.dispose(); this.pmrem?.dispose(); this.mat?.dispose(); this.quad?.geometry.dispose();
  }
}

// Check viewer for any .glb made by the generators (roads, later cars/houses).
//   /tools/oz-catalogue/glb.html?src=/__tex/crest.glb&cam=x,y,z&at=x,y,z&fov=40&w=1600&h=900
//   top=1&span=120  -> orthographic top-down of `at` with the given width in metres
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const Q = new URLSearchParams(location.search);
const v3 = (s, d) => (s ? s.split(',').map(Number) : d);
const W = +(Q.get('w') || 1600), H = +(Q.get('h') || 900);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25; renderer.shadowMap.enabled = false;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xa9c3d8);
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5f45, 1.2));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(-60, 90, 40); scene.add(sun);
const at = v3(Q.get('at'), [0, 0, 0]);
// ground below the roads so gaps show up as earth colour
const gnd = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: 0x7f9a52, roughness: 1 }));
gnd.rotation.x = -Math.PI / 2; gnd.position.y = -0.02; scene.add(gnd);
const gltf = await new GLTFLoader().loadAsync(Q.get('src'));
scene.add(gltf.scene);
let tris = 0, meshes = 0; gltf.scene.traverse((o) => { if (o.isMesh) { meshes++; tris += o.geometry.index.count / 3; } });
let cam;
if (Q.get('top')) {
  const span = +(Q.get('span') || 120); cam = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2 * H / W, -span / 2 * H / W, 1, 3000);
  cam.position.set(at[0], 600, at[2]); cam.up.set(0, 0, -1); cam.lookAt(at[0], 0, at[2]);
} else {
  cam = new THREE.PerspectiveCamera(+(Q.get('fov') || 45), W / H, 0.1, 4000);
  const p = v3(Q.get('cam'), [at[0] + 20, at[1] + 8, at[2] + 20]); cam.position.set(...p); cam.lookAt(...at);
}
sun.target.position.set(...at); scene.add(sun.target);
renderer.render(scene, cam); renderer.render(scene, cam);
window.__info = { meshes, tris }; window.__done = true;

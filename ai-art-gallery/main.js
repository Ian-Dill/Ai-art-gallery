import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PROMPTS, TITLE, CONCEPT, GALLERIES, WORKS, REFLECTIONS } from './data.js?v=5';

// ---------------------------------------------------------------- quality tier
const params = new URLSearchParams(location.search);
function detectQuality() {
  const q = params.get('quality');
  if (q === 'low' || q === 'high') return q;
  try {
    const c = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const ext = c && c.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    if (/swiftshader|llvmpipe|software/i.test(r)) return 'low';
  } catch (e) { /* ignore */ }
  return 'high';
}
const QUALITY = detectQuality();
const low = QUALITY === 'low';

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
renderer.setPixelRatio(low ? 0.6 : Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Neutral tone mapping keeps the artworks' colours faithful (ACES shifts hues of the paintings).
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = !low;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0706);
scene.fog = new THREE.Fog(0x0a0706, 30, 105);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.15, 120);
camera.position.set(0, 3.6, 5.6);

let composer = null;
if (!low) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.38, 0.55, 0.93));
  composer.addPass(new OutputPass());
}

// ---------------------------------------------------------------- loading
const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const barFill = document.getElementById('bar-fill');
const enterBtn = document.getElementById('enter');
manager.onProgress = (_u, done, total) => { barFill.style.width = `${(done / total) * 100}%`; };
function readyToEnter() {
  barFill.style.width = '100%';
  enterBtn.disabled = false;
  enterBtn.textContent = 'Enter the Exhibition';
}
manager.onLoad = readyToEnter;
manager.onError = () => readyToEnter();
// Fallback: if the LoadingManager never signals (e.g. all textures procedural / cached),
// enable entry anyway once the scene build has run.
setTimeout(() => { if (enterBtn.disabled) readyToEnter(); }, 6000);

// ---------------------------------------------------------------- procedural textures
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Parquet: 1024px = 2 m.  Returns {map, rough, bump}
function makeParquet() {
  const R = rand(7);
  const planks = [];
  const rows = 8, rh = 1024 / rows;
  for (let r = 0; r < rows; r++) {
    let x = -R() * 300;
    while (x < 1024) {
      const len = 240 + R() * 260;
      planks.push({ x, y: r * rh, w: len, h: rh, tone: R(), seed: Math.floor(R() * 1e6) });
      x += len;
    }
  }
  const drawWood = (g, mode) => {
    g.fillStyle = mode === 'color' ? '#3b2416' : (mode === 'rough' ? '#555' : '#808080');
    g.fillRect(0, 0, 1024, 1024);
    for (const p of planks) {
      const pr = rand(p.seed);
      for (const off of [0, 1024, -1024]) {
        const x = p.x + off;
        if (x > 1024 || x + p.w < 0) continue;
        if (mode === 'color') {
          const l = 18 + p.tone * 12, s = 45 + p.tone * 15;
          g.fillStyle = `hsl(${22 + p.tone * 8}, ${s}%, ${l}%)`;
        } else if (mode === 'rough') {
          g.fillStyle = `rgb(${70 + p.tone * 40},${70 + p.tone * 40},${70 + p.tone * 40})`;
        } else g.fillStyle = '#9a9a9a';
        g.fillRect(x, p.y, p.w, p.h);
        // grain
        const lines = 22;
        for (let i = 0; i < lines; i++) {
          const yy = p.y + (i + pr()) * (p.h / lines);
          g.beginPath();
          g.moveTo(x, yy);
          const amp = 1 + pr() * 3, freq = 0.004 + pr() * 0.01, ph = pr() * 10;
          for (let xx = 0; xx <= p.w; xx += 16) g.lineTo(x + xx, yy + Math.sin(xx * freq + ph) * amp);
          if (mode === 'color') g.strokeStyle = `rgba(${pr() < .5 ? '20,10,5' : '120,80,50'},${0.10 + pr() * 0.18})`;
          else if (mode === 'rough') g.strokeStyle = `rgba(255,255,255,${0.05 + pr() * 0.08})`;
          else g.strokeStyle = `rgba(0,0,0,${0.06 + pr() * 0.08})`;
          g.lineWidth = 1 + pr() * 1.5;
          g.stroke();
        }
        // seams
        g.fillStyle = mode === 'bump' ? '#2a2a2a' : (mode === 'rough' ? '#aaa' : 'rgba(10,5,3,0.85)');
        g.fillRect(x, p.y, p.w, 2);
        g.fillRect(x, p.y, 2, p.h);
      }
    }
  };
  const map = canvasTex(1024, 1024, (g) => drawWood(g, 'color'));
  const rough = canvasTex(1024, 1024, (g) => drawWood(g, 'rough'), false);
  const bump = canvasTex(1024, 1024, (g) => drawWood(g, 'bump'), false);
  for (const t of [map, rough, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 48); }
  return { map, rough, bump };
}

function makePlaster(base) {
  const R = rand(3);
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const a = R() * 0.05;
      g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,220,200,${a * 0.6})`;
      const s = 1 + R() * 3;
      g.fillRect(R() * w, R() * h, s, s);
    }
    for (let i = 0; i < 40; i++) {
      const gr = g.createRadialGradient(R() * w, R() * h, 0, R() * w, R() * h, 60 + R() * 120);
      gr.addColorStop(0, `rgba(0,0,0,${R() * 0.05})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function setSpaced(g, px) { if ('letterSpacing' in g) g.letterSpacing = `${px}px`; }
function goldFill(g, y0, y1) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, '#f6dc9b'); gr.addColorStop(0.5, '#c9a053'); gr.addColorStop(1, '#8e6a2c');
  return gr;
}
// Gilded lettering applied straight onto the wall (transparent background).
function letteringTexture(w, h, items) {
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const it of items) {
      g.font = it.font; setSpaced(g, it.spacing || 0);
      g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
      g.fillStyle = it.color || goldFill(g, it.y - it.size / 2, it.y + it.size / 2);
      g.fillText(it.text, w / 2 + (it.spacing || 0) / 2, it.y);
      if (it.rule) { g.shadowBlur = 0; g.fillStyle = '#b8975a'; g.fillRect(w / 2 - it.rule / 2, it.y + it.size * 0.75, it.rule, 3); }
    }
  });
}

// ---------------------------------------------------------------- materials
const parquet = makeParquet();
const floorMat = new THREE.MeshStandardMaterial({ map: parquet.map, roughnessMap: parquet.rough, roughness: 0.55, bumpMap: parquet.bump, bumpScale: 0.6, metalness: 0, envMapIntensity: 1.4 });
const wallTex = makePlaster('#5e1f26');
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, metalness: 0 });
const wainTex = makePlaster('#2a1013');
const wainMat = new THREE.MeshStandardMaterial({ map: wainTex, roughness: 0.6, metalness: 0 });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 0.9, roughness: 0.32, envMapIntensity: 2.2 });
const darkGoldMat = new THREE.MeshStandardMaterial({ color: 0x7a5a26, metalness: 0.85, roughness: 0.45, envMapIntensity: 2 });
const ceilMat = new THREE.MeshStandardMaterial({ color: 0x161112, roughness: 0.9 });
const blackMetal = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0.6, roughness: 0.45 });
const matboardMat = new THREE.MeshStandardMaterial({ color: 0xece4d4, roughness: 0.95 });
const marbleTex = canvasTex(512, 512, (g, w, h) => {
  const R = rand(11);
  g.fillStyle = '#e9e4dc'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    g.beginPath(); let x = R() * w, y = 0; g.moveTo(x, y);
    while (y < h) { x += (R() - 0.5) * 40; y += 20 + R() * 30; g.lineTo(x, y); }
    g.strokeStyle = `rgba(110,100,95,${0.08 + R() * 0.2})`; g.lineWidth = 0.6 + R() * 2.2; g.stroke();
  }
});
const marbleMat = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.28, metalness: 0, envMapIntensity: 1.2 });
const velvetMat = new THREE.MeshPhysicalMaterial({ color: 0x6e0b16, roughness: 0.85, sheen: 1, sheenColor: new THREE.Color(0xff5a6a), sheenRoughness: 0.4 });
const benchWood = new THREE.MeshStandardMaterial({ map: parquet.map.clone(), roughness: 0.45 });
benchWood.map.repeat.set(1, 0.3);

function box(w, h, d, mat, x, y, z, cast = true, receive = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive;
  scene.add(m); return m;
}

// ---------------------------------------------------------------- architecture
const HALL = { x: 5, h: 6, zFront: 6, zBack: -90 };
const LEN = HALL.zFront - HALL.zBack, ZMID = (HALL.zFront + HALL.zBack) / 2;
{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, LEN), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, ZMID); floor.receiveShadow = true; scene.add(floor);
  // plaster walls: texture 1 tile = 2.5 m
  const wt = wallTex; wt.repeat.set(LEN / 2.5, HALL.h / 2.5);
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(LEN, HALL.h), wallMat);
    wall.rotation.y = -s * Math.PI / 2; wall.position.set(s * HALL.x, HALL.h / 2, ZMID); wall.receiveShadow = true; scene.add(wall);
    // wainscot, chair rail, skirting, crown
    box(0.06, 1.05, LEN, wainMat, s * (HALL.x - 0.03), 0.525, ZMID, false);
    box(0.09, 0.06, LEN, goldMat, s * (HALL.x - 0.05), 1.06, ZMID, false);
    box(0.1, 0.16, LEN, blackMetal, s * (HALL.x - 0.05), 0.08, ZMID, false);
    box(0.22, 0.18, LEN, darkGoldMat, s * (HALL.x - 0.1), HALL.h - 0.09, ZMID, false, false);
  }
  wainTex.repeat.set(LEN / 2.5, 0.4);
  for (const z of [HALL.zFront, HALL.zBack]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(10, HALL.h), wallMat);
    w.position.set(0, HALL.h / 2, z); if (z > 0) w.rotation.y = Math.PI; w.receiveShadow = true; scene.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(10, LEN), ceilMat);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, HALL.h, ZMID); scene.add(ceil);
  // skylight strips (bloom accent) + coffers
  const skyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.0, 0.82) });
  for (let z = 2; z > HALL.zBack + 2; z -= 5) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), skyMat);
    s.rotation.x = Math.PI / 2; s.position.set(0, HALL.h - 0.02, z); scene.add(s);
    box(2.0, 0.12, 3.6, darkGoldMat, 0, HALL.h - 0.06, z, false, false).material = blackMetal;
  }
  // end wall: a glowing doorway "to be continued"
  box(3.2, 4.4, 0.3, goldMat, 0, 2.2, HALL.zBack + 0.15, false);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 4.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.82, 0.55) }));
  glow.position.set(0, 2.05, HALL.zBack + 0.31); scene.add(glow);
}

// Partitions with doorways between galleries + gilded room titles
const DOORS = [-11, -21, -31, -41];
DOORS.forEach((z, i) => {
  const g = GALLERIES[i];
  const t = 0.5, open = 2.6;
  for (const s of [-1, 1]) {
    box(HALL.x - open, HALL.h, t, wallMat, s * (open + (HALL.x - open) / 2), HALL.h / 2, z);
    box(0.14, 4.5, t + 0.08, goldMat, s * (open + 0.07), 2.25, z, false);
    box(HALL.x - open, 1.05, t + 0.04, wainMat, s * (open + (HALL.x - open) / 2), 0.525, z, false);
  }
  box(open * 2, HALL.h - 4.4, t, wallMat, 0, 4.4 + (HALL.h - 4.4) / 2, z);
  box(open * 2 + 0.28, 0.14, t + 0.08, goldMat, 0, 4.45, z, false);
  const tex = letteringTexture(2048, 320, [
    { text: `GALLERY ${g.numeral}`, font: '500 64px Jost', size: 64, y: 95, spacing: 26 },
    { text: g.name.toUpperCase(), font: '600 128px Cormorant', size: 128, y: 220, spacing: 14 },
  ]);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.72), new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.6, roughness: 0.35, envMapIntensity: 2 }));
  sign.position.set(0, 5.18, z + t / 2 + 0.01); scene.add(sign);
});

// ---------------------------------------------------------------- lighting
scene.add(new THREE.HemisphereLight(0xffe7cc, 0x2a1210, 0.55));
const key = new THREE.DirectionalLight(0xfff0dc, 0.9);
key.castShadow = !low;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 30 });
key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
scene.add(key, key.target);
const focus = new THREE.Vector3(0, 1, -4), focusGoal = focus.clone();

// spotlight + light beam for a target
const beamMatProto = new THREE.ShaderMaterial({
  uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(1, 0.85, 0.6) } },
  vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV; uniform float uH;
    void main(){ vH = position.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying float vH; varying vec3 vN; varying vec3 vV; uniform float uOpacity; uniform vec3 uColor;
    void main(){ float along = clamp(vH*0.5+0.5, 0.0, 1.0); float edge = pow(abs(dot(vN, vV)), 2.0);
      gl_FragColor = vec4(uColor, uOpacity * pow(along, 1.6) * edge); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
});
const lit = []; // {spot, beam, idle, active, level, paintMat}
function addSpot(from, to, angle, active, idle) {
  const spot = new THREE.SpotLight(0xffe2b8, idle, 0, angle, 0.55, 2);
  spot.position.copy(from); spot.target.position.copy(to);
  scene.add(spot, spot.target);
  // fixture
  const dir = to.clone().sub(from).normalize();
  const fix = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.32, 20), blackMetal);
  fix.position.copy(from); fix.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir); scene.add(fix);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, HALL.h - from.y, 8), blackMetal);
  rod.position.set(from.x, (HALL.h + from.y) / 2, from.z); scene.add(rod);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.4) }));
  lens.position.copy(from).addScaledVector(dir, 0.165); lens.lookAt(to); scene.add(lens);
  // beam (unit cone, apex at +y)
  const L = from.distanceTo(to);
  const geo = new THREE.ConeGeometry(Math.tan(angle * 0.85) * L, L, 40, 1, true);
  const beam = new THREE.Mesh(geo, beamMatProto.clone());
  beam.position.copy(from).add(to).multiplyScalar(0.5);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize());
  beam.renderOrder = 5; scene.add(beam);
  const entry = { spot, beam, lens, idle, active, level: 0 };
  lit.push(entry); return entry;
}

// ---------------------------------------------------------------- props
function stanchions(wallX, n, z, span) {
  const x = wallX + n * 1.3;
  const posts = [z - span / 2, z, z + span / 2];
  for (const pz of posts) {
    box(0.07, 0.95, 0.07, goldMat, x, 0.5, pz).geometry = new THREE.CylinderGeometry(0.035, 0.035, 0.95, 16);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.04, 28), goldMat);
    base.position.set(x, 0.02, pz); base.castShadow = true; scene.add(base);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), goldMat);
    top.position.set(x, 0.99, pz); top.castShadow = true; scene.add(top);
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const a = new THREE.Vector3(x, 0.92, posts[i]), b = new THREE.Vector3(x, 0.92, posts[i + 1]);
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.y = 0.55;
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 32, 0.024, 10), velvetMat);
    rope.castShadow = true; scene.add(rope);
  }
}
function bench(x, z, rotY = 0) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.7), benchWood); top.position.y = 0.46;
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, 0.62), velvetMat); cushion.position.y = 0.535;
  g.add(top, cushion);
  for (const sx of [-1.05, 1.05]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.6), blackMetal); leg.position.set(sx, 0.21, 0); g.add(leg);
  }
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);
}
bench(0, -16); bench(0, -26); bench(0, -36); bench(0, -52, 0); bench(0, -68, 0);

// ---------------------------------------------------------------- artworks
const paintings = []; // {mesh, mat, center, normal, W, H}
function labelTexture(w) {
  return canvasTex(512, 340, (g) => {
    g.fillStyle = '#efe8da'; g.fillRect(0, 0, 512, 340);
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.strokeRect(10, 10, 492, 320);
    g.fillStyle = '#1b1512'; g.textBaseline = 'top';
    g.font = '600 52px Cormorant'; g.fillText(w.model, 36, 40);
    g.font = 'italic 500 38px Cormorant'; g.fillStyle = '#3a2f28'; g.fillText(w.title.replace(/[\u201c\u201d]/g, ''), 36, 112);
    g.font = '400 24px Jost'; setSpaced(g, 3); g.fillStyle = '#6d5a48';
    g.fillText(w.part === 1 ? 'PROMPTED WORK' : 'OWN BELIEFS', 36, 190);
    g.fillText('AI-GENERATED IMAGE', 36, 228);
    g.fillStyle = '#b8975a'; g.fillRect(36, 280, 70, 3);
  });
}
function addPainting(w) {
  const n = -w.side; // wall normal (x component) pointing into the room
  const wallX = w.side * HALL.x;
  const tex = texLoader.load(w.img, (t) => {
    const a = t.image.width / t.image.height;
    let pw, ph;
    if (a < 1) { ph = 2.5; pw = ph * a; } else { pw = Math.min(3.1, 2.1 * a); ph = pw / a; }
    build(pw, ph);
  });
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.45, 0.45, 0.45) });
  const center = new THREE.Vector3(wallX + n * 0.1, 2.65, w.z);
  const p = { mesh: null, mat, center, normal: new THREE.Vector3(n, 0, 0), W: 3.6, H: 2.6, work: w };
  paintings.push(p);
  const fromLight = new THREE.Vector3(wallX + n * 2.1, 5.55, w.z);
  p.light = addSpot(fromLight, center.clone(), 0.36, 140, 26);

  function build(pw, ph) {
    const grp = new THREE.Group();
    const mb = 0.16, fw = 0.17, fd = 0.12;
    const W = pw + 2 * mb + 2 * fw, H = ph + 2 * mb + 2 * fw;
    p.W = W; p.H = H;
    const art = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat); art.position.z = 0.035; grp.add(art);
    const board = new THREE.Mesh(new THREE.BoxGeometry(pw + 2 * mb, ph + 2 * mb, 0.03), matboardMat); board.position.z = 0.012; grp.add(board);
    // frame: outer bars + inner fillet
    const bars = [[W, fw, 0, (H - fw) / 2], [W, fw, 0, -(H - fw) / 2], [fw, H - 2 * fw, -(W - fw) / 2, 0], [fw, H - 2 * fw, (W - fw) / 2, 0]];
    for (const [bw, bh, bx, by] of bars) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, fd), goldMat); b.position.set(bx, by, fd / 2 - 0.02); b.castShadow = true; grp.add(b);
    }
    const iw = pw + 2 * mb, ih = ph + 2 * mb, fi = 0.035;
    for (const [bw, bh, bx, by] of [[iw + fi * 2, fi, 0, ih / 2 + fi / 2], [iw + fi * 2, fi, 0, -ih / 2 - fi / 2], [fi, ih, -iw / 2 - fi / 2, 0], [fi, ih, iw / 2 + fi / 2, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, fd * 1.25), darkGoldMat); b.position.set(bx, by, fd * 0.6 - 0.02); grp.add(b);
    }
    grp.position.set(wallX + n * 0.02, 2.65, w.z);
    grp.rotation.y = n > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(grp);
    p.mesh = art; art.userData.painting = p;
    // wall label to the viewer's right
    const right = n > 0 ? -1 : 1; // screen-right along z
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.32), new THREE.MeshStandardMaterial({ map: labelTexture(w), roughness: 0.8 }));
    lbl.position.set(wallX + n * 0.015, 1.55, w.z + right * (W / 2 + 0.45)); lbl.rotation.y = grp.rotation.y; scene.add(lbl);
    stanchions(wallX, n, w.z, Math.max(W + 0.6, 3.0));
    if (state.ready) frameAll();
  }
}

// ---------------------------------------------------------------- intro exhibits (concept sculpture, prompt wall)
const sculpture = new THREE.Group();
const conceptCenter = new THREE.Vector3(-2.7, 1.55, -5);
{
  const ped = box(0.9, 1.1, 0.9, marbleMat, conceptCenter.x, 0.55, conceptCenter.z);
  box(1.04, 0.1, 1.04, darkGoldMat, conceptCenter.x, 0.05, conceptCenter.z);
  box(0.98, 0.05, 0.98, goldMat, conceptCenter.x, 1.12, conceptCenter.z);
  ped.castShadow = true;
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), new THREE.MeshStandardMaterial({ color: 0xd9b25e, metalness: 1, roughness: 0.25, wireframe: true, envMapIntensity: 3 }));
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 3), new THREE.MeshStandardMaterial({ color: 0x0b2030, emissive: new THREE.Color(0.35, 0.8, 1.2), emissiveIntensity: 1.6, roughness: 0.2 }));
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.008, 8, 96), goldMat);
  const ring2 = ring1.clone(); ring2.rotation.x = Math.PI / 2.6; ring1.rotation.y = Math.PI / 3;
  sculpture.add(shell, core, ring1, ring2);
  sculpture.position.set(conceptCenter.x, 1.65, conceptCenter.z);
  scene.add(sculpture);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.0, 0.92), new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, envMapIntensity: 2.5, depthWrite: false }));
  glass.position.set(conceptCenter.x, 1.65, conceptCenter.z); scene.add(glass);
  const cap = box(0.96, 0.03, 0.96, goldMat, conceptCenter.x, 2.165, conceptCenter.z);
  cap.castShadow = false;
  // gilded wall text behind
  const t = letteringTexture(2048, 520, [
    { text: 'INTRODUCTION', font: '500 70px Jost', size: 70, y: 110, spacing: 30 },
    { text: 'Concept', font: '600 250px Cormorant', size: 250, y: 300, rule: 220 },
  ]);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.92), new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.6, roughness: 0.35, envMapIntensity: 2 }));
  sign.position.set(-HALL.x + 0.02, 3.55, conceptCenter.z); sign.rotation.y = Math.PI / 2; scene.add(sign);
}
const conceptLight = addSpot(new THREE.Vector3(-1.3, 5.55, -4.2), conceptCenter.clone().add(new THREE.Vector3(-0.4, 0.4, 0)), 0.5, 110, 22);

const promptCenter = new THREE.Vector3(HALL.x - 0.03, 2.75, -6);
{
  const t = letteringTexture(2048, 1400, [
    { text: 'INTRODUCTION', font: '500 70px Jost', size: 70, y: 150, spacing: 30 },
    { text: 'The Prompts', font: '600 230px Cormorant', size: 230, y: 340, rule: 260 },
    { text: 'I', font: '600 220px Cormorant', size: 220, y: 760 },
    { text: 'Create', font: 'italic 500 90px Cormorant', size: 90, y: 930, color: '#e9dcc0' },
    { text: 'II', font: '600 220px Cormorant', size: 220, y: 760 },
    { text: 'III', font: '600 220px Cormorant', size: 220, y: 760 },
  ].slice(0, 2));
  // Roman numerals laid out manually on a second texture
  const t2 = canvasTex(2048, 700, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const cols = [[-640, 'I', 'Create'], [0, 'II', 'Explain'], [640, 'III', 'Believe']];
    for (const [dx, num, word] of cols) {
      g.font = '600 230px Cormorant'; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
      g.fillStyle = goldFill(g, 120, 350); g.fillText(num, 1024 + dx, 240);
      g.font = 'italic 500 96px Cormorant'; g.fillStyle = '#eadcbf'; g.fillText(word, 1024 + dx, 470);
    }
    g.shadowBlur = 0; g.fillStyle = '#b8975a';
    g.fillRect(1024 - 330, 120, 2, 420); g.fillRect(1024 + 330, 120, 2, 420);
  });
  const mk = (tex, w, h, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.5, roughness: 0.4, envMapIntensity: 2 }));
    m.position.set(promptCenter.x, y, promptCenter.z); m.rotation.y = -Math.PI / 2; scene.add(m);
  };
  mk(t, 4.2, 2.87, 2.95 + 0.6);
  mk(t2, 4.2, 1.44, 2.2);
}
const promptLight = addSpot(new THREE.Vector3(HALL.x - 2.1, 5.55, -6), promptCenter.clone(), 0.5, 120, 22);


// Curator's reflection panels: framed ivory cards on the partition wall that closes each gallery
const reflections = REFLECTIONS.map((r) => {
  const zWall = DOORS[r.gallery + 1] + 0.25 + 0.012;
  const center = new THREE.Vector3(-3.8, 2.38, zWall + 0.05);
  const W = 1.85, H = 2.3;
  const tex = canvasTex(1024, 1272, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#f3ecdf'); bg.addColorStop(1, '#e4d9c5');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a9863f'; g.lineWidth = 4; g.strokeRect(46, 46, w - 92, h - 92);
    g.lineWidth = 1.5; g.strokeRect(62, 62, w - 124, h - 124);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '500 28px Jost'; setSpaced(g, 7); g.fillStyle = '#8a6a2e';
    g.fillText(`GALLERY ${GALLERIES[r.gallery].numeral}  ·  CURATOR’S REFLECTION`, w / 2 + 6, 190);
    setSpaced(g, 0);
    g.font = '600 92px Cormorant'; g.fillStyle = '#2a1714'; g.fillText(r.model, w / 2, 300);
    g.fillStyle = '#a9863f'; g.fillRect(w / 2 - 110, 370, 220, 3);
    g.font = '600 260px Cormorant'; g.fillStyle = 'rgba(169,134,63,.35)'; g.fillText('“', w / 2, 540);
    g.font = 'italic 500 62px Cormorant'; g.fillStyle = '#3b2420';
    const words = r.quote.split(' '); const lines = []; let line = '';
    for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > w - 260) { lines.push(line); line = wd; } else line = t; }
    lines.push(line);
    const y0 = 700 - (lines.length - 1) * 40;
    lines.forEach((l, i) => g.fillText(l, w / 2, y0 + i * 80));
    g.font = '500 30px Jost'; setSpaced(g, 8); g.fillStyle = '#8a6a2e';
    g.fillText('IAN DILL', w / 2 + 4, h - 170); setSpaced(g, 0);
  });
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const frameD = 0.07;
  box(W + 0.16, H + 0.16, frameD, goldMat, center.x, center.y, zWall + frameD / 2, false);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  card.position.set(center.x, center.y, zWall + frameD + 0.002); scene.add(card);
  const c = new THREE.Vector3(center.x, center.y, zWall + frameD);
  const light = addSpot(new THREE.Vector3(-3.4, 5.55, zWall + 2.0), c.clone(), 0.42, 95, 16);
  return { ...r, center: c, normal: new THREE.Vector3(0, 0, 1), W, H, light };
});

WORKS.forEach(addPainting);

// ---------------------------------------------------------------- dust motes
let dust;
{
  const N = low ? 900 : 2600, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  const R = rand(5);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (R() - 0.5) * 9.6; pos[i * 3 + 1] = 0.2 + R() * 5.6; pos[i * 3 + 2] = HALL.zFront - R() * LEN; seed[i] = R() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: innerHeight * renderer.getPixelRatio() } },
    vertexShader: `attribute float seed; uniform float uTime; uniform float uScale; varying float vA;
      void main(){ vec3 p = position; p.x += sin(uTime*0.11 + seed)*0.35; p.y += sin(uTime*0.07 + seed*1.7)*0.4; p.z += cos(uTime*0.09 + seed)*0.35;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
        gl_PointSize = uScale * 0.012 / -mv.z; vA = 0.35 + 0.65*abs(sin(uTime*0.5 + seed)); vA *= smoothstep(40.0, 4.0, -mv.z); }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(1.0,0.86,0.62, vA*smoothstep(0.5,0.0,d)*0.55); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  dust = new THREE.Points(g, m); scene.add(dust);
}

// ---------------------------------------------------------------- slides
const SLIDES = [
  { kind: 'title', hud: 'Entrance' },
  { kind: 'concept', hud: 'Introduction · Concept', light: conceptLight },
  { kind: 'prompts', hud: 'Introduction · The Prompts', light: promptLight },
  ...WORKS.flatMap((w, i) => {
    const out = [{ kind: 'work', work: w, painting: paintings[i], light: paintings[i].light,
      hud: `Gallery ${GALLERIES[w.gallery].numeral} · ${w.model}` }];
    const next = WORKS[i + 1];
    const r = reflections.find((x) => x.gallery === w.gallery);
    if (r && (!next || next.gallery !== w.gallery)) out.push({ kind: 'reflection', refl: r, light: r.light,
      hud: `Gallery ${GALLERIES[w.gallery].numeral} · Curator's Reflection` });
    return out;
  }),
];
const state = { index: -1, zoom: false, ready: false, anim: null, kh: 1, kv: 1 };

const TAN = Math.tan(THREE.MathUtils.degToRad(22.5));
function framing(center, normal, W, H, zoom, maxD = 9.3) {
  const a = innerWidth / innerHeight, wide = a > 1.15;
  let d, kh = 1, kv = 1;
  if (zoom) d = Math.max(H / (0.84 * 2 * TAN), W / (0.9 * 2 * TAN * a));
  else if (wide) { kh = 1.44; d = Math.max(H / (0.64 * 2 * TAN), W / (0.44 * 2 * TAN * a)); }
  else { kv = 1.55; d = Math.max(H / (0.42 * 2 * TAN / kv), W / (0.9 * 2 * TAN * a / kv)); }
  d = Math.min(d, maxD);
  const pos = center.clone().addScaledVector(normal, d);
  const m = new THREE.Matrix4().lookAt(pos, center, new THREE.Vector3(0, 1, 0));
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), kh, kv };
}
function viewFor(i) {
  const s = SLIDES[i];
  if (s.kind === 'title') {
    const pos = new THREE.Vector3(0, 2.15, 4.4);
    const m = new THREE.Matrix4().lookAt(pos, new THREE.Vector3(0, 2.55, -40), new THREE.Vector3(0, 1, 0));
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), kh: 1, kv: 1 };
  }
  if (s.kind === 'concept') {
    const c = conceptCenter.clone().add(new THREE.Vector3(-0.6, 0.55, 0));
    return framing(c, new THREE.Vector3(1, 0.06, 0.22).normalize(), 3.2, 3.2, state.zoom, 7);
  }
  if (s.kind === 'prompts') return framing(promptCenter.clone().add(new THREE.Vector3(0, 0.15, 0)), new THREE.Vector3(-1, 0, 0), 4.4, 3.4, state.zoom);
  if (s.kind === 'reflection') { const r = s.refl; return framing(r.center, r.normal, r.W + 0.3, r.H + 0.3, state.zoom); }
  const p = s.painting;
  return framing(p.center, p.normal, p.W, p.H, state.zoom);
}

function applyProjection() {
  const w = innerWidth, h = innerHeight, a = w / h;
  if (state.kh > 1.0001) { camera.aspect = a * state.kh; camera.setViewOffset(w * state.kh, h, w * (state.kh - 1), 0, w, h); }
  else if (state.kv > 1.0001) { camera.aspect = a / state.kv; camera.setViewOffset(w, h * state.kv, 0, h * (state.kv - 1), w, h); }
  else { camera.aspect = a; camera.clearViewOffset(); }
  camera.updateProjectionMatrix();
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function animateTo(view, duration) {
  const from = { pos: camera.position.clone(), quat: camera.quaternion.clone(), kh: state.kh, kv: state.kv };
  const dist = from.pos.distanceTo(view.pos);
  const mid = from.pos.clone().lerp(view.pos, 0.5);
  mid.x *= 0.25; mid.y = Math.max(mid.y, 2.6);
  const sameRoom = Math.abs(from.pos.z - view.pos.z) < 3 && dist > 1;
  if (sameRoom) mid.z += 2.4;
  const curve = new THREE.QuadraticBezierCurve3(from.pos, mid, view.pos);
  const travel = THREE.MathUtils.clamp((Math.abs(from.pos.z - view.pos.z) - 5) / 10, 0, 0.8);
  const dirZ = Math.sign(view.pos.z - from.pos.z) || -1;
  const travelQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(0, -0.04, dirZ), new THREE.Vector3(0, 1, 0)));
  if (duration === undefined) duration = THREE.MathUtils.clamp(1.5 + dist * 0.06, 1.6, 3.6);
  state.anim = { from, view, curve, travel, travelQuat, t0: performance.now(), dur: duration * 1000 };
}
const tmpQ = new THREE.Quaternion();
function stepAnim(now) {
  const A = state.anim; if (!A) return;
  const t = Math.min(1, (now - A.t0) / A.dur), e = ease(t);
  camera.position.copy(A.curve.getPoint(e));
  tmpQ.slerpQuaternions(A.from.quat, A.view.quat, e);
  const wgt = Math.pow(Math.sin(Math.PI * t), 2) * A.travel;
  if (wgt > 0) tmpQ.slerp(A.travelQuat, wgt);
  camera.quaternion.copy(tmpQ);
  state.kh = THREE.MathUtils.lerp(A.from.kh, A.view.kh, e);
  state.kv = THREE.MathUtils.lerp(A.from.kv, A.view.kv, e);
  applyProjection();
  if (t >= 1) state.anim = null;
}

// ---------------------------------------------------------------- overlays
const $ = (id) => document.getElementById(id);
const titleCard = document.querySelector('.title-card');
const placard = $('placard');
$('t-kicker').textContent = TITLE.kicker; $('t-title').textContent = TITLE.title; $('t-sub').textContent = TITLE.subtitle;
const dots = $('dots');
SLIDES.forEach((_, i) => { const d = document.createElement('i'); d.title = SLIDES[i].hud; d.onclick = () => go(i); dots.appendChild(d); });

function fillPlacard(s) {
  const body = $('pl-body'), prom = $('pl-prompts'), list = $('pl-prompt-list');
  body.classList.remove('big'); prom.classList.add('hidden'); prom.open = false;
  let html = '';
  if (s.kind === 'concept') {
    $('pl-gallery').textContent = 'Introduction';
    $('pl-model').textContent = 'Concept';
    $('pl-title').innerHTML = '';
    html = CONCEPT.map((t) => `<p>${t}</p>`).join('');
  } else if (s.kind === 'prompts') {
    $('pl-gallery').textContent = 'Introduction';
    $('pl-model').textContent = 'The Prompts';
    $('pl-title').innerHTML = 'Asked of every model, in order';
    html = `<p class="prompt-card"><span class="num">Prompt I</span>${PROMPTS.p1}</p>
      <p class="prompt-card"><span class="num">Prompt II</span>${PROMPTS.p2}</p>
      <p class="prompt-card"><span class="num">Prompt III · for each second image</span>${PROMPTS.p3}</p>`;
  } else if (s.kind === 'reflection') {
    const r = s.refl;
    $('pl-gallery').textContent = `Gallery ${GALLERIES[r.gallery].numeral} · Curator's Reflection`;
    $('pl-model').textContent = r.model;
    $('pl-title').innerHTML = `Reflection<small>On both works</small>`;
    html = `<p class="lbl">Ian Dill's reflection</p>` + r.text.map((t) => `<p>${t}</p>`).join('');
  } else {
    const w = s.work, g = GALLERIES[w.gallery];
    const sameModel = WORKS.filter((x) => x.model === w.model).length;
    $('pl-gallery').textContent = `Gallery ${g.numeral}${sameModel > 1 ? ` · Work ${w.part === 1 ? 'I' : 'II'} of II` : ''}`;
    $('pl-model').textContent = w.model;
    $('pl-title').innerHTML = `${w.title}<small>${w.part === 1 ? 'Prompted work' : 'Own beliefs'}</small>`;
    html = `<p class="lbl">${w.label}</p>` + w.text.map((t) => `<p>${t}</p>`).join('');
    prom.classList.remove('hidden');
    prom.querySelector('summary').textContent = w.part === 1 ? 'In response to Prompts I & II' : 'In response to Prompt III';
    list.innerHTML = w.part === 1
      ? `<p><span>Prompt I</span>${PROMPTS.p1}</p><p><span>Prompt II</span>${PROMPTS.p2}</p>`
      : `<p><span>Prompt III</span>${PROMPTS.p3}</p>`;
  }
  body.innerHTML = html;
  body.scrollTop = 0;
  [...body.querySelectorAll('p')].forEach((p, i) => { p.style.transitionDelay = `${0.15 + i * 0.09}s`; });
}

let overlayTimer = null;
function go(i, opts = {}) {
  i = THREE.MathUtils.clamp(i, 0, SLIDES.length - 1);
  if (i === state.index && !opts.force) return;
  const prev = state.index;
  state.index = i;
  if (!opts.keepZoom) { state.zoom = false; document.body.classList.remove('zoomed'); }
  const s = SLIDES[i];
  titleCard.classList.remove('show'); placard.classList.remove('show');
  clearTimeout(overlayTimer);
  const view = viewFor(i);
  animateTo(view, opts.duration);
  const delay = Math.max(350, state.anim.dur * (prev < 0 ? 0.75 : 0.62));
  overlayTimer = setTimeout(() => {
    if (s.kind === 'title') titleCard.classList.add('show');
    else { fillPlacard(s); requestAnimationFrame(() => placard.classList.add('show')); }
  }, delay);
  // lights
  lit.forEach((l) => (l.goal = 0));
  if (s.light) s.light.goal = 1;
  if (s.kind === 'title') lit.forEach((l) => (l.goal = 0.55));
  focusGoal.copy(s.kind === 'work' ? s.painting.center : s.kind === 'reflection' ? s.refl.center : s.kind === 'concept' ? conceptCenter : s.kind === 'prompts' ? promptCenter : new THREE.Vector3(0, 1, -2));
  focusGoal.y = 0;
  $('hud-label').textContent = `${s.hud}  —  ${i + 1} / ${SLIDES.length}`;
  [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
  $('zoom-btn').classList.toggle('show', s.kind === 'work');
  $('zoom-btn').textContent = '⤢ View work';
}
function toggleZoom() {
  const s = SLIDES[state.index]; if (!s || s.kind !== 'work') return;
  state.zoom = !state.zoom;
  document.body.classList.toggle('zoomed', state.zoom);
  $('zoom-btn').textContent = state.zoom ? '⤡ Show label' : '⤢ View work';
  animateTo(viewFor(state.index), 1.1);
}
function frameAll() { if (state.index >= 0 && !state.anim) animateTo(viewFor(state.index), 0.6); }

// ---------------------------------------------------------------- input
$('next').onclick = () => go(state.index + 1);
$('prev').onclick = () => go(state.index - 1);
$('zoom-btn').onclick = toggleZoom;
addEventListener('keydown', (e) => {
  if (!state.ready) { if (e.key === 'Enter' && !enterBtn.disabled) enter(); return; }
  if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); go(state.index + 1); }
  else if (['ArrowLeft', 'PageUp', 'ArrowUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(state.index - 1); }
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(SLIDES.length - 1);
  else if (e.key === 'z' || e.key === 'Z' || e.key === 'Escape') { if (e.key !== 'Escape' || state.zoom) toggleZoom(); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
});
let touchX = null;
addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
addEventListener('touchend', (e) => {
  if (touchX === null || !state.ready) return;
  const dx = e.changedTouches[0].clientX - touchX; touchX = null;
  if (Math.abs(dx) > 50) go(state.index + (dx < 0 ? 1 : -1));
});
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
canvas.addEventListener('click', (e) => {
  if (!state.ready) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(paintings.filter((p) => p.mesh).map((p) => p.mesh))[0];
  if (!hit) return;
  const idx = SLIDES.findIndex((s) => s.painting === hit.object.userData.painting);
  if (idx === state.index) toggleZoom(); else go(idx);
});
canvas.addEventListener('mousemove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  canvas.style.cursor = ray.intersectObjects(paintings.filter((p) => p.mesh).map((p) => p.mesh)).length ? 'zoom-in' : 'default';
});

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
  dust.material.uniforms.uScale.value = innerHeight * renderer.getPixelRatio();
  applyProjection();
  if (state.index >= 0) { const v = viewFor(state.index); state.anim = null; camera.position.copy(v.pos); camera.quaternion.copy(v.quat); state.kh = v.kh; state.kv = v.kv; applyProjection(); }
});

function enter() {
  if (state.ready) return;
  state.ready = true;
  document.getElementById('loader').classList.add('gone');
  document.body.classList.add('started');
  const start = Number(params.get('slide')) || 0;
  go(start, { duration: 4.2 });
}
enterBtn.onclick = enter;

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
lit.forEach((l) => (l.goal = 0.55));
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  stepAnim(performance.now());
  for (const l of lit) {
    l.level += ((l.goal ?? 0) - l.level) * Math.min(1, dt * 2.2);
    l.spot.intensity = l.idle + (l.active - l.idle) * l.level;
    l.beam.material.uniforms.uOpacity.value = 0.012 + 0.07 * l.level;
  }
  for (const p of paintings) {
    const v = 0.42 + 0.5 * p.light.level;
    p.mat.color.setRGB(v, v, v);
  }
  sculpture.rotation.y = t * 0.35; sculpture.children[0].rotation.x = t * 0.2;
  sculpture.children[1].scale.setScalar(1 + Math.sin(t * 2) * 0.06);
  dust.material.uniforms.uTime.value = t;
  focus.lerp(focusGoal, Math.min(1, dt * 2));
  key.position.set(focus.x + 1.5, 9, focus.z + 3); key.target.position.copy(focus);
  if (composer) composer.render(); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.fonts.ready.then(() => { applyProjection(); frame(); });
window.__GALLERY__ = { go, toggleZoom, state, quality: QUALITY, enter };
window.__GALLERY_OK = true;
try { window.dispatchEvent(new Event('gallery-ok')); } catch (e) {}

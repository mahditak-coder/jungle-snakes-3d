import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/utils/SkeletonUtils.js';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';
import { SNAKES, LADDERS, cellCenter, PLAYER_COLORS } from './logic.mjs';

const TILE = 1.1;
const BOARD_HALF = (10 * TILE) / 2;
const FRAME_RADIUS = 8.6;
const START = { x: -6.0, z: 6.0 };

const MAT = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, ...extra });

function tilePosition(n) {
  const center = cellCenter(n);
  if (!center) return START;
  return { x: ((center.x / 100) - 0.5) * 10 * TILE, z: ((center.y / 100) - 0.5) * 10 * TILE };
}

function slot(index) {
  const offsets = [
    [-0.22, 0.22],
    [0.22, 0.22],
    [-0.22, -0.22],
    [0.22, -0.22]
  ];
  const [x, z] = offsets[index % 4];
  return { x, z };
}

export function createJungle(container) {
  const quality =
    (typeof localStorage !== 'undefined' && localStorage.getItem('jungle-quality')) ||
    new URLSearchParams(window.location.search).get('quality') ||
    'high';
  const lowQuality = quality === 'low';
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(lowQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !lowQuality;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x102a1c);
  scene.fog = new THREE.FogExp2(0x102a1c, 0.018);

  const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 120);
  const camBase = new THREE.Vector3();
  const cam = { zoom: 1, theta: 0, phi: THREE.MathUtils.degToRad(38), tilt: THREE.MathUtils.degToRad(38), base: 20 };
  const introStart = performance.now();
  const introFrom = new THREE.Vector3(0, 24, 30);
  let introDone = false;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function updateCamera() {
    const radius = cam.base * cam.zoom;
    camera.position.set(
      Math.sin(cam.theta) * Math.cos(cam.phi) * radius,
      Math.sin(cam.phi) * radius,
      Math.cos(cam.theta) * Math.cos(cam.phi) * radius
    );
    camera.lookAt(0, 0.2, 0);
    camBase.copy(camera.position);
  }

  scene.add(new THREE.HemisphereLight(0xc8ffdd, 0x2a1a0d, 0.85));
  const sun = new THREE.DirectionalLight(0xffe0b0, 2.4);
  sun.position.set(9, 18, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 50;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const glow = new THREE.PointLight(0xffb703, 30, 22, 2);
  glow.position.set(-5, 3, -5);
  scene.add(glow);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(container.clientWidth, container.clientHeight), lowQuality ? 0.22 : 0.5, 0.55, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  buildGround(scene);
  buildTrees(scene, lowQuality ? 18 : 34);
  buildJungleDetails(scene);
  const board = buildBoard(scene);
  const snakes = buildSnakes(scene);
  const ladders = buildLadders(scene);
  buildTemple(scene);
  buildAmbientCreatures(scene);
  const dice = buildDice(scene);
  const fireflies = buildFireflies(scene, lowQuality ? 24 : 60);
  const leaves = buildLeaves(scene, lowQuality ? 10 : 26);

  const characters = new Map();
  const tweens = [];
  const clock = new THREE.Clock();
  const animalFiles = ['animal-tiger.glb', 'animal-monkey.glb', 'animal-elephant.glb', 'animal-parrot.glb'];
  const animalModels = [];
  const modelLoader = new GLTFLoader();
  let lastCharacterList = [];
  Promise.all(
    animalFiles.map((file) =>
      modelLoader
        .loadAsync(new URL(`../assets/models/${file}`, import.meta.url).href)
        .catch((error) => {
          console.warn('[3D] model failed:', file, error.message);
          return null;
        })
    )
  ).then((loaded) => {
    loaded.forEach((gltf, index) => (animalModels[index] = gltf));
    if (lastCharacterList.length) setCharacters(lastCharacterList);
  });
  // Automation mode (?fast=1): resolve animation tweens immediately so DOM
  // checks can verify the game wiring without waiting for frames.
  const fast = new URLSearchParams(window.location.search).get('fast') === '1';
  // Users who ask their OS for less motion get short functional tweens and no
  // decorative idle/camera motion; the game itself keeps all its feedback.
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let disposed = false;
  let rolling = false;
  let frames = 0;
  let fpsClock = performance.now();
  let fps = 0;
  let lowFpsSince = null;
  let autoDowngraded = false;

  function frameCamera() {
    const aspect = container.clientWidth / container.clientHeight || 1;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const distV = FRAME_RADIUS / Math.tan(vFov / 2);
    const distH = FRAME_RADIUS / (Math.tan(vFov / 2) * aspect);
    cam.base = Math.max(distV, distH) * 1.02;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    updateCamera();
  }

  function resize() {
    renderer.setSize(container.clientWidth, container.clientHeight);
    frameCamera();
  }
  frameCamera();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  // Camera controls: drag to orbit, wheel/pinch to zoom, double-tap to reset.
  const pointers = new Map();
  let pinchStart = null;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchStart) cam.zoom = clamp(cam.zoom * (pinchStart / Math.max(distance, 1)), 0.45, 2.6);
      pinchStart = distance;
      return;
    }
    if (pointers.size === 1) {
      cam.theta -= (event.clientX - previous.x) * 0.006;
      cam.phi = clamp(cam.phi + (event.clientY - previous.y) * 0.004, 0.2, 1.35);
    }
  });
  const endPointer = (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStart = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      cam.zoom = clamp(cam.zoom * (1 + event.deltaY * 0.0012), 0.45, 2.6);
    },
    { passive: false }
  );
  canvas.addEventListener('dblclick', () => {
    cam.zoom = 1;
    cam.theta = 0;
    cam.phi = cam.tilt;
  });

  function tween(duration, update) {
    if (fast) {
      update(1);
      return Promise.resolve();
    }
    const ms = reduceMotion ? Math.min(duration, 80) : duration;
    return new Promise((resolve) => tweens.push({ start: performance.now(), duration: ms, update, resolve }));
  }

  function charEntry(id) {
    return characters.get(id);
  }

  const FOX_TINTS = [0xffffff, 0xc9f2d2, 0xcfe2ff, 0xffe8a8];

  function setCharacters(list) {
    lastCharacterList = list;
    const previousPositions = new Map([...characters].map(([id, entry]) => [id, entry.position || 0]));
    for (const entry of characters.values()) {
      scene.remove(entry.group);
      disposeObject(entry.group);
    }
    characters.clear();
    list.forEach((character, index) => {
      let group;
      let mixer = null;
      let actions = null;
      let modelKind = 'procedural';
      const gltf = animalModels[index % animalFiles.length];
      if (gltf) {
        modelKind = 'glb';
        group = cloneSkeleton(gltf.scene);
        const box = new THREE.Box3().setFromObject(group);
        const size = box.getSize(new THREE.Vector3());
        const scale = 1.05 / Math.max(size.y, 0.001);
        group.scale.setScalar(scale);
        const scaled = new THREE.Box3().setFromObject(group);
        group.position.y -= scaled.min.y;
        group.rotation.y = Math.PI;
        group.traverse((node) => {
          if (node.isMesh) node.castShadow = true;
        });
        mixer = new THREE.AnimationMixer(group);
        const clips = Object.fromEntries(gltf.animations.map((clip) => [clip.name, clip]));
        const pick = (...names) => names.map((name) => clips[name]).find(Boolean) || gltf.animations[0];
        actions = {
          idle: mixer.clipAction(pick('idle')),
          walk: mixer.clipAction(pick('walk', 'run')),
          run: mixer.clipAction(pick('run', 'walk')),
          happy: mixer.clipAction(pick('dance', 'gesture-positive')),
          sad: mixer.clipAction(pick('gesture-negative'))
        };
        actions.idle.play();
      } else {
        group = buildAnimal(character.animal || index);
        group.scale.setScalar(1.25);
        group.traverse((node) => {
          if (node.isMesh) node.castShadow = true;
        });
      }
      group.userData.id = character.id;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.035, 8, 28),
        new THREE.MeshStandardMaterial({ color: PLAYER_COLORS[index % 4], emissive: PLAYER_COLORS[index % 4], emissiveIntensity: 0.5 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      group.add(ring);
      scene.add(group);
      characters.set(character.id, {
        group,
        ring,
        index,
        mixer,
        actions,
        modelKind,
        position: previousPositions.get(character.id) || 0,
        legs: group.userData.legs || [],
        head: group.userData.head,
        tail: group.userData.tail,
        phase: index * 1.7
      });
    });
    placeAll();
  }

  function playAction(entry, name) {
    if (!entry?.actions) return;
    const next = entry.actions[name];
    if (!next) return;
    for (const action of Object.values(entry.actions)) {
      if (action !== next && action.isRunning()) action.fadeOut(0.15);
    }
    next.reset().fadeIn(0.15).play();
  }

  function placeAll(positions = null) {
    const grouped = new Map();
    for (const [id, entry] of characters) {
      const position = positions?.[id] ?? entry.position ?? 0;
      entry.position = position;
      if (!grouped.has(position)) grouped.set(position, []);
      grouped.get(position).push(id);
    }
    for (const [position, ids] of grouped) {
      ids.forEach((id, slotIndex) => {
        const entry = charEntry(id);
        const center = position >= 1 ? tilePosition(position) : START;
        const offset = position >= 1 ? slot(slotIndex) : { x: slotIndex * 0.5, z: slotIndex * 0.42 };
        entry.group.position.set(center.x + offset.x, position >= 1 ? 0.2 : 0.05, center.z + offset.z);
      });
    }
  }

  function setCharacterPosition(id, position) {
    const entry = charEntry(id);
    if (!entry) return;
    entry.position = position;
    placeAll();
  }

  async function hopPath(id, path) {
    const entry = charEntry(id);
    if (!entry) return;
    if (path.length) playAction(entry, 'walk');
    for (const cell of path) {
      const from = entry.group.position.clone();
      const to = tilePosition(cell);
      const offset = slot(entry.index);
      await tween(180, (t) => {
        entry.group.position.x = from.x + (to.x + offset.x - from.x) * t;
        entry.group.position.z = from.z + (to.z + offset.z - from.z) * t;
        entry.group.position.y = 0.2 + Math.sin(Math.PI * t) * 0.38;
      });
      entry.position = cell;
    }
    playAction(entry, 'idle');
    burst(entry.group.position);
  }

  async function jumpTo(id, target, type) {
    const entry = charEntry(id);
    if (!entry) return;
    playAction(entry, 'run');
    const from = entry.group.position.clone();
    const to = tilePosition(target);
    const offset = slot(entry.index);
    await tween(type === 'snake' ? 950 : 800, (t) => {
      entry.group.position.x = from.x + (to.x + offset.x - from.x) * t;
      entry.group.position.z = from.z + (to.z + offset.z - from.z) * t;
      const wave = Math.sin(Math.PI * t * 2) * (type === 'snake' ? 0.35 : 0.12);
      entry.group.position.y = 0.2 + (type === 'snake' ? Math.sin(Math.PI * t) * -0.05 + wave : t * 0.2 + Math.sin(Math.PI * t) * 0.45);
    });
    entry.position = target;
    playAction(entry, type === 'snake' ? 'sad' : 'happy');
    setTimeout(() => playAction(entry, 'idle'), 950);
    burst(entry.group.position);
  }

  async function rollDice(value) {
    rolling = true;
    const start = dice.cube.rotation.clone();
    const target = dice.faces[value];
    await tween(620, (t) => {
      dice.cube.rotation.x = start.x + t * Math.PI * 6;
      dice.cube.rotation.y = start.y + t * Math.PI * 8;
      dice.cube.position.y = 2.1 + Math.sin(Math.PI * t) * 1.4;
    });
    await tween(240, (t) => {
      dice.cube.rotation.x = target.x + (1 - t) * Math.PI * 0.2;
      dice.cube.rotation.y = target.y + (1 - t) * Math.PI * 0.2;
      dice.cube.position.y = 1.55 + Math.sin(Math.PI * t) * 0.18;
    });
    dice.cube.rotation.copy(target);
    rolling = false;
  }

  function burst(at) {
    const group = new THREE.Group();
    group.position.copy(at);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.22, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    const sparks = [];
    for (let i = 0; i < 12; i += 1) {
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 5, 5),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffe066 : 0x7ee08a, transparent: true })
      );
      const angle = (i / 12) * Math.PI * 2;
      spark.userData.velocity = new THREE.Vector3(Math.cos(angle) * 0.9, 0.9 + Math.random() * 0.6, Math.sin(angle) * 0.9);
      group.add(spark);
      sparks.push(spark);
    }
    scene.add(group);
    tweens.push({
      start: performance.now(),
      duration: 650,
      update: (k) => {
        ring.scale.setScalar(1 + k * 3.2);
        ring.material.opacity = 0.9 * (1 - k);
        for (const spark of sparks) {
          spark.position.addScaledVector(spark.userData.velocity, 0.016);
          spark.userData.velocity.y -= 0.06;
          spark.material.opacity = 1 - k;
        }
      },
      resolve: () => {
        scene.remove(group);
        disposeObject(group);
      }
    });
  }

  function celebrate(id) {
    const entry = charEntry(id);
    if (!entry) return;
    const origin = entry.group.position.clone();
    for (let i = 0; i < 40; i += 1) {
      const mesh = new THREE.Mesh(new THREE.TetrahedronGeometry(0.06), MAT([0xffd166, 0xff6b95, 0x7ee0c2, 0x9b7bff][i % 4], { emissiveIntensity: 0.3 }));
      mesh.position.copy(origin).add(new THREE.Vector3(0, 0.6, 0));
      mesh.userData.vel = new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3);
      mesh.userData.life = 1;
      scene.add(mesh);
      tweens.push({
        start: performance.now(),
        duration: reduceMotion ? 200 : 1400,
        update: (t) => {
          mesh.position.addScaledVector(mesh.userData.vel, 0.016);
          mesh.userData.vel.y -= 0.12;
          mesh.rotation.x += 0.2;
          mesh.opacity = 1 - t;
        },
        resolve: () => {
          scene.remove(mesh);
          disposeObject(mesh);
        }
      });
    }
  }

  function animate() {
    if (disposed) return;
    requestAnimationFrame(animate);
    const delta = clock.getDelta();
    const t = clock.elapsedTime;
    const now = performance.now();

    if (!introDone) {
      const k = reduceMotion ? 1 : Math.min(1, (now - introStart) / 2400);
      const eased = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(introFrom, camBase, eased);
      camera.lookAt(0, 0.2, 0);
      if (k >= 1) introDone = true;
    } else if (!reduceMotion) {
      updateCamera();
      camera.position.y += Math.sin(t * 0.35) * 0.05;
      camera.lookAt(0, 0.2, 0);
    }

    for (let i = tweens.length - 1; i >= 0; i -= 1) {
      const item = tweens[i];
      const k = Math.min(1, (now - item.start) / item.duration);
      item.update(k);
      if (k >= 1) {
        tweens.splice(i, 1);
        item.resolve?.();
      }
    }

    if (!reduceMotion) {
      for (const entry of characters.values()) {
        entry.group.rotation.z = Math.sin(t * 2 + entry.phase) * 0.03;
        if (entry.head) entry.head.rotation.y = Math.sin(t * 1.4 + entry.phase) * 0.18;
        if (entry.tail) entry.tail.rotation.y = Math.sin(t * 3 + entry.phase) * 0.3;
        entry.legs.forEach((leg, legIndex) => {
          leg.rotation.x = Math.sin(t * 6 + legIndex) * 0.18;
        });
        entry.ring.scale.setScalar(1 + Math.sin(t * 4 + entry.phase) * 0.06);
      }

      fireflies.rotation.y = t * 0.02;
      for (const child of fireflies.children) {
        child.material.opacity = 0.35 + Math.sin(t * 2 + child.position.x) * 0.25;
      }
      for (const flame of board.flames) {
        const flicker = 0.85 + Math.sin(t * 9 + flame.position.x * 3) * 0.15;
        flame.scale.set(1, 1.5 * flicker, 1);
        flame.material.emissiveIntensity = 1.3 + flicker * 0.6;
      }
      for (const material of board.specials) {
        material.emissiveIntensity = 0.2 + (Math.sin(t * 2.2) + 1) * 0.18;
      }
      for (const leaf of leaves.children) {
        leaf.userData.phase += delta * leaf.userData.speed;
        leaf.position.y = 5.8 - (leaf.userData.phase % 5.8);
        leaf.position.x = leaf.userData.baseX + Math.sin(t * 0.6 + leaf.userData.phase) * 0.7;
        leaf.rotation.z += delta * 0.9;
        leaf.rotation.x += delta * 0.6;
      }
      if (!rolling && dice.cube) dice.cube.rotation.y += 0.002;
    }

    renderer.render(scene, camera);
  }
  animate();

  function debug() {
    const chars = [...characters.entries()].map(([id, entry]) => {
      const projected = entry.group.position.clone().project(camera);
      return {
        id,
        position: entry.position || 0,
        x: Number(entry.group.position.x.toFixed(2)),
        y: Number(entry.group.position.y.toFixed(2)),
        z: Number(entry.group.position.z.toFixed(2)),
        inView: Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && projected.z < 1,
        model: entry.modelKind
      };
    });
    return { quality, fps, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, autoDowngraded, characters: chars.length, snakes: snakes.length, ladders: ladders.length, tiles: board.tiles, diceFaces: Object.keys(dice.faces).length, reduceMotion, chars };
  }

  function dispose() {
    disposed = true;
    observer.disconnect();
    disposeObject(scene);
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { setCharacters, setCharacterPosition, hopPath, jumpTo, rollDice, celebrate, placeAll, debug, dispose };
}

/* ---------- environment ---------- */

function buildGround(scene) {
  const ground = new THREE.Mesh(new THREE.CircleGeometry(34, 64), MAT(0x2f6b33, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);
  const clearing = new THREE.Mesh(new THREE.CircleGeometry(8.6, 64), MAT(0x4b8b3f, { roughness: 1 }));
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.y = -0.07;
  clearing.receiveShadow = true;
  scene.add(clearing);
}

function buildTrees(scene, count = 34) {
  let seed = 7;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 1, 7), MAT(0x6b4226), count);
  const crownMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), MAT(0x2e7d32), count * 3);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const palette = [new THREE.Color(0x2e7d32), new THREE.Color(0x3f9142), new THREE.Color(0x1f5f2a), new THREE.Color(0x57a05a)];
  let crownIndex = 0;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.2;
    const radius = 11.5 + rand() * 10;
    const height = 3.5 + rand() * 4.5;
    position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
    scale.set(1, height, 1);
    matrix.compose(position, quaternion, scale);
    trunkMesh.setMatrixAt(i, matrix);
    for (let j = 0; j < 3; j += 1) {
      position.set(Math.cos(angle) * radius + (rand() - 0.5) * 1.1, height + j * 0.5, Math.sin(angle) * radius + (rand() - 0.5) * 1.1);
      scale.set(1.1 + rand() * 0.7, (1.1 + rand() * 0.7) * 0.85, 1.1 + rand() * 0.7);
      matrix.compose(position, quaternion, scale);
      crownMesh.setMatrixAt(crownIndex, matrix);
      crownMesh.setColorAt(crownIndex, palette[(i + j) % palette.length]);
      crownIndex += 1;
    }
  }
  trunkMesh.castShadow = true;
  crownMesh.castShadow = true;
  scene.add(trunkMesh, crownMesh);
}

function buildJungleDetails(scene) {
  let seed = 23;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const bushMats = [MAT(0x357a38), MAT(0x2a6330), MAT(0x4c9145)];
  const flowerMats = [MAT(0xff8fab), MAT(0xffd166), MAT(0xb388ff), MAT(0x7ee0c2)];
  for (let i = 0; i < 26; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 8.4 + rand() * 4.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (i % 3 === 0) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + rand() * 0.3, 0), MAT(0x7d8a7a, { roughness: 0.95 }));
      rock.position.set(x, 0.1, z);
      rock.rotation.set(rand(), rand(), rand());
      rock.castShadow = true;
      scene.add(rock);
    } else if (i % 3 === 1) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34 + rand() * 0.24, 0), bushMats[i % bushMats.length]);
      bush.scale.y = 0.7;
      bush.position.set(x, 0.18, z);
      bush.castShadow = true;
      scene.add(bush);
    } else {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.3, 5), MAT(0x3f7d3a));
      stem.position.set(x, 0.15, z);
      scene.add(stem);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), flowerMats[i % flowerMats.length]);
      head.position.set(x, 0.32, z);
      scene.add(head);
    }
  }
  // mushrooms
  for (let i = 0; i < 8; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 7.6 + rand() * 2.2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 6), MAT(0xfff4e6));
    stem.position.set(x, 0.08, z);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), MAT(i % 2 ? 0xff6b6b : 0xffb703));
    cap.position.set(x, 0.16, z);
    scene.add(stem, cap);
  }
}

function buildBoard(scene) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(10 * TILE + 1.1, 0.22, 10 * TILE + 1.1), MAT(0x8a5a33));
  base.position.y = -0.02;
  base.receiveShadow = true;
  group.add(base);

  // carved wooden frame
  const frameMat = MAT(0x5b3a1e, { roughness: 0.85 });
  const frameWidth = 10 * TILE + 1.5;
  const horizontal = new THREE.BoxGeometry(frameWidth, 0.34, 0.38);
  const vertical = new THREE.BoxGeometry(0.38, 0.34, frameWidth);
  for (const side of [-1, 1]) {
    const near = new THREE.Mesh(horizontal, frameMat);
    near.position.set(0, 0.12, side * (BOARD_HALF + 0.2));
    near.castShadow = true;
    group.add(near);
    const edge = new THREE.Mesh(vertical, frameMat);
    edge.position.set(side * (BOARD_HALF + 0.2), 0.12, 0);
    edge.castShadow = true;
    group.add(edge);
  }

  // corner torches
  const flames = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 8), MAT(0x6b4226));
    pole.position.set(sx * (BOARD_HALF + 0.35), 0.55, sz * (BOARD_HALF + 0.35));
    pole.castShadow = true;
    group.add(pole);
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xff8c00, emissiveIntensity: 1.6 })
    );
    flame.scale.y = 1.5;
    flame.position.set(sx * (BOARD_HALF + 0.35), 1.2, sz * (BOARD_HALF + 0.35));
    group.add(flame);
    flames.push(flame);
  }

  const materials = {
    moss: MAT(0x6fae4f),
    earth: MAT(0xc8a165),
    snake: MAT(0x3f7d4f, { emissive: 0x2f8f4e, emissiveIntensity: 0.25 }),
    ladder: MAT(0xd9a441, { emissive: 0xffb703, emissiveIntensity: 0.25 }),
    goal: MAT(0xffc837, { emissive: 0xffb703, emissiveIntensity: 0.35 })
  };
  const tileGeo = new THREE.BoxGeometry(TILE - 0.06, 0.14, TILE - 0.06);
  for (let n = 1; n <= 100; n += 1) {
    const center = cellCenter(n);
    const material = SNAKES[n] ? materials.snake : LADDERS[n] ? materials.ladder : n === 100 ? materials.goal : (center.col + center.row) % 2 === 0 ? materials.moss : materials.earth;
    const tile = new THREE.Mesh(tileGeo, material);
    const pos = tilePosition(n);
    tile.position.set(pos.x, 0.08, pos.z);
    tile.receiveShadow = true;
    group.add(tile);
  }

  const numbers = createNumbersPlane();
  numbers.position.y = 0.16;
  numbers.rotation.x = -Math.PI / 2;
  group.add(numbers);

  scene.add(group);
  return { group, tiles: 100, flames, specials: [materials.snake, materials.ladder, materials.goal] };
}

function createNumbersPlane() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 26px Tahoma, sans-serif';
  for (let n = 1; n <= 100; n += 1) {
    const center = cellCenter(n);
    const x = (center.col + 0.5) * (size / 10);
    const y = (9 - center.row + 0.5) * (size / 10);
    const persian = n === 100 ? '۱۰۰' : String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(20, 40, 20, 0.55)';
    ctx.strokeText(persian, x, y);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(persian, x, y);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(10 * TILE, 10 * TILE), material);
}

function buildSnakes(scene) {
  const snakes = [];
  const palette = [0x2f8f4e, 0x7b3fa0, 0x2f7f8f, 0x8f6f2f];
  Object.entries(SNAKES).forEach(([from, to], index) => {
    const a = tilePosition(Number(from));
    const b = tilePosition(Number(to));
    const points = [];
    const segments = 6;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const wave = Math.sin(t * Math.PI * 3) * 0.55;
      points.push(new THREE.Vector3(a.x + (b.x - a.x) * t + wave, 0.25 + Math.sin(t * Math.PI) * 0.25, a.z + (b.z - a.z) * t + Math.cos(t * Math.PI * 2) * 0.3));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const body = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.075, 6, false), MAT(palette[index % palette.length]));
    body.castShadow = true;
    scene.add(body);
    const bandMat = MAT(0x1d4d2b);
    for (let i = 2; i <= 16; i += 3) {
      const at = i / 20;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.079, 0.017, 6, 12), bandMat);
      band.position.copy(curve.getPoint(at));
      band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangent(at).normalize());
      scene.add(band);
    }
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), MAT(palette[index % palette.length]));
    skull.scale.set(1, 0.8, 1.3);
    head.add(skull);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), MAT(0xffffff, { emissive: 0xffe066, emissiveIntensity: 0.7 }));
      eye.position.set(0.07 * side, 0.06, 0.1);
      head.add(eye);
    }
    const tongue = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.18, 5), MAT(0xff4d6d));
    tongue.rotation.x = Math.PI / 2;
    tongue.position.set(0, -0.02, 0.26);
    head.add(tongue);
    head.position.set(a.x, 0.3, a.z);
    scene.add(head);
    snakes.push({ from: Number(from), to: Number(to), body });
  });
  return snakes;
}

function buildLadders(scene) {
  const ladders = [];
  Object.entries(LADDERS).forEach(([from, to]) => {
    const a = tilePosition(Number(from));
    const b = tilePosition(Number(to));
    const start = new THREE.Vector3(a.x, 0.2, a.z);
    const end = new THREE.Vector3(b.x, 0.2, b.z);
    const direction = end.clone().sub(start);
    const length = direction.length();
    const perpendicular = new THREE.Vector3(-direction.z, 0, direction.x).normalize().multiplyScalar(0.16);
    for (const side of [-1, 1]) {
      const p1 = start.clone().addScaledVector(perpendicular, side);
      const p2 = end.clone().addScaledVector(perpendicular, side);
      const mid = p1.clone().lerp(p2, 0.5);
      mid.y += 0.25;
      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.035, 5, false), MAT(0x7a4b22));
      scene.add(rail);
    }
    const rungCount = Math.max(3, Math.round(length / 0.75));
    for (let i = 1; i < rungCount; i += 1) {
      const t = i / rungCount;
      const point = start.clone().lerp(end, t);
      point.y += Math.sin(Math.PI * t) * 0.12;
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.32, 6), MAT(0xd9a441));
      rung.position.copy(point);
      rung.rotation.z = Math.PI / 2;
      rung.rotation.y = Math.atan2(direction.z, direction.x);
      scene.add(rung);
    }
    ladders.push({ from: Number(from), to: Number(to) });
    for (let i = 1; i < 4; i += 1) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), MAT(0x4caf50));
      leaf.scale.set(1.7, 0.45, 0.8);
      leaf.position.copy(start.clone().lerp(end, i / 4)).add(new THREE.Vector3(0.1, 0.18, 0.1));
      scene.add(leaf);
    }
  });
  return ladders;
}

function buildAmbientCreatures(scene) {
  const monkeyHero = monkey();
  monkeyHero.position.set(-7.4, 0.1, 1.6);
  monkeyHero.scale.setScalar(1.4);
  monkeyHero.rotation.y = 0.6;
  scene.add(monkeyHero);

  const parrotHero = parrot();
  parrotHero.position.set(6.9, 3.1, -2.6);
  parrotHero.scale.setScalar(1.7);
  parrotHero.rotation.y = -0.8;
  scene.add(parrotHero);

  const elephantHero = elephant();
  elephantHero.position.set(6.6, 0.05, -5.0);
  elephantHero.scale.setScalar(1.6);
  elephantHero.rotation.y = -0.5;
  scene.add(elephantHero);
}

function buildTemple(scene) {
  const group = new THREE.Group();
  const gold = MAT(0xffc837, { metalness: 0.45, roughness: 0.35, emissive: 0x7a4b00, emissiveIntensity: 0.25 });
  const stone = MAT(0xd8cbb0);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 10), stone);
    pillar.position.set(side * 0.75, 1.1, 0);
    group.add(pillar);
    const torch = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xff8c00, emissiveIntensity: 1.2 }));
    torch.position.set(side * 0.75, 2.25, 0.1);
    group.add(torch);
  }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.14, 8, 20, Math.PI), gold);
  arch.position.y = 2.2;
  arch.rotation.z = 0;
  group.add(arch);
  const steps = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 1.1), stone);
  steps.position.y = 0.08;
  group.add(steps);
  const goal = tilePosition(100);
  group.position.set(goal.x, 0.18, goal.z);
  group.rotation.y = Math.PI / 4;
  scene.add(group);
}

function buildDice(scene) {
  const faces = {};
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [1, 6, 2, 5, 3, 4].map((n) => new THREE.MeshStandardMaterial({ map: pipTexture(n), roughness: 0.35 })));
  cube.position.set(0, 2.1, 7.4);
  cube.castShadow = true;
  scene.add(cube);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 14), MAT(0x8a5a33));
  pedestal.position.set(0, 0.15, 7.4);
  pedestal.castShadow = true;
  scene.add(pedestal);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.03, 8, 32),
    new THREE.MeshStandardMaterial({ color: 0xffc837, emissive: 0xffb703, emissiveIntensity: 1 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.42, 7.4);
  scene.add(ring);
  faces[1] = new THREE.Euler(0, Math.PI / 2, 0);
  faces[6] = new THREE.Euler(0, -Math.PI / 2, 0);
  faces[2] = new THREE.Euler(-Math.PI / 2, 0, 0);
  faces[5] = new THREE.Euler(Math.PI / 2, 0, 0);
  faces[3] = new THREE.Euler(0, 0, 0);
  faces[4] = new THREE.Euler(0, Math.PI, 0);
  return { cube, faces };
}

function pipTexture(value) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fdf6e3';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#2b2440';
  const spots = {
    1: [[64, 64]],
    2: [[36, 36], [92, 92]],
    3: [[36, 36], [64, 64], [92, 92]],
    4: [[36, 36], [92, 36], [36, 92], [92, 92]],
    5: [[36, 36], [92, 36], [64, 64], [36, 92], [92, 92]],
    6: [[36, 32], [92, 32], [36, 64], [92, 64], [36, 96], [92, 96]]
  }[value];
  for (const [x, y] of spots) {
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildLeaves(scene, count = 26) {
  const group = new THREE.Group();
  const colors = [0x7bd389, 0xa8e6a1, 0xffd166, 0x63c76a];
  for (let i = 0; i < count; i += 1) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.09), new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    leaf.userData.baseX = (Math.random() - 0.5) * 15;
    leaf.userData.phase = Math.random() * 5.8;
    leaf.userData.speed = 0.25 + Math.random() * 0.4;
    leaf.position.set(leaf.userData.baseX, Math.random() * 5, (Math.random() - 0.5) * 12);
    leaf.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    group.add(leaf);
  }
  scene.add(group);
  return group;
}

function buildFireflies(scene, count = 60) {  const group = new THREE.Group();
  let seed = 11;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < count; i += 1) {
    const sprite = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.6 }));
    const angle = rand() * Math.PI * 2;
    const radius = 6 + rand() * 12;
    sprite.position.set(Math.cos(angle) * radius, 0.6 + rand() * 4, Math.sin(angle) * radius);
    group.add(sprite);
  }
  scene.add(group);
  return group;
}

/* ---------- animals ---------- */

function buildAnimal(index) {
  const builders = [tiger, monkey, elephant, parrot];
  return builders[index % builders.length]();
}

const eyeMat = () => MAT(0x1d1d1d, { roughness: 0.3 });
const whiteMat = () => MAT(0xfff6e6);

function addEyes(group, y, z, spread = 0.1, size = 0.035) {
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 8), eyeMat());
    eye.position.set(side * spread, y, z);
    group.add(eye);
  }
}

function tiger() {
  const group = new THREE.Group();
  const orange = MAT(0xff9f43);
  const dark = MAT(0x4a2c14);
  const cream = whiteMat();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), orange);
  body.scale.set(1, 1.15, 0.85);
  body.position.y = 0.42;
  group.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0.06);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), orange);
  head.add(skull);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 8), orange);
    ear.position.set(side * 0.14, 0.17, 0);
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 8), MAT(0xffb3c1));
    inner.position.set(side * 0.14, 0.17, 0.02);
    head.add(inner);
  }
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), cream);
  muzzle.scale.set(1.3, 0.8, 0.7);
  muzzle.position.set(0, -0.06, 0.16);
  head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), dark);
  nose.position.set(0, -0.02, 0.24);
  head.add(nose);
  addEyes(head, 0.04, 0.19, 0.08);
  for (let i = 0; i < 3; i += 1) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.02), dark);
    stripe.position.set((i - 1) * 0.07, 0.12, 0.185);
    head.add(stripe);
  }
  group.add(head);
  for (const [x, z] of [[-0.14, 0.1], [0.14, 0.1], [-0.14, -0.1], [0.14, -0.1]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.2, 8), orange);
    leg.position.set(x, 0.1, z);
    group.add(leg);
    group.userData.legs = group.userData.legs || [];
    group.userData.legs.push(leg);
  }
  const tail = new THREE.Group();
  const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.42, 8), orange);
  tailMesh.position.y = 0.2;
  tail.add(tailMesh);
  tail.position.set(0.18, 0.38, -0.2);
  tail.rotation.z = -0.9;
  group.add(tail);
  group.userData.tail = tail;
  group.userData.head = head;
  return group;
}

function monkey() {
  const group = new THREE.Group();
  const brown = MAT(0x8d5a2b);
  const face = MAT(0xf2c48d);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), brown);
  body.scale.set(0.95, 1.1, 0.85);
  body.position.y = 0.38;
  group.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0.05);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), brown);
  head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), face);
  muzzle.scale.set(1.25, 1, 0.7);
  muzzle.position.set(0, -0.04, 0.12);
  head.add(muzzle);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), brown);
    ear.position.set(side * 0.18, 0.03, 0);
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), face);
    inner.position.set(side * 0.18, 0.03, 0.045);
    head.add(inner);
  }
  addEyes(head, 0.04, 0.16, 0.07);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 10, Math.PI), MAT(0x4a2c14));
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.08, 0.2);
  head.add(smile);
  group.add(head);
  for (const [x, z] of [[-0.12, 0.08], [0.12, 0.08], [-0.12, -0.08], [0.12, -0.08]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.18, 8), brown);
    leg.position.set(x, 0.09, z);
    group.add(leg);
    group.userData.legs = group.userData.legs || [];
    group.userData.legs.push(leg);
  }
  const tail = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, 0.18, -0.1), new THREE.Vector3(0.05, 0.4, -0.16)]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.022, 5, false), brown);
  tail.add(tailMesh);
  tail.position.set(0.14, 0.3, -0.16);
  group.add(tail);
  group.userData.tail = tail;
  group.userData.head = head;
  return group;
}

function elephant() {
  const group = new THREE.Group();
  const gray = MAT(0x8fb3d9);
  const pink = MAT(0xf2b8c6);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), gray);
  body.scale.set(1.05, 1.1, 0.9);
  body.position.y = 0.44;
  group.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.8, 0.04);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), gray);
  head.add(skull);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), gray);
    ear.scale.set(0.5, 1.1, 0.9);
    ear.position.set(side * 0.19, 0.02, -0.02);
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), pink);
    inner.scale.set(0.35, 1, 0.8);
    inner.position.set(side * 0.2, 0.02, 0.02);
    head.add(inner);
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 6), whiteMat());
    tusk.position.set(side * 0.07, -0.1, 0.16);
    tusk.rotation.x = 0.5;
    head.add(tusk);
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.22, 8), gray);
  trunk.position.set(0, -0.12, 0.17);
  trunk.rotation.x = 0.4;
  head.add(trunk);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), gray);
  tip.position.set(0, -0.23, 0.22);
  head.add(tip);
  addEyes(head, 0.05, 0.17, 0.08);
  group.add(head);
  for (const [x, z] of [[-0.16, 0.1], [0.16, 0.1], [-0.16, -0.1], [0.16, -0.1]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.22, 8), gray);
    leg.position.set(x, 0.11, z);
    group.add(leg);
    group.userData.legs = group.userData.legs || [];
    group.userData.legs.push(leg);
  }
  group.userData.head = head;
  return group;
}

function parrot() {
  const group = new THREE.Group();
  const green = MAT(0x4cd137);
  const yellow = MAT(0xffd166);
  const red = MAT(0xff6b6b);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), green);
  body.scale.set(0.9, 1.2, 0.9);
  body.position.y = 0.42;
  group.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0.05);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), green);
  head.add(skull);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 8), yellow);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.02, 0.2);
  head.add(beak);
  addEyes(head, 0.05, 0.14, 0.07, 0.03);
  group.add(head);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), MAT(0x2f9e44));
    wing.scale.set(0.35, 1, 0.8);
    wing.position.set(side * 0.2, 0.45, 0);
    group.add(wing);
  }
  const tail = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    const feather = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.3, 6), i === 1 ? red : green);
    feather.position.set((i - 1) * 0.05, -0.15, -0.05);
    feather.rotation.x = -0.4;
    tail.add(feather);
  }
  tail.position.set(0, 0.26, -0.16);
  group.add(tail);
  for (const [x, z] of [[-0.07, 0.05], [0.07, 0.05]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), yellow);
    leg.position.set(x, 0.12, z);
    group.add(leg);
    group.userData.legs = group.userData.legs || [];
    group.userData.legs.push(leg);
  }
  group.userData.tail = tail;
  group.userData.head = head;
  return group;
}

function disposeObject(object) {
  object.traverse?.((node) => {
    if (node.geometry) node.geometry.dispose();
    if (node.material) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
    }
  });
}

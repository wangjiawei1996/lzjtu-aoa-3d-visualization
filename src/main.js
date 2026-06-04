import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";

const canvas = document.querySelector("#scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc9ff);
scene.fog = new THREE.Fog(0xbfe4ff, 48, 140);

const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 120);
camera.position.set(15, 12, 18);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.enablePan = false;
controls.screenSpacePanning = false;
controls.panSpeed = 0.35;
controls.rotateSpeed = 0.34;
controls.zoomSpeed = 0.48;
controls.minDistance = 4.2;
controls.maxDistance = 44;
controls.minPolarAngle = Math.PI * 0.08;
controls.maxPolarAngle = Math.PI * 0.46;
controls.zoomToCursor = true;
controls.target.set(0, 1.8, -1.2);
controls.update();

const clock = new THREE.Clock();
const pointer = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

const state = {
  flow: 12548,
  returnRatio: 1.71,
  recycleRatio: 2.2,
  doValue: 1.8,
  transparent: true,
  particles: true,
  mode: "overview",
  processStep: 0,
  processPlaying: false,
  processTimer: null,
  cameraFlight: null,
  targetAngle: 0,
  manualCamera: false,
  selectedEquipment: "鼓风机 B-02"
};

const processSteps = [
  {
    name: "① 进水、粗细格栅与沉砂",
    description: "原水先进入进水渠，依次通过粗格栅、细格栅截留漂浮物和悬浮物，再进入沉砂渠去除砂粒。",
    formula: "漂浮物/SS → 格栅截留；砂粒 → 重力沉降",
    focus: [-18.8, 1.35, -4.3],
    route: [[-24, 1.25, -6.2], [-18.8, 1.35, -5.1], [-18.8, 1.35, -3.35], [-18.8, 1.25, -0.6]],
    waterBoost: 0.02,
    gas: []
  },
  {
    name: "② 初沉池去除可沉悬浮物",
    description: "沉砂后的污水进入初沉池，较重颗粒和部分有机悬浮物沉降为初沉污泥，减轻后续 AOA 生化负荷。",
    formula: "可沉 SS + 部分 BOD → 初沉污泥",
    focus: [-15.8, 1.75, 1.9],
    route: [[-18.8, 1.25, -0.6], [-15.8, 1.75, 1.9]],
    waterBoost: 0.04,
    gas: []
  },
  {
    name: "③ 提升泵房与配水井",
    description: "初沉出水由提升泵房加压，经配水井均匀分配后进入 AOA 生化池前端。",
    formula: "初沉出水 → 提升泵 → 配水井 → AOA 前端",
    focus: [-14.2, 1.9, -6.6],
    route: [[-15.8, 1.75, 1.9], [-18.8, 1.85, 6.8], [-14.2, 2.05, -6.6], [-11.8, 2.3, -5.2]],
    waterBoost: 0.06,
    gas: []
  },
  {
    name: "④ 厌氧段释磷与储碳",
    description: "污水进入厌氧区，聚磷菌释放磷酸盐，同时吸收易降解 COD 并转化为内碳源 PHA。",
    formula: "有机物 + PAO → PHA；Poly-P → PO₄³⁻",
    focus: [-8.2, 2.2, -1.5],
    route: [[-11.8, 2.3, -5.2], [-8.2, 2.45, -4.8], [-8.2, 2.6, -1.5]],
    waterBoost: 0.12,
    gas: ["CO₂", "PO₄³⁻"]
  },
  {
    name: "⑤ 好氧段曝气硝化",
    description: "鼓风机向好氧池供气，氨氮在硝化菌作用下转化为亚硝酸盐和硝酸盐，聚磷菌过量吸磷。",
    formula: "NH₄⁺ + 2O₂ → NO₃⁻ + 2H⁺ + H₂O",
    focus: [0, 2.2, -1.5],
    route: [[-8.2, 2.55, -1.5], [0, 2.7, -1.5]],
    waterBoost: 0.18,
    gas: ["O₂", "NO₂⁻", "NO₃⁻"]
  },
  {
    name: "⑥ 缺氧段反硝化脱氮",
    description: "硝酸盐回流到缺氧池，反硝化菌利用内碳源将 NO₃⁻ 逐步还原为氮气并逸出水面。",
    formula: "NO₃⁻ → NO₂⁻ → NO → N₂O → N₂↑",
    focus: [8.2, 2.2, -1.5],
    route: [[0, 2.65, -1.5], [8.2, 2.7, -1.5]],
    waterBoost: 0.2,
    gas: ["N₂↑", "N₂O", "CO₂"]
  },
  {
    name: "⑦ 二沉池泥水分离",
    description: "混合液进入二沉池，活性污泥沉降，一部分污泥回流维持 MLSS，剩余污泥排出系统。",
    formula: "混合液 → 上清液 + 回流污泥 RAS",
    focus: [18.6, 1.9, -1.9],
    route: [[8.2, 2.55, -1.5], [14.2, 2.35, -3.6], [18.6, 1.95, -1.9]],
    waterBoost: 0.16,
    gas: []
  },
  {
    name: "⑧ 消毒渠与达标出水",
    description: "二沉池上清液进入接触消毒渠，完成末端消毒后排放，TN、氨氮、COD 和 TP 达到控制目标。",
    formula: "ClO⁻ + H₂O ⇌ HOCl + OH⁻；出水指标↓",
    focus: [24.3, 1.25, 3.8],
    route: [[18.6, 1.95, -1.9], [24.2, 1.55, -1.9], [24.2, 1.2, 3.8], [27, 1.1, 3.8]],
    waterBoost: 0.08,
    gas: []
  },
  {
    name: "⑨ 内回流与污泥回流",
    description: "硝化液由好氧末端回流至缺氧段，二沉池污泥回流至前端，形成连续 AOA 稳态循环。",
    formula: "NO₃⁻ 内回流 + RAS → 缺氧/厌氧前端",
    focus: [3.6, 2.4, 2.8],
    route: [[18.6, 1.8, -1.9], [8.2, 2.2, 3.7], [-8.2, 2.2, 3.7]],
    waterBoost: 0.1,
    gas: ["NO₃⁻", "RAS"]
  },
  {
    name: "⑩ 剩余污泥排放与浓缩",
    description: "系统将剩余污泥从二沉池排至污泥浓缩单元，避免污泥龄过高并稳定生物量。",
    formula: "WAS → 污泥浓缩；SRT = 系统污泥量 / 排泥量",
    focus: [18.5, 1.4, 8.3],
    route: [[18.6, 1.5, -1.9], [18.6, 1.2, 8.3], [22.5, 1.2, 8.3]],
    waterBoost: 0.04,
    gas: []
  }
];

const mats = {
  ground: new THREE.MeshStandardMaterial({ color: 0x78aa61, roughness: 0.84 }),
  grassDark: new THREE.MeshStandardMaterial({ color: 0x4f9149, roughness: 0.92 }),
  fence: new THREE.MeshStandardMaterial({ color: 0xd8e7e3, metalness: 0.45, roughness: 0.32 }),
  cloud: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }),
  road: new THREE.MeshStandardMaterial({ color: 0x20282b, roughness: 0.9 }),
  roadLine: new THREE.MeshStandardMaterial({ color: 0xf4f1c5, roughness: 0.62 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0x6f8584, roughness: 0.72 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0x415655, roughness: 0.84 }),
  building: new THREE.MeshStandardMaterial({ color: 0x24454b, roughness: 0.58 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x37686b, roughness: 0.48 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x9ce9e4, transparent: true, opacity: 0.22, roughness: 0.05, transmission: 0.28 }),
  acrylic: new THREE.MeshPhysicalMaterial({ color: 0xbdf8ff, transparent: true, opacity: 0.18, roughness: 0.03, transmission: 0.52 }),
  anaerobic: new THREE.MeshPhysicalMaterial({ color: 0x6f3f9a, transparent: true, opacity: 0.42, roughness: 0.24, transmission: 0.18 }),
  aerobic: new THREE.MeshPhysicalMaterial({ color: 0x1c8d93, transparent: true, opacity: 0.38, roughness: 0.22, transmission: 0.24 }),
  anoxic: new THREE.MeshPhysicalMaterial({ color: 0x3b8a4d, transparent: true, opacity: 0.4, roughness: 0.24, transmission: 0.18 }),
  water: new THREE.MeshPhysicalMaterial({ color: 0x49b8b7, transparent: true, opacity: 0.42, roughness: 0.1, transmission: 0.32 }),
  waterDark: new THREE.MeshPhysicalMaterial({ color: 0x2d7778, transparent: true, opacity: 0.5, roughness: 0.12, transmission: 0.22 }),
  pipe: new THREE.MeshStandardMaterial({ color: 0xe0b95e, metalness: 0.35, roughness: 0.42 }),
  pipeBlue: new THREE.MeshStandardMaterial({ color: 0x69d9ff, metalness: 0.22, roughness: 0.38 }),
  routeMain: new THREE.LineBasicMaterial({ color: 0xffdd64, transparent: true, opacity: 0.88 }),
  routeRecycle: new THREE.LineBasicMaterial({ color: 0x53d8cf, transparent: true, opacity: 0.86 }),
  routeSludge: new THREE.LineBasicMaterial({ color: 0x9b7a55, transparent: true, opacity: 0.9 }),
  routeAir: new THREE.LineBasicMaterial({ color: 0x9ce9ff, transparent: true, opacity: 0.82 }),
  arrow: new THREE.MeshStandardMaterial({ color: 0xf7d96a, emissive: 0x6f5200, emissiveIntensity: 0.32 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9cb8b4, metalness: 0.45, roughness: 0.35 }),
  stainless: new THREE.MeshStandardMaterial({ color: 0xc8d8d6, metalness: 0.72, roughness: 0.18 }),
  bolt: new THREE.MeshStandardMaterial({ color: 0xe4f6f2, metalness: 0.8, roughness: 0.18 }),
  valveRed: new THREE.MeshStandardMaterial({ color: 0xff6b5f, metalness: 0.18, roughness: 0.36 }),
  dimension: new THREE.LineBasicMaterial({ color: 0xe9fbf5, transparent: true, opacity: 0.7 }),
  rail: new THREE.MeshStandardMaterial({ color: 0xd5eee9, metalness: 0.58, roughness: 0.24 }),
  debris: new THREE.MeshStandardMaterial({ color: 0xf4d28a, roughness: 0.86 }),
  organic: new THREE.MeshStandardMaterial({ color: 0x79b86f, roughness: 0.9 }),
  alert: new THREE.MeshStandardMaterial({ color: 0xff4b52, emissive: 0x8f1018, emissiveIntensity: 1.2 })
};

scene.add(new THREE.HemisphereLight(0xeaf8ff, 0x7aa66e, 1.8));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(28, 36, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

const plant = new THREE.Group();
scene.add(plant);
const equipments = [];

const ground = new THREE.Mesh(new THREE.BoxGeometry(76, 0.25, 54), mats.ground);
ground.position.y = -0.15;
ground.receiveShadow = true;
plant.add(ground);

const yard = new THREE.Mesh(new THREE.BoxGeometry(66, 0.08, 44), mats.grassDark);
yard.position.set(0, -0.08, 0);
yard.receiveShadow = true;
plant.add(yard);

const road = new THREE.Mesh(new THREE.BoxGeometry(58, 0.06, 3.2), mats.road);
road.position.set(0, 0.02, 10.4);
road.receiveShadow = true;
plant.add(road);

const serviceRoad = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.055, 34), mats.road);
serviceRoad.position.set(-21.5, 0.03, -1.2);
serviceRoad.receiveShadow = true;
plant.add(serviceRoad);

addBox(plant, "厂区主柏油路", [62, 0.07, 4.2], [0, 0.045, 15.0], mats.road, { equipment: "厂区柏油主路" });
addBox(plant, "厂区北侧柏油路", [62, 0.06, 2.8], [0, 0.04, -17.2], mats.road, { equipment: "厂区柏油环路" });
addBox(plant, "厂区西侧柏油路", [4.2, 0.07, 42], [-28.2, 0.045, 0], mats.road, { equipment: "厂区柏油支路" });
addBox(plant, "厂区东侧柏油路", [3.2, 0.06, 34], [30.2, 0.04, 0], mats.road, { equipment: "厂区柏油支路" });
for (let x = -27; x <= 27; x += 6) {
  addBox(plant, "主路车道线", [2.2, 0.012, 0.08], [x, 0.09, 15], mats.roadLine);
  addBox(plant, "北路车道线", [2.0, 0.012, 0.07], [x, 0.085, -17.2], mats.roadLine);
}
for (let z = -15; z <= 15; z += 5) {
  addBox(plant, "支路车道线", [0.08, 0.012, 1.8], [-28.2, 0.09, z], mats.roadLine);
  addBox(plant, "东路车道线", [0.07, 0.012, 1.6], [30.2, 0.085, z], mats.roadLine);
}

addCloud(-22, 24, -34, 2.2);
addCloud(8, 28, -38, 2.8);
addCloud(28, 22, -22, 1.9);
addCloud(-34, 20, 12, 1.8);
addCloud(20, 26, 28, 2.3);
addFenceSegment(-33, 33, -20.5);
addFenceSegment(-33, 33, 20.5);
for (let i = -30; i <= 30; i += 6) {
  addTree(i, -18.2, 0.95 + (Math.abs(i) % 12) * 0.02);
  addTree(i + 2.2, 18.0, 0.82);
}
for (let z = -14; z <= 14; z += 5.6) {
  addTree(-31.5, z, 0.78);
  addTree(31.5, z + 1.8, 0.86);
}

function addBox(parent, name, size, position, material, userData = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = userData;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, name, radiusTop, radiusBottom, height, position, material, radialSegments = 48, userData = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments), material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = userData;
  parent.add(mesh);
  return mesh;
}

function addBuilding(name, x, z, w, d, h, labelText) {
  const group = new THREE.Group();
  group.userData = { equipment: labelText || name };
  addBox(group, `${name}-body`, [w, h, d], [x, h / 2, z], mats.building, group.userData);
  addBox(group, `${name}-roof`, [w + 0.45, 0.26, d + 0.45], [x, h + 0.18, z], mats.roof, group.userData);
  for (let i = -1; i <= 1; i += 1) {
    addBox(group, `${name}-window-${i}`, [0.08, 0.58, 0.72], [x - w / 2 - 0.02, 1.35, z + i * 0.85], mats.glass);
    addBox(group, `${name}-front-window-${i}`, [0.72, 0.58, 0.08], [x + i * 0.9, 1.35, z + d / 2 + 0.02], mats.glass);
  }
  const label = makeLabel(labelText || name, 0x9ce9e4);
  label.position.set(x, h + 1.05, z);
  label.scale.set(2.5, 0.75, 1);
  group.add(label);
  plant.add(group);
  equipments.push(...group.children.filter((child) => child.isMesh));
  return group;
}

function addRail(parent, x1, x2, z, y = 3.35) {
  const len = Math.abs(x2 - x1);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 12), mats.rail);
  rail.rotation.z = Math.PI / 2;
  rail.position.set((x1 + x2) / 2, y, z);
  rail.castShadow = true;
  parent.add(rail);
  for (let x = x1; x <= x2; x += 1.55) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 8), mats.rail);
    post.position.set(x, y - 0.36, z);
    post.castShadow = true;
    parent.add(post);
  }
}

function addArrow(parent, x, z, rotation = 0) {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.16), mats.arrow);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 3), mats.arrow);
  head.rotation.z = -Math.PI / 2;
  head.position.x = 0.7;
  group.add(shaft, head);
  group.position.set(x, 0.11, z);
  group.rotation.y = rotation;
  parent.add(group);
  return group;
}

function addScreenUnit(name, x, z, spacing, color, labelText) {
  const group = new THREE.Group();
  group.userData = { equipment: labelText };
  const frameMat = new THREE.MeshStandardMaterial({ color, metalness: 0.62, roughness: 0.24 });
  const frame = addBox(group, `${name}-frame`, [3.8, 1.65, 0.08], [x, 1.42, z], frameMat, group.userData);
  frame.rotation.x = -0.28;

  for (let offset = -1.65; offset <= 1.66; offset += spacing) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.88, 0.08), frameMat);
    bar.position.set(x + offset, 1.45, z);
    bar.rotation.x = -0.28;
    bar.castShadow = true;
    bar.userData = group.userData;
    group.add(bar);
  }

  const rake = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.08, 0.12), mats.arrow);
  rake.position.set(x, 2.32, z + 0.08);
  rake.rotation.x = -0.28;
  group.add(rake);

  const label = makeLabel(labelText, color);
  label.position.set(x, 2.85, z + 0.35);
  label.scale.set(2.15, 0.64, 1);
  group.add(label);
  plant.add(group);
  equipments.push(...group.children.filter((child) => child.isMesh));
  return group;
}

function addDebrisField() {
  const debrisGroup = new THREE.Group();
  const shapes = [
    new THREE.BoxGeometry(0.28, 0.06, 0.16),
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.ConeGeometry(0.12, 0.26, 8)
  ];
  for (let i = 0; i < 42; i += 1) {
    const beforeScreen = i < 30;
    const geometry = shapes[i % shapes.length];
    const material = i % 3 === 0 ? mats.organic : mats.debris;
    const piece = new THREE.Mesh(geometry, material);
    piece.position.set(
      -20.8 + Math.random() * 4.1,
      0.98 + Math.random() * 0.18,
      beforeScreen ? -6.9 + Math.random() * 3.3 : -2.1 + Math.random() * 0.7
    );
    piece.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    piece.castShadow = true;
    piece.userData = { equipment: beforeScreen ? "进水悬浮物" : "格栅截留物" };
    debrisGroup.add(piece);
    equipments.push(piece);
  }
  plant.add(debrisGroup);
  return debrisGroup;
}

function addRouteLine(name, points, material, yLift = 0) {
  const vectors = points.map(([x, y, z]) => new THREE.Vector3(x, y + yLift, z));
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(vectors), material);
  line.name = name;
  plant.add(line);
  return line;
}

function sampleRoute(points, t) {
  const vectors = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const distances = [];
  let total = 0;
  for (let i = 0; i < vectors.length - 1; i += 1) {
    const distance = vectors[i].distanceTo(vectors[i + 1]);
    distances.push(distance);
    total += distance;
  }
  let target = ((t % 1) + 1) % 1 * total;
  for (let i = 0; i < distances.length; i += 1) {
    if (target <= distances[i]) {
      return vectors[i].clone().lerp(vectors[i + 1], target / distances[i]);
    }
    target -= distances[i];
  }
  return vectors[vectors.length - 1].clone();
}

function createFlowComets(name, points, count, color, size, yLift = 0, speed = 0.08, kind = "water") {
  const group = new THREE.Group();
  group.name = name;
  const headMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
  const tailMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28 });
  for (let i = 0; i < count; i += 1) {
    const comet = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 10), headMaterial);
    const tail = new THREE.Mesh(new THREE.SphereGeometry(size * 0.55, 10, 8), tailMaterial);
    tail.position.x = -size * 2.2;
    comet.add(head, tail);
    comet.userData = { phase: i / count, speed, kind };
    group.add(comet);
  }
  group.userData = { points, yLift };
  plant.add(group);
  return group;
}

function addRouteArrows(points, material, every = 1) {
  for (let i = 0; i < points.length - 1; i += every) {
    const [x1, y1, z1] = points[i];
    const [x2, , z2] = points[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const angle = Math.atan2(-dz, dx);
    const arrow = addArrow(plant, (x1 + x2) / 2, (z1 + z2) / 2, angle);
    arrow.position.y = y1 + 0.16;
    arrow.children.forEach((child) => {
      child.material = material;
    });
  }
}

function addSensor(name, x, z, color = 0x9ce9e4) {
  const mast = addCylinder(plant, `${name}-sensor-post`, 0.035, 0.035, 1.6, [x, 1.0, z], mats.rail, 12, { equipment: name });
  const head = addCylinder(plant, `${name}-sensor-head`, 0.16, 0.16, 0.22, [x, 1.86, z], new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.32 }), 18, { equipment: name });
  const label = makeLabel(name, color);
  label.position.set(x, 2.55, z);
  label.scale.set(1.85, 0.56, 1);
  plant.add(label);
  equipments.push(mast, head);
}

function addLegendPost(text, x, z, color) {
  const label = makeLabel(text, color);
  label.position.set(x, 1.05, z);
  label.scale.set(2.25, 0.66, 1);
  plant.add(label);
  return label;
}

function addRouteTag(text, x, y, z, color) {
  const tag = makeBillboard(text, color, 250, 78);
  tag.position.set(x, y, z);
  tag.scale.set(2.2, 0.7, 1);
  plant.add(tag);
  return tag;
}

function addSkidFrame(name, x, z, w, d) {
  const group = new THREE.Group();
  group.name = name;
  const beamData = [
    [w, 0.12, 0.16, 0, 0.68, -d / 2],
    [w, 0.12, 0.16, 0, 0.68, d / 2],
    [0.16, 0.12, d, -w / 2, 0.68, 0],
    [0.16, 0.12, d, w / 2, 0.68, 0],
    [w, 0.12, 0.16, 0, 0.18, -d / 2],
    [w, 0.12, 0.16, 0, 0.18, d / 2]
  ];
  beamData.forEach(([bw, bh, bd, bx, by, bz], index) => {
    addBox(group, `${name}-beam-${index}`, [bw, bh, bd], [x + bx, by, z + bz], mats.stainless, { equipment: "不锈钢设备机架" });
  });
  for (let px of [-w / 2, 0, w / 2]) {
    for (let pz of [-d / 2, d / 2]) {
      addBox(group, `${name}-leg-${px}-${pz}`, [0.16, 0.78, 0.16], [x + px, 0.38, z + pz], mats.stainless, { equipment: "不锈钢设备机架" });
    }
  }
  plant.add(group);
  equipments.push(...group.children.filter((child) => child.isMesh));
  return group;
}

function addValve(name, x, y, z, rotation = 0) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 18), mats.stainless);
  body.rotation.z = Math.PI / 2;
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 8, 24), mats.valveRed);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.y = 0.28;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.38, 10), mats.stainless);
  stem.position.y = 0.14;
  group.add(body, wheel, stem);
  group.position.set(x, y, z);
  group.rotation.y = rotation;
  group.userData = { equipment: name };
  plant.add(group);
  equipments.push(body, wheel, stem);
  return group;
}

function addSamplingTap(name, x, z, color = 0xf7d96a) {
  const post = addCylinder(plant, `${name}-tap-post`, 0.035, 0.035, 0.8, [x, 2.9, z], mats.stainless, 12, { equipment: name });
  const outlet = addBox(plant, `${name}-tap-outlet`, [0.48, 0.055, 0.055], [x + 0.24, 3.28, z], mats.stainless, { equipment: name });
  const knob = addCylinder(plant, `${name}-tap-knob`, 0.1, 0.1, 0.05, [x, 3.35, z], mats.valveRed, 16, { equipment: name });
  const label = makeLabel(name, color);
  label.position.set(x, 3.82, z);
  label.scale.set(1.45, 0.44, 1);
  plant.add(label);
  equipments.push(post, outlet, knob);
}

function addBoltGrid(parent, zoneX) {
  for (let x = zoneX - 3.25; x <= zoneX + 3.26; x += 1.3) {
    for (let z of [-6.86, 3.86]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 12), mats.bolt);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(x, 2.8, z);
      bolt.userData = { equipment: "池体法兰螺栓" };
      parent.add(bolt);
      equipments.push(bolt);
    }
  }
}

function addDimensionLine(text, from, to, labelOffset = [0, 0.25, 0]) {
  const points = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), mats.dimension);
  plant.add(line);
  const mid = points[0].clone().lerp(points[1], 0.5);
  const label = makeBillboard(text, 0xe9fbf5, 250, 70);
  label.position.set(mid.x + labelOffset[0], mid.y + labelOffset[1], mid.z + labelOffset[2]);
  label.scale.set(1.7, 0.48, 1);
  plant.add(label);
}

function addCloud(x, y, z, scale = 1) {
  const group = new THREE.Group();
  const parts = [
    [-0.8, 0, 0, 0.72],
    [0, 0.08, 0, 1],
    [0.82, 0, 0.05, 0.64],
    [0.2, -0.1, 0.42, 0.58]
  ];
  parts.forEach(([px, py, pz, r]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r * scale, 20, 14), mats.cloud);
    puff.position.set(px * scale, py * scale, pz * scale);
    group.add(puff);
  });
  group.position.set(x, y, z);
  scene.add(group);
  return group;
}

function addTree(x, z, scale = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * scale, 0.12 * scale, 1.1 * scale, 10), new THREE.MeshStandardMaterial({ color: 0x8b5f35, roughness: 0.8 }));
  trunk.position.set(x, 0.55 * scale, z);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.62 * scale, 16, 12), new THREE.MeshStandardMaterial({ color: 0x2f8f50, roughness: 0.86 }));
  crown.position.set(x, 1.28 * scale, z);
  plant.add(trunk, crown);
}

function addFenceSegment(x1, x2, z, y = 0.82) {
  const railTop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, Math.abs(x2 - x1), 8), mats.fence);
  railTop.rotation.z = Math.PI / 2;
  railTop.position.set((x1 + x2) / 2, y, z);
  plant.add(railTop);
  const railMid = railTop.clone();
  railMid.position.y = y - 0.38;
  plant.add(railMid);
  for (let x = x1; x <= x2; x += 2.4) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8), mats.fence);
    post.position.set(x, 0.48, z);
    plant.add(post);
  }
}

const basinGroup = new THREE.Group();
plant.add(basinGroup);

const basins = [
  { key: "anaerobic", name: "厌氧区", x: -8.2, color: 0xd38bff },
  { key: "aerobic", name: "好氧区", x: 0, color: 0x53d8cf },
  { key: "anoxic", name: "缺氧区", x: 8.2, color: 0x8fe388 }
].map((zone) => {
  const group = new THREE.Group();
  group.userData = { zone: zone.name };

  addBox(group, `${zone.name}-foundation`, [7.85, 0.36, 10.65], [zone.x, 0.18, -1.5], mats.concreteDark, { zone: zone.name });
  addBox(group, `${zone.name}-front-wall`, [7.85, 3.2, 0.28], [zone.x, 1.65, 3.95], mats.concrete, { zone: zone.name });
  addBox(group, `${zone.name}-back-wall`, [7.85, 3.2, 0.28], [zone.x, 1.65, -6.95], mats.concrete, { zone: zone.name });
  addBox(group, `${zone.name}-front-acrylic`, [7.35, 2.5, 0.06], [zone.x, 1.85, 4.12], mats.acrylic, { zone: `${zone.name} 透明观察窗` });
  addBox(group, `${zone.name}-back-acrylic`, [7.35, 2.5, 0.06], [zone.x, 1.85, -7.12], mats.acrylic, { zone: `${zone.name} 透明观察窗` });
  addBox(group, `${zone.name}-left-wall`, [0.28, 3.2, 10.65], [zone.x - 3.92, 1.65, -1.5], mats.concrete, { zone: zone.name });
  addBox(group, `${zone.name}-right-wall`, [0.28, 3.2, 10.65], [zone.x + 3.92, 1.65, -1.5], mats.concrete, { zone: zone.name });
  addBox(group, `${zone.name}-walkway`, [7.95, 0.16, 0.88], [zone.x, 3.34, 4.55], mats.concreteDark, { zone: zone.name });
  addRail(group, zone.x - 3.55, zone.x + 3.55, 4.92);
  addRail(group, zone.x - 3.55, zone.x + 3.55, 4.22);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.1, 10), mats[zone.key]);
  tank.position.set(zone.x, 1.55, -1.5);
  tank.castShadow = true;
  tank.receiveShadow = true;
  tank.userData = { zone: zone.name };
  group.add(tank);

  const water = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.38, 9.6), mats.water);
  water.position.set(zone.x, 2.62, -1.5);
  water.userData = { zone: zone.name };
  group.add(water);
  addBoltGrid(group, zone.x);

  for (let b = -2.2; b <= 2.2; b += 2.2) {
    const baffle = addBox(group, `${zone.name}-baffle-${b}`, [0.16, 2.15, 7.8], [zone.x + b, 1.55, -1.5], mats.concreteDark, { zone: zone.name });
    baffle.material = mats.concreteDark;
  }

  if (zone.key === "aerobic") {
    for (let row = -3.2; row <= 3.2; row += 1.6) {
      const header = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 5.6, 12), mats.pipeBlue);
      header.rotation.z = Math.PI / 2;
      header.position.set(zone.x, 0.72, row - 1.5);
      group.add(header);
      for (let x = -2.4; x <= 2.4; x += 1.2) {
        addCylinder(group, "曝气盘", 0.22, 0.22, 0.055, [zone.x + x, 0.76, row - 1.5], mats.metal, 24, { equipment: "曝气盘组" });
      }
    }
  } else {
    for (let m = -2.1; m <= 2.1; m += 4.2) {
      const mixer = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 12), mats.metal);
      mast.position.y = 1.25;
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), mats.metal);
      hub.position.y = 0.62;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.05, 0.16), mats.pipeBlue);
      blade.position.y = 0.62;
      mixer.add(mast, hub, blade);
      mixer.position.set(zone.x + m, 0.5, -1.45);
      mixer.userData = { equipment: zone.key === "anaerobic" ? "厌氧搅拌机" : "缺氧推流器" };
      group.add(mixer);
      equipments.push(mast, hub, blade);
    }
  }

  const label = makeLabel(zone.name, zone.color);
  label.position.set(zone.x, 4.3, -6.7);
  group.add(label);

  basinGroup.add(group);
  return { ...zone, group, tank, water };
});

addBox(plant, "进水渠道", [5.2, 0.7, 13.2], [-18.8, 0.36, -1.8], mats.concreteDark, { equipment: "进水渠道" });
addBox(plant, "渠道水面", [4.65, 0.16, 12.5], [-18.8, 0.82, -1.8], mats.waterDark);
addScreenUnit("coarse-screen", -18.8, -4.95, 0.42, 0xf7d96a, "粗格栅");
addScreenUnit("fine-screen", -18.8, -3.45, 0.2, 0x9ce9e4, "细格栅");
addDebrisField();
addBox(plant, "沉砂渠", [4.7, 0.62, 2.2], [-18.8, 0.55, -0.65], mats.concrete, { equipment: "曝气沉砂渠" });
addBox(plant, "沉砂渠水面", [4.25, 0.12, 1.8], [-18.8, 0.92, -0.65], mats.waterDark, { equipment: "沉砂渠水面" });
addBox(plant, "砂斗", [1.05, 0.32, 0.82], [-17.7, 0.32, -0.65], mats.debris, { equipment: "沉砂斗" });
const primaryGroup = new THREE.Group();
const primaryOuter = addCylinder(primaryGroup, "初沉池外壁", 3.6, 3.6, 1.18, [-15.8, 0.74, 1.9], mats.concrete, 72, { equipment: "初沉池" });
const primaryWater = addCylinder(primaryGroup, "初沉池水面", 3.18, 3.18, 0.1, [-15.8, 1.38, 1.9], mats.waterDark, 72, { equipment: "初沉池水面" });
const primaryBridge = addBox(primaryGroup, "初沉池刮泥桥", [7.2, 0.12, 0.18], [-15.8, 1.68, 1.9], mats.rail, { equipment: "初沉池刮泥机" });
const primaryHopper = addCylinder(primaryGroup, "初沉污泥斗", 0.82, 1.48, 0.82, [-15.8, 0.2, 1.9], mats.debris, 36, { equipment: "初沉污泥斗" });
const primaryLabel = makeLabel("初沉池", 0xf7d96a);
primaryLabel.position.set(-15.8, 2.75, -1.65);
primaryLabel.scale.set(2.15, 0.64, 1);
primaryGroup.add(primaryLabel);
plant.add(primaryGroup);
equipments.push(primaryOuter, primaryWater, primaryBridge, primaryHopper);
addCylinder(plant, "配水井", 1.35, 1.35, 1.25, [-13.6, 0.75, -6.2], mats.concrete, 48, { equipment: "配水井" });
addCylinder(plant, "配水井水面", 1.12, 1.12, 0.08, [-13.6, 1.42, -6.2], mats.waterDark, 48, { equipment: "配水井" });
addBuilding("提升泵房", -19.2, 7.6, 4.8, 3.5, 2.7, "提升泵房");
addBuilding("鼓风机房", -6.8, 13.3, 6.4, 3.3, 2.4, "鼓风机房");
addBuilding("加药间", 5.7, 13.1, 4.6, 3.0, 2.1, "加药间");

const clarifierGroup = new THREE.Group();
const clarifierOuter = addCylinder(clarifierGroup, "二沉池外壁", 4.1, 4.1, 1.45, [18.6, 0.88, -1.9], mats.concrete, 72, { equipment: "二沉池" });
const clarifierWater = addCylinder(clarifierGroup, "二沉池水面", 3.7, 3.7, 0.12, [18.6, 1.65, -1.9], mats.waterDark, 72);
const clarifierBridge = addBox(clarifierGroup, "二沉池刮泥桥", [8.1, 0.13, 0.22], [18.6, 1.95, -1.9], mats.rail, { equipment: "二沉池刮泥机" });
const clarifierHub = addCylinder(clarifierGroup, "二沉池中心筒", 0.52, 0.52, 0.72, [18.6, 2.02, -1.9], mats.metal, 32, { equipment: "中心导流筒" });
const clarifierLabel = makeLabel("二沉池", 0x9ce9e4);
clarifierLabel.position.set(18.6, 3.25, -6.7);
clarifierLabel.scale.set(2.4, 0.72, 1);
clarifierGroup.add(clarifierLabel);
plant.add(clarifierGroup);
equipments.push(clarifierOuter, clarifierBridge, clarifierHub);

addBox(plant, "接触消毒渠", [6.0, 0.8, 2.2], [24.2, 0.58, 3.8], mats.concrete, { equipment: "接触消毒渠" });
addBox(plant, "消毒渠水面", [5.55, 0.12, 1.72], [24.2, 1.04, 3.8], mats.waterDark, { equipment: "消毒渠水面" });
for (let x = 21.8; x <= 26.2; x += 1.1) {
  addBox(plant, "消毒渠折流墙", [0.12, 0.72, 1.45], [x, 0.86, 3.8], mats.concreteDark, { equipment: "消毒渠折流墙" });
}
const outfall = addBox(plant, "达标排放口", [1.1, 0.65, 1.1], [27.4, 0.42, 3.8], mats.pipeBlue, { equipment: "达标排放口" });
outfall.rotation.z = Math.PI / 2;

const sludgeThickener = new THREE.Group();
const thickenerOuter = addCylinder(sludgeThickener, "污泥浓缩池", 2.15, 2.15, 1.1, [21.8, 0.68, 8.2], mats.concrete, 54, { equipment: "污泥浓缩池" });
const thickenerWater = addCylinder(sludgeThickener, "污泥浓缩池泥面", 1.82, 1.82, 0.1, [21.8, 1.28, 8.2], new THREE.MeshPhysicalMaterial({ color: 0x6c513c, transparent: true, opacity: 0.72, roughness: 0.4 }), 54, { equipment: "浓缩污泥" });
const thickenerLabel = makeLabel("污泥浓缩", 0xcaa175);
thickenerLabel.position.set(21.8, 2.5, 8.2);
thickenerLabel.scale.set(2.25, 0.68, 1);
sludgeThickener.add(thickenerLabel);
plant.add(sludgeThickener);
equipments.push(thickenerOuter, thickenerWater);

const mainWaterRoute = [
  [-24, 1.08, -6.2],
  [-18.8, 1.08, -5.0],
  [-18.8, 1.08, -3.45],
  [-18.8, 1.08, -0.65],
  [-15.8, 1.48, 1.9],
  [-18.8, 1.65, 6.8],
  [-13.6, 1.65, -6.2],
  [-8.2, 2.85, -5.2],
  [0, 2.85, -5.2],
  [8.2, 2.85, -5.2],
  [18.6, 1.95, -1.9],
  [24.2, 1.18, 3.8],
  [27.4, 1.02, 3.8]
];
const internalRecycleRoute = [
  [2.8, 3.05, 3.8],
  [8.2, 3.05, 3.8],
  [8.2, 2.55, -1.5]
];
const rasRoute = [
  [18.6, 1.2, -1.9],
  [18.6, 1.2, 6.6],
  [-8.2, 1.25, 6.6],
  [-8.2, 2.35, 3.6]
];
const wasRoute = [
  [18.6, 1.2, -1.9],
  [18.6, 1.2, 8.2],
  [21.8, 1.2, 8.2]
];
const primarySludgeRoute = [
  [-15.8, 1.02, 1.9],
  [-15.8, 0.95, 8.2],
  [21.8, 1.15, 8.2]
];
const airRoute = [
  [-6.8, 2.8, 13.3],
  [-4.2, 2.8, 6.0],
  [0, 2.8, 3.8],
  [0, 1.0, -1.5]
];
addRouteLine("主水线", mainWaterRoute, mats.routeMain, 0.03);
addRouteLine("内回流线", internalRecycleRoute, mats.routeRecycle, 0.42);
addRouteLine("污泥回流线", rasRoute, mats.routeSludge, -0.08);
addRouteLine("剩余污泥线", wasRoute, mats.routeSludge, -0.08);
addRouteLine("初沉污泥线", primarySludgeRoute, mats.routeSludge, -0.08);
addRouteLine("空气管线", airRoute, mats.routeAir, 0.7);
addRouteArrows(mainWaterRoute, mats.arrow, 2);
const mainWaterComets = createFlowComets("主水连续流", mainWaterRoute, 30, 0xd9ffff, 0.095, 0.22, 0.047, "water");
const recycleComets = createFlowComets("硝化液内回流", internalRecycleRoute, 12, 0x47e58f, 0.075, 0.55, 0.058, "recycle");
const rasComets = createFlowComets("污泥回流", rasRoute, 13, 0xb78352, 0.125, -0.02, 0.038, "sludge");
const wasComets = createFlowComets("剩余污泥流", wasRoute, 7, 0x7a5037, 0.14, -0.02, 0.028, "sludge");
const primarySludgeComets = createFlowComets("初沉污泥流", primarySludgeRoute, 8, 0x8a6848, 0.13, -0.02, 0.026, "sludge");
const airComets = createFlowComets("曝气空气流", airRoute, 16, 0x7ecbff, 0.06, 0.82, 0.092, "air");
addLegendPost("亮白：主水流", -24.2, 13.8, 0xd9ffff);
addLegendPost("绿：硝化液内回流", -24.2, 12.6, 0x47e58f);
addLegendPost("棕：污泥回流/排泥", -24.2, 11.4, 0xb78352);
addLegendPost("蓝：曝气空气", -24.2, 10.2, 0x7ecbff);
addRouteTag("主水流：进水→AOA→二沉→消毒出水", 2.5, 3.55, -8.1, 0xd9ffff);
addRouteTag("硝化液内回流", 6.4, 4.3, 4.2, 0x47e58f);
addRouteTag("RAS 污泥回流", 5.0, 1.95, 6.9, 0xb78352);
addRouteTag("曝气空气管", -2.4, 4.05, 6.1, 0x7ecbff);
addRouteTag("WAS 剩余污泥", 20.5, 1.95, 9.5, 0x7a5037);
addRouteTag("初沉污泥", -7.8, 1.85, 8.4, 0x8a6848);

addSensor("COD", -20.9, -5.8, 0xf7d96a);
addSensor("DO", 0.6, -3.8, 0x9ce9ff);
addSensor("ORP", 8.7, -3.8, 0x8fe388);
addSensor("TN", 24.2, 1.8, 0xf7d96a);
addSkidFrame("AOA实验装置总机架", 0, -1.5, 24.8, 12.4);
addSkidFrame("预处理机架", -18.8, -1.8, 5.8, 13.8);
addValve("V-01 进水阀", -21.6, 1.34, -5.9, Math.PI / 2);
addValve("V-02 厌氧进水阀", -11.6, 2.42, -5.2, 0);
addValve("V-03 好氧曝气阀", -2.4, 3.08, 4.4, 0);
addValve("V-04 内回流阀", 7.2, 3.62, 4.0, Math.PI / 2);
addValve("V-05 污泥回流阀", 11.8, 1.36, 6.6, Math.PI / 2);
addValve("V-06 排泥阀", 19.4, 1.34, 8.2, 0);
addSamplingTap("S1 厌氧取样", -8.2, 4.05, 0xd38bff);
addSamplingTap("S2 好氧取样", 0, 4.05, 0x53d8cf);
addSamplingTap("S3 缺氧取样", 8.2, 4.05, 0x8fe388);
addSamplingTap("S4 二沉出水", 18.6, 1.9, 0xf7d96a);
addDimensionLine("AOA 池组 L≈24m", [-12.3, 3.65, -8.0], [12.3, 3.65, -8.0], [0, 0.35, 0]);
addDimensionLine("单格 B≈7.2m", [-11.8, 3.35, 4.95], [-4.6, 3.35, 4.95], [0, 0.25, 0.25]);

addBuilding("PLC 控制柜", 13.2, 12.7, 2.3, 1.2, 2.3, "PLC 控制柜");
addRouteTag("加工图纸参考：透明池体 + 不锈钢机架 + 阀门/取样口", 4.8, 5.1, -9.2, 0xe9fbf5);

for (let x = -16; x <= 16; x += 4) addArrow(plant, x, -8.2, 0);
for (let z = -5.6; z <= 3.2; z += 2.2) addArrow(plant, -18.8, z, Math.PI / 2);

function makeLabel(text, color) {
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 320;
  labelCanvas.height = 96;
  const ctx = labelCanvas.getContext("2d");
  ctx.fillStyle = "rgba(2, 15, 17, 0.78)";
  ctx.fillRect(0, 0, 320, 96);
  ctx.strokeStyle = `#${color.toString(16).padStart(6, "0")}`;
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 314, 90);
  ctx.fillStyle = "#e9fbf5";
  ctx.font = "bold 34px Microsoft YaHei, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 160, 50);
  const texture = new THREE.CanvasTexture(labelCanvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.scale.set(3.6, 1.08, 1);
  return sprite;
}

function makeBillboard(text, color = 0xffffff, width = 260, height = 92) {
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = width;
  labelCanvas.height = height;
  const ctx = labelCanvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "rgba(3, 13, 15, 0.72)";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = `#${color.toString(16).padStart(6, "0")}`;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 34px Microsoft YaHei, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2 + 2);
  const texture = new THREE.CanvasTexture(labelCanvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(width / 90, height / 90, 1);
  sprite.userData.baseY = 0;
  return sprite;
}

function pipeBetween(x1, x2, z, y = 2.15) {
  const len = Math.abs(x2 - x1);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, len, 24), mats.pipe);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set((x1 + x2) / 2, y, z);
  pipe.castShadow = true;
  plant.add(pipe);
  return pipe;
}

pipeBetween(-21, 21, -7);
pipeBetween(-4.4, 4.4, 4.2, 2.45);

function addEquipment(name, x, z, color = 0x9cb8b4) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.9, 32), mats.metal);
  base.position.set(x, 0.5, z);
  base.castShadow = true;
  base.userData = { equipment: name };
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.7, 1.55), new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.32 }));
  top.position.set(x, 1.25, z);
  top.castShadow = true;
  top.userData = { equipment: name };
  plant.add(base, top);
  equipments.push(base, top);
}

addEquipment("鼓风机 B-02", -2.4, 10.4, 0x77d7d0);
addEquipment("污泥回流泵 P-01", 4.5, 10.5, 0x8fe388);
addEquipment("推流搅拌机 M-03", 10.7, 3.2, 0xf7b955);

for (let i = 0; i < 14; i += 1) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 10), mats.metal);
  pole.position.set(-19 + i * 3, 1.15, 11.9);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshStandardMaterial({ color: 0xfff1b8, emissive: 0xf6bd4c, emissiveIntensity: 0.8 }));
  head.position.set(pole.position.x, 2.35, 11.9);
  plant.add(pole, head);
}

const flowLines = [];
for (let i = 0; i < 90; i += 1) {
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0x8ff4ff, transparent: true, opacity: 0.82 }));
  dot.userData.phase = i / 90;
  plant.add(dot);
  flowLines.push(dot);
}

const processGroup = new THREE.Group();
plant.add(processGroup);

const processPathMat = new THREE.LineBasicMaterial({ color: 0xf7d96a, transparent: true, opacity: 0.72 });
const processPath = new THREE.Line(new THREE.BufferGeometry(), processPathMat);
processGroup.add(processPath);

const processMarker = new THREE.Mesh(
  new THREE.SphereGeometry(0.28, 24, 24),
  new THREE.MeshStandardMaterial({ color: 0xffdd64, emissive: 0x8c6100, emissiveIntensity: 0.85, roughness: 0.24 })
);
processMarker.userData = { phase: 0 };
processGroup.add(processMarker);

const processPulse = new THREE.Mesh(
  new THREE.RingGeometry(0.38, 0.56, 32),
  new THREE.MeshBasicMaterial({ color: 0xffdd64, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
);
processPulse.rotation.x = -Math.PI / 2;
processGroup.add(processPulse);

const gasSprites = [];
for (let i = 0; i < 12; i += 1) {
  const sprite = makeBillboard("N₂", 0x8fe388, 170, 74);
  sprite.visible = false;
  sprite.userData = { seed: Math.random() * Math.PI * 2, offset: i };
  processGroup.add(sprite);
  gasSprites.push(sprite);
}

function createParticles(count, color, zoneX, spreadZ, size) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = [];
  for (let i = 0; i < count; i += 1) {
    const x = zoneX + (Math.random() - 0.5) * 5.8;
    const y = 1.4 + Math.random() * 2.1;
    const z = -1.5 + (Math.random() - 0.5) * spreadZ;
    positions.set([x, y, z], i * 3);
    seeds.push(Math.random() * Math.PI * 2);
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.8, depthWrite: false });
  const points = new THREE.Points(geometry, material);
  points.userData = { base: positions.slice(), seeds };
  plant.add(points);
  return points;
}

const anaerobicParticles = createParticles(220, 0xd38bff, -8.2, 8.4, 0.08);
const aerobicBubbles = createParticles(360, 0xbefcff, 0, 8.8, 0.065);
const anoxicBubbles = createParticles(180, 0xd9ffd0, 8.2, 8.6, 0.055);
const particleSystems = [anaerobicParticles, aerobicBubbles, anoxicBubbles];

const alertBeacon = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.2, 32), mats.alert);
alertBeacon.position.set(8.2, 4.6, -1.5);
alertBeacon.visible = true;
scene.add(alertBeacon);

const dom = {
  transparentToggle: document.querySelector("#transparentToggle"),
  particlesToggle: document.querySelector("#particlesToggle"),
  resetCamera: document.querySelector("#resetCamera"),
  modeButtons: [...document.querySelectorAll("[data-mode]")],
  playProcess: document.querySelector("#playProcess"),
  nextProcess: document.querySelector("#nextProcess"),
  processStepName: document.querySelector("#processStepName"),
  processDescription: document.querySelector("#processDescription"),
  processFormula: document.querySelector("#processFormula"),
  processDots: document.querySelector("#processDots"),
  focusButtons: [...document.querySelectorAll("[data-focus]")],
  flowInput: document.querySelector("#flowInput"),
  returnInput: document.querySelector("#returnInput"),
  recycleInput: document.querySelector("#recycleInput"),
  doInput: document.querySelector("#doInput"),
  flowValue: document.querySelector("#flowValue"),
  returnValue: document.querySelector("#returnValue"),
  recycleValue: document.querySelector("#recycleValue"),
  doValue: document.querySelector("#doValue"),
  flowMetric: document.querySelector("#flowMetric"),
  tnMetric: document.querySelector("#tnMetric"),
  alarmPill: document.querySelector("#alarmPill"),
  zoneName: document.querySelector("#zoneName"),
  cameraMode: document.querySelector("#cameraMode"),
  scoreValue: document.querySelector("#scoreValue"),
  suggestionText: document.querySelector("#suggestionText"),
  equipmentCard: document.querySelector("#equipmentCard"),
  faultButton: document.querySelector("#faultButton")
};

const focusPresets = {
  overview: { target: [1.5, 2.4, -1.4], distance: 31, mode: "overview", label: "360° 巡航" },
  pretreat: { target: [-18.6, 1.6, -3.1], distance: 11, mode: "overview", label: "预处理查看" },
  primary: { target: [-15.8, 1.7, 1.9], distance: 10.5, mode: "overview", label: "初沉池查看" },
  aoa: { target: [0, 2.4, -1.5], distance: 16, mode: "micro", label: "AOA 池查看" },
  secondary: { target: [18.6, 1.8, -1.9], distance: 11, mode: "overview", label: "二沉池查看" },
  disinfection: { target: [24.5, 1.3, 3.8], distance: 9, mode: "overview", label: "出水查看" },
  sludge: { target: [18.8, 1.2, 8.2], distance: 16, mode: "overview", label: "污泥线查看" }
};

function interpolateRoute(route, t) {
  if (route.length === 1) return new THREE.Vector3(...route[0]);
  const segments = route.length - 1;
  const scaled = Math.min(segments - 0.0001, Math.max(0, t) * segments);
  const index = Math.floor(scaled);
  const local = scaled - index;
  const a = new THREE.Vector3(...route[index]);
  const b = new THREE.Vector3(...route[index + 1]);
  return a.lerp(b, local);
}

function renderProcessDots() {
  dom.processDots.innerHTML = "";
  processSteps.forEach((step, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.title = step.name;
    button.addEventListener("click", () => setProcessStep(index, true));
    dom.processDots.appendChild(button);
  });
}

function setProcessStep(index, fromUser = false) {
  state.processStep = (index + processSteps.length) % processSteps.length;
  const step = processSteps[state.processStep];
  dom.processStepName.textContent = step.name;
  dom.processDescription.textContent = step.description;
  dom.processFormula.textContent = step.formula;
  [...dom.processDots.children].forEach((dot, dotIndex) => {
    dot.classList.toggle("active", dotIndex === state.processStep);
  });

  const routePoints = step.route.map((point) => new THREE.Vector3(...point));
  processPath.geometry.dispose();
  processPath.geometry = new THREE.BufferGeometry().setFromPoints(routePoints);
  processMarker.userData.phase = 0;

  gasSprites.forEach((sprite, spriteIndex) => {
    const label = step.gas[spriteIndex % Math.max(1, step.gas.length)] || "";
    sprite.visible = step.gas.length > 0;
    if (label) {
      const replacement = makeBillboard(label, label.includes("N") ? 0x8fe388 : label.includes("O₂") ? 0xbefcff : 0xf7d96a, 170, 74);
      sprite.material.map.dispose();
      sprite.material.map = replacement.material.map;
      sprite.material.needsUpdate = true;
    }
    sprite.userData.base = step.focus;
  });

  if (fromUser) {
    activateMode(state.processStep >= 3 && state.processStep <= 5 ? "micro" : "overview");
    flyTo(new THREE.Vector3(...step.focus), state.processStep >= 3 && state.processStep <= 5 ? 14 : 11, step.name.replace(/^[①②③④⑤⑥⑦⑧⑨⑩]\s*/, ""));
  }
}

function advanceProcess() {
  setProcessStep(state.processStep + 1, true);
}

function toggleProcessPlayback() {
  state.processPlaying = !state.processPlaying;
  dom.playProcess.textContent = state.processPlaying ? "Ⅱ" : "▶";
  if (state.processTimer) clearInterval(state.processTimer);
  state.processTimer = state.processPlaying ? setInterval(advanceProcess, 4200) : null;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function flyTo(target, distance = 18, label = "聚焦查看") {
  const targetVector = Array.isArray(target) ? new THREE.Vector3(...target) : target.clone();
  const offset = camera.position.clone().sub(controls.target);
  if (offset.lengthSq() < 0.001) offset.set(16, 10, 16);
  const direction = offset.normalize();
  const targetPosition = targetVector.clone().add(direction.multiplyScalar(distance));
  targetPosition.y = Math.max(targetVector.y + 3.2, targetPosition.y);

  state.manualCamera = true;
  state.cameraFlight = {
    startTime: clock.getElapsedTime(),
    duration: 0.95,
    fromPosition: camera.position.clone(),
    toPosition: targetPosition,
    fromTarget: controls.target.clone(),
    toTarget: targetVector
  };
  dom.cameraMode.textContent = label;
}

function focusObject(object, label = "聚焦查看") {
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();
  flyTo(center, Math.max(7, Math.min(24, size * 1.45)), label);
}

function focusPreset(key) {
  const preset = focusPresets[key];
  if (!preset) return;
  state.mode = preset.mode;
  dom.modeButtons.forEach((button) => button.classList.toggle("active", button.dataset.mode === preset.mode));
  dom.focusButtons.forEach((button) => button.classList.toggle("active", button.dataset.focus === key));
  flyTo(new THREE.Vector3(...preset.target), preset.distance, preset.label);
}

dom.transparentToggle.addEventListener("change", () => {
  state.transparent = dom.transparentToggle.checked;
  for (const basin of basins) {
    basin.tank.material.opacity = state.transparent ? 0.38 : 0.86;
    basin.tank.material.transparent = state.transparent;
  }
});

dom.particlesToggle.addEventListener("change", () => {
  state.particles = dom.particlesToggle.checked;
  particleSystems.forEach((system) => { system.visible = state.particles; });
});

dom.resetCamera.addEventListener("click", () => {
  state.manualCamera = false;
  state.cameraFlight = null;
  state.targetAngle = 0;
  state.mode = "overview";
  activateMode("overview");
});

dom.modeButtons.forEach((button) => {
  button.addEventListener("click", () => activateMode(button.dataset.mode));
});

dom.playProcess.addEventListener("click", toggleProcessPlayback);
dom.nextProcess.addEventListener("click", advanceProcess);
dom.focusButtons.forEach((button) => {
  button.addEventListener("click", () => focusPreset(button.dataset.focus));
});

function activateMode(mode) {
  state.mode = mode;
  state.manualCamera = false;
  state.cameraFlight = null;
  dom.modeButtons.forEach((button) => button.classList.toggle("active", button.dataset.mode === mode));
  dom.cameraMode.textContent = mode === "overview" ? "360° 巡航" : mode === "micro" ? "微观剖面" : "演练视角";
}

controls.addEventListener("start", () => {
  state.cameraFlight = null;
  state.manualCamera = true;
  dom.cameraMode.textContent = "自由查看";
});

function updateProcessFromInputs() {
  state.flow = Number(dom.flowInput.value);
  state.returnRatio = Number(dom.returnInput.value);
  state.recycleRatio = Number(dom.recycleInput.value);
  state.doValue = Number(dom.doInput.value);

  const tn = Math.max(6.8, 10.4 + (state.flow - 12000) / 2100 + (2.1 - state.returnRatio) * 2.8 + Math.abs(state.doValue - 1.65) * 2.3);
  const score = Math.max(52, Math.min(98, Math.round(100 - Math.abs(state.doValue - 1.6) * 11 - Math.abs(state.returnRatio - 1.9) * 8 - Math.max(0, state.flow - 14500) / 550)));
  const doAlarm = state.doValue > 2.4 || state.doValue < 0.55;

  dom.flowValue.textContent = Math.round(state.flow).toString();
  dom.returnValue.textContent = state.returnRatio.toFixed(2);
  dom.recycleValue.textContent = state.recycleRatio.toFixed(2);
  dom.doValue.textContent = state.doValue.toFixed(2);
  dom.flowMetric.textContent = `${Math.round(state.flow).toLocaleString("zh-CN")} m3`;
  dom.tnMetric.textContent = `${tn.toFixed(1)} mg/L`;
  dom.scoreValue.textContent = score.toString();
  dom.alarmPill.textContent = doAlarm ? "DO 超阈值主动告警" : "系统运行稳定";
  dom.alarmPill.style.background = doAlarm
    ? "linear-gradient(135deg, rgba(255, 93, 99, 0.9), rgba(125, 22, 31, 0.84))"
    : "linear-gradient(135deg, rgba(83, 216, 207, 0.82), rgba(22, 96, 91, 0.84))";
  dom.suggestionText.textContent = doAlarm
    ? "建议核查曝气阀门与回流泵联动，优先恢复缺氧段 DO 与硝酸盐负荷平衡。"
    : "参数处于推荐区间，可保持当前回流比并观察出水 TN 趋势。";
  alertBeacon.visible = doAlarm;
}

[dom.flowInput, dom.returnInput, dom.recycleInput, dom.doInput].forEach((input) => {
  input.addEventListener("input", updateProcessFromInputs);
});

dom.faultButton.addEventListener("click", () => {
  dom.doInput.value = "3.1";
  dom.flowInput.value = "16800";
  updateProcessFromInputs();
  activateMode("training");
});

canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...basins.map((b) => b.tank), ...equipments], false);
  if (hits.length) {
    const data = hits[0].object.userData;
    dom.zoneName.textContent = data.zone || data.equipment || "AOA 生化池组";
    canvas.style.cursor = data.equipment ? "pointer" : "default";
  } else {
    dom.zoneName.textContent = "AOA 生化池组";
    canvas.style.cursor = "default";
  }
});

canvas.addEventListener("click", () => {
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects([...equipments, ...basins.map((b) => b.tank)], false)[0];
  if (!hit) return;
  const label = hit.object.userData.equipment || hit.object.userData.zone || "AOA 生化池组";
  state.selectedEquipment = label;
  dom.equipmentCard.querySelector("h2").textContent = label;
  dom.zoneName.textContent = label;
  focusObject(hit.object, "聚焦查看");
});

canvas.addEventListener("dblclick", () => {
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects([...equipments, ...basins.map((b) => b.tank)], false)[0];
  if (hit) {
    const label = hit.object.userData.equipment || hit.object.userData.zone || "AOA 生化池组";
    dom.zoneName.textContent = label;
    focusObject(hit.object, "双击聚焦");
  } else {
    flyTo(new THREE.Vector3(0, 2.5, -1.5), 25, "全局查看");
  }
});

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();
}

function animateParticles(system, elapsed, speed, rise = false) {
  const attr = system.geometry.attributes.position;
  const base = system.userData.base;
  const seeds = system.userData.seeds;
  for (let i = 0; i < attr.count; i += 1) {
    const idx = i * 3;
    const wobble = Math.sin(elapsed * speed + seeds[i]) * 0.18;
    attr.array[idx] = base[idx] + wobble;
    attr.array[idx + 2] = base[idx + 2] + Math.cos(elapsed * speed * 0.75 + seeds[i]) * 0.12;
    if (rise) {
      const y = 1.05 + ((base[idx + 1] + elapsed * speed * 0.22 + seeds[i]) % 2.65);
      attr.array[idx + 1] = y;
    } else {
      attr.array[idx + 1] = base[idx + 1] + Math.cos(elapsed * speed + seeds[i]) * 0.08;
    }
  }
  attr.needsUpdate = true;
}

function animateFlowComets(group, elapsed, reverse = false) {
  const points = group.userData.points;
  const yLift = group.userData.yLift;
  group.children.forEach((comet, index) => {
    const direction = reverse ? -1 : 1;
    const phase = comet.userData.phase + elapsed * comet.userData.speed * direction;
    const position = sampleRoute(points, phase);
    const ahead = sampleRoute(points, phase + 0.008 * direction);
    const bob = comet.userData.kind === "air"
      ? Math.sin(elapsed * 8 + index) * 0.09
      : comet.userData.kind === "sludge"
        ? Math.sin(elapsed * 3 + index) * 0.018
        : Math.sin(elapsed * 5 + index) * 0.035;
    comet.position.set(position.x, position.y + yLift + bob, position.z);
    const dx = ahead.x - position.x;
    const dz = ahead.z - position.z;
    comet.rotation.y = Math.atan2(-dz, dx);
    const pulse = comet.userData.kind === "sludge"
      ? 0.95 + Math.sin(elapsed * 2.8 + index) * 0.08
      : 0.82 + Math.sin(elapsed * 5.5 + index) * 0.16;
    comet.scale.setScalar(pulse);
  });
}

function animate() {
  const elapsed = clock.getElapsedTime();
  const delta = clock.getDelta();
  const step = processSteps[state.processStep];
  const orbitRadius = state.mode === "micro" ? 15 : state.mode === "training" ? 23 : 31;
  const orbitHeight = state.mode === "micro" ? 7.2 : state.mode === "training" ? 10.5 : 15.5;
  state.targetAngle += delta * (state.mode === "overview" ? 0.16 : 0.05);
  const angle = state.mode === "training" ? -0.7 : state.targetAngle;

  if (state.cameraFlight) {
    const t = Math.min(1, (elapsed - state.cameraFlight.startTime) / state.cameraFlight.duration);
    const eased = smoothstep(t);
    camera.position.lerpVectors(state.cameraFlight.fromPosition, state.cameraFlight.toPosition, eased);
    controls.target.lerpVectors(state.cameraFlight.fromTarget, state.cameraFlight.toTarget, eased);
    if (t >= 1) state.cameraFlight = null;
  } else if (!state.manualCamera) {
    camera.position.lerp(new THREE.Vector3(Math.sin(angle) * orbitRadius, orbitHeight, Math.cos(angle) * orbitRadius), 0.035);
    controls.target.lerp(new THREE.Vector3(...step.focus), 0.08);
  }
  controls.update();

  for (const [index, basin] of basins.entries()) {
    const stepFill = state.processStep > index ? step.waterBoost : state.processStep === index + 1 ? step.waterBoost : 0;
    basin.water.position.y = 2.42 + stepFill + Math.sin(elapsed * 0.8 + basin.x) * 0.05 + (state.flow - 12000) / 65000;
  }

  flowLines.forEach((dot) => {
    const phase = (dot.userData.phase + elapsed * 0.075 * (state.flow / 12548)) % 1;
    dot.position.set(-21 + phase * 42, 2.18 + Math.sin(phase * Math.PI * 4) * 0.08, -7);
  });

  animateParticles(anaerobicParticles, elapsed, 1.3, false);
  animateParticles(aerobicBubbles, elapsed, 2.8 + state.doValue * 0.55, true);
  animateParticles(anoxicBubbles, elapsed, 1.6 + state.recycleRatio * 0.18, true);
  animateFlowComets(mainWaterComets, elapsed);
  animateFlowComets(recycleComets, elapsed);
  animateFlowComets(rasComets, elapsed);
  animateFlowComets(wasComets, elapsed);
  animateFlowComets(primarySludgeComets, elapsed);
  animateFlowComets(airComets, elapsed);

  processMarker.userData.phase = (processMarker.userData.phase + delta * 0.18) % 1;
  const markerPosition = interpolateRoute(step.route, processMarker.userData.phase);
  processMarker.position.copy(markerPosition);
  processMarker.scale.setScalar(1 + Math.sin(elapsed * 6) * 0.18);
  processPulse.position.set(markerPosition.x, Math.max(0.18, markerPosition.y - 1.1), markerPosition.z);
  processPulse.scale.setScalar(1.1 + Math.sin(elapsed * 4) * 0.28);
  processPulse.material.opacity = 0.22 + Math.sin(elapsed * 4) * 0.12;

  gasSprites.forEach((sprite, index) => {
    if (!sprite.visible) return;
    const base = sprite.userData.base || step.focus;
    const seed = sprite.userData.seed;
    const rise = ((elapsed * 0.35 + index * 0.13) % 1) * 2.8;
    sprite.position.set(
      base[0] + Math.sin(seed + elapsed + index) * 1.8,
      base[1] + 1.1 + rise,
      base[2] + Math.cos(seed + elapsed * 0.8 + index) * 1.5
    );
    sprite.material.opacity = 0.82 - rise * 0.18;
  });

  alertBeacon.rotation.y += delta * 3.4;
  alertBeacon.material.emissiveIntensity = 0.9 + Math.sin(elapsed * 5) * 0.45;
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

window.addEventListener("resize", resize);
renderProcessDots();
setProcessStep(0);
resize();
updateProcessFromInputs();
animate();

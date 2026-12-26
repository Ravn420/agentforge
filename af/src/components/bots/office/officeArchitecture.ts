import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type {
  BotKanbanItem,
  BotProfile,
  BotsSnapshot,
  BrainEntry,
  KanbanColumn,
  OfficeThemeId,
} from "../../../shared/botTypes";
import {
  DeskSlot,
  OFFICE_DIMS,
  OFFICE_THEMES,
  ResolvedLightingMood,
  Vec2,
  ZONE_POSITIONS,
  getBotAccentColor,
} from "./officeLayout";
import {
  createBrainArchiveTexture,
  createContactShadowTexture,
  createDuskSkyTexture,
  createKanbanBoardTexture,
  createKanbanCardTexture,
  createLoungeRugTexture,
  createMonitorTexture,
  createNameplateTexture,
  createNightSkyTexture,
  createOakParquetTexture,
  createPlasterTexture,
  createStandupScreenTexture,
  createWindowSkyTexture,
} from "./officeTextures";

export interface OfficeLightingRig {
  envTarget: THREE.WebGLRenderTarget;
  pmremGenerator: THREE.PMREMGenerator;
  hemi: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
}

export interface OfficeSceneHandles {
  root: THREE.Group;
  clickProxies: THREE.Object3D[];
  getCardProxies: () => THREE.Object3D[];
  deskGroups: THREE.Group[];
  mcpLeds: THREE.MeshStandardMaterial[];
  approvalLampMat: THREE.MeshStandardMaterial;
  janitorLampMat: THREE.MeshStandardMaterial;
  updateKanban: (items: BotKanbanItem[], bots: BotProfile[]) => void;
  updateBrainArchive: (entries: BrainEntry[]) => void;
  updateStandupScreen: (snapshot: BotsSnapshot) => void;
  updateMcpStatus: (healthy: boolean, activeConcurrent: number) => void;
  updateApprovalsBadge: (pendingCount: number) => void;
  updateJanitorBadge: (residualCount: number) => void;
  updateGymActive: (active: boolean) => void;
  syncDesksForBots: (bots: BotProfile[], slots: DeskSlot[]) => void;
  applyPodPositions: (slots: DeskSlot[]) => void;
  setChairPulledOut: (deskIndex: number, pulledOut: boolean, dt: number) => void;
  setEditGridVisible: (visible: boolean) => void;
  applyStudioTheme: (themeId: OfficeThemeId) => void;
  applyLightingMood: (mood: ResolvedLightingMood, scene: THREE.Scene, lighting: OfficeLightingRig) => void;
  spawnHandoffArc: (from: Vec2, to: Vec2, colorHex?: number) => void;
  updateTransientEffects: (dt: number) => boolean;
  dispose: () => void;
}

function hexString(num: number): string {
  return `#${num.toString(16).padStart(6, "0")}`;
}

export function setupOfficeLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): OfficeLightingRig {
  scene.background = new THREE.Color(0xdce5ef);
  scene.fog = new THREE.Fog(0xdce5ef, 28, 58);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  const hemi = new THREE.HemisphereLight(0xeef5ff, 0xa89278, 0.95);
  hemi.position.set(0, 14, 0);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
  keyLight.position.set(-14, 18, 12);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -15;
    keyLight.shadow.camera.right = 15;
    keyLight.shadow.camera.top = 13;
    keyLight.shadow.camera.bottom = -13;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.radius = 2.5;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc7dcf5, 0.7);
  rimLight.position.set(16, 10, -14);
  scene.add(rimLight);

  return { envTarget, pmremGenerator, hemi, keyLight, rimLight };
}

function addProxyBox(
  parent: THREE.Object3D,
  size: [number, number, number],
  pos: [number, number, number],
  userData: Record<string, unknown>,
  clickProxies: THREE.Object3D[]
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    visible: false,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.userData = userData;
  mesh.layers.set(1);
  parent.add(mesh);
  clickProxies.push(mesh);
  return mesh;
}

function buildPlanter(
  scale: number,
  sharedMats: {
    ceramic: THREE.Material;
    soil: THREE.Material;
    stem: THREE.Material;
    leafDark: THREE.Material;
    leafLight: THREE.Material;
    shadowMat: THREE.Material;
  }
): THREE.Group {
  const g = new THREE.Group();

  // Ground contact shadow
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), sharedMats.shadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  g.add(sh);

  // Tapered ceramic planter (LatheGeometry)
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.32, 0.56),
    new THREE.Vector2(0.34, 0.62),
    new THREE.Vector2(0.28, 0.62),
    new THREE.Vector2(0.26, 0.55),
    new THREE.Vector2(0, 0.55),
  ];
  const potGeo = new THREE.LatheGeometry(pts, 18);
  const pot = new THREE.Mesh(potGeo, sharedMats.ceramic);
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);

  // Soil disc
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 16), sharedMats.soil);
  soil.position.y = 0.56;
  g.add(soil);

  // 3 multi-angle curved stems + layered foliage blades
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.16, 0.16, 0.09, 0.42);
  leafShape.quadraticCurveTo(0, 0.54, -0.09, 0.42);
  leafShape.quadraticCurveTo(-0.16, 0.16, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 6);

  const stems = [
    { h: 0.72, tiltX: 0.12, tiltZ: -0.1, rotY: 0.2 },
    { h: 0.92, tiltX: -0.08, tiltZ: 0.12, rotY: 2.3 },
    { h: 0.6, tiltX: 0.16, tiltZ: 0.14, rotY: 4.1 },
  ];
  stems.forEach((s, idx) => {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.026, s.h, 8),
      sharedMats.stem
    );
    stem.position.set(Math.sin(s.rotY) * 0.06, 0.56 + s.h / 2, Math.cos(s.rotY) * 0.06);
    stem.rotation.set(s.tiltX, s.rotY, s.tiltZ);
    stem.castShadow = true;
    g.add(stem);

    for (let l = 0; l < 3; l++) {
      const leaf = new THREE.Mesh(
        leafGeo,
        (idx + l) % 2 === 0 ? sharedMats.leafDark : sharedMats.leafLight
      );
      const a = s.rotY + l * 2.1;
      leaf.position.set(
        Math.sin(s.rotY) * 0.09 + Math.sin(a) * 0.08,
        0.58 + s.h * (0.68 + l * 0.13),
        Math.cos(s.rotY) * 0.09 + Math.cos(a) * 0.08
      );
      leaf.rotation.set(-0.75 + (l % 2) * 0.22, a, 0.1);
      leaf.scale.setScalar(0.85 + l * 0.12);
      leaf.castShadow = true;
      g.add(leaf);
    }
  });

  g.scale.setScalar(scale);
  return g;
}

function buildDeskStation(
  slot: DeskSlot,
  anisotropy: number,
  sharedMats: {
    oak: THREE.Material;
    darkMetal: THREE.Material;
    brushedAlum: THREE.Material;
    chairFabric: THREE.Material;
    plasticDark: THREE.Material;
    lampGlow: THREE.Material;
    mug: THREE.Material;
    shadowMat: THREE.Material;
  },
  trackTexture: (t: THREE.CanvasTexture) => void,
  clickProxies: THREE.Object3D[]
): {
  group: THREE.Group;
  nameplateMat: THREE.MeshStandardMaterial;
  screenMatL: THREE.MeshStandardMaterial;
  screenMatR: THREE.MeshStandardMaterial;
  proxy: THREE.Mesh;
  chairGroup: THREE.Group;
} {
  const g = new THREE.Group();
  g.position.set(slot.position.x, 0, slot.position.z);
  g.rotation.y = slot.rotationY;

  // Soft contact shadow
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 1.85), sharedMats.shadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.set(0, 0.02, 0.12);
  g.add(sh);

  // Steel A-frame desk legs
  const legGeo = new THREE.BoxGeometry(0.06, 0.72, 0.06);
  [
    [-0.92, 0.36, -0.34],
    [-0.92, 0.36, 0.34],
    [0.92, 0.36, -0.34],
    [0.92, 0.36, 0.34],
  ].forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, sharedMats.darkMetal);
    leg.position.set(lx, ly, lz);
    leg.castShadow = true;
    g.add(leg);
  });

  // Steel side rails + rear crossbeam
  const railGeo = new THREE.BoxGeometry(0.05, 0.05, 0.68);
  [-0.92, 0.92].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, sharedMats.darkMetal);
    rail.position.set(rx, 0.08, 0);
    g.add(rail);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.05, 0.05), sharedMats.darkMetal);
  beam.position.set(0, 0.56, -0.34);
  g.add(beam);

  // Tabletop (beveled feel via layered lip)
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.06, 0.92), sharedMats.oak);
  top.position.set(0, 0.75, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  // Front privacy/modesty screen panel (slight contrast)
  const modesty = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 0.03), sharedMats.chairFabric);
  modesty.position.set(0, 0.92, -0.43);
  modesty.castShadow = true;
  g.add(modesty);

  // Monitor stand + dual angled displays
  const standBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.02, 0.18),
    sharedMats.brushedAlum
  );
  standBase.position.set(0, 0.79, -0.2);
  g.add(standBase);
  const standPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.026, 0.28, 10),
    sharedMats.brushedAlum
  );
  standPost.position.set(0, 0.92, -0.24);
  g.add(standPost);

  const defaultTexL = createMonitorTexture(0, "#38bdf8", anisotropy);
  const defaultTexR = createMonitorTexture(1, "#38bdf8", anisotropy);
  trackTexture(defaultTexL);
  trackTexture(defaultTexR);

  const screenMatL = new THREE.MeshStandardMaterial({
    map: defaultTexL,
    roughness: 0.22,
    metalness: 0.05,
    emissive: 0x0f172a,
    emissiveMap: defaultTexL,
    emissiveIntensity: 0.45,
  });
  const screenMatR = new THREE.MeshStandardMaterial({
    map: defaultTexR,
    roughness: 0.22,
    metalness: 0.05,
    emissive: 0x0f172a,
    emissiveMap: defaultTexR,
    emissiveIntensity: 0.45,
  });

  const makeMonitor = (x: number, rotY: number, mat: THREE.MeshStandardMaterial) => {
    const mg = new THREE.Group();
    mg.position.set(x, 1.07, -0.17);
    mg.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.03), sharedMats.plasticDark);
    body.castShadow = true;
    mg.add(body);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.32), mat);
    panel.position.z = 0.017;
    mg.add(panel);
    g.add(mg);
  };
  makeMonitor(-0.3, 0.14, screenMatL);
  makeMonitor(0.3, -0.14, screenMatR);

  // Keyboard + mouse pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.008, 0.26), sharedMats.plasticDark);
  pad.position.set(0, 0.785, 0.16);
  g.add(pad);
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.14), sharedMats.brushedAlum);
  kb.position.set(-0.06, 0.798, 0.15);
  g.add(kb);
  const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.022, 0.095), sharedMats.brushedAlum);
  mouse.position.set(0.24, 0.796, 0.15);
  g.add(mouse);

  // Architect desk lamp
  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.025, 14),
    sharedMats.darkMetal
  );
  lampBase.position.set(-0.78, 0.79, -0.14);
  g.add(lampBase);
  const lampArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8),
    sharedMats.darkMetal
  );
  lampArm.position.set(-0.76, 0.99, -0.14);
  lampArm.rotation.z = -0.18;
  g.add(lampArm);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.1, 14),
    sharedMats.lampGlow
  );
  lampShade.position.set(-0.68, 1.18, -0.1);
  lampShade.rotation.z = -0.35;
  g.add(lampShade);

  // Ceramic coffee mug
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.032, 0.082, 12),
    sharedMats.mug
  );
  mug.position.set(0.76, 0.822, 0.16);
  g.add(mug);

  // Nameplate plaque on desk front corner
  const plateTex = createNameplateTexture("Open Desk", "Available", "#64748b", anisotropy);
  trackTexture(plateTex);
  const nameplateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.42,
    metalness: 0.05,
  });
  const plateStand = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.03), sharedMats.darkMetal);
  plateStand.position.set(0.68, 0.845, -0.26);
  plateStand.rotation.x = -0.22;
  g.add(plateStand);
  const plateFace = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.115), nameplateMat);
  plateFace.position.set(0.68, 0.847, -0.242);
  plateFace.rotation.x = -0.22;
  g.add(plateFace);

  // Ergonomic swivel chair
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0, 0, 0.78);
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.28), sharedMats.darkMetal);
    spoke.position.set(Math.sin(a) * 0.14, 0.055, Math.cos(a) * 0.14);
    spoke.rotation.y = a;
    chairGroup.add(spoke);
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.025, 8),
      sharedMats.plasticDark
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(Math.sin(a) * 0.25, 0.028, Math.cos(a) * 0.25);
    chairGroup.add(wheel);
  }
  const piston = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.036, 0.38, 10),
    sharedMats.brushedAlum
  );
  piston.position.y = 0.24;
  chairGroup.add(piston);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.075, 0.48), sharedMats.chairFabric);
  seat.position.y = 0.45;
  seat.castShadow = true;
  chairGroup.add(seat);
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.04), sharedMats.darkMetal);
  spine.position.set(0, 0.65, 0.23);
  spine.rotation.x = -0.12;
  chairGroup.add(spine);
  const backrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.44, 0.055),
    sharedMats.chairFabric
  );
  backrest.position.set(0, 0.78, 0.24);
  backrest.rotation.x = -0.08;
  backrest.castShadow = true;
  chairGroup.add(backrest);
  g.add(chairGroup);

  const proxy = addProxyBox(
    g,
    [2.1, 1.5, 1.6],
    [0, 0.75, 0.22],
    { kind: "desk", deskIndex: slot.index },
    clickProxies
  );

  return { group: g, nameplateMat, screenMatL, screenMatR, proxy, chairGroup };
}

export function buildOfficeArchitecture(
  slots: DeskSlot[],
  anisotropy: number
): OfficeSceneHandles {
  const root = new THREE.Group();
  const clickProxies: THREE.Object3D[] = [];
  const textures: THREE.Texture[] = [];
  const trackTexture = (t: THREE.Texture) => textures.push(t);

  // Procedural texture library
  const oakTex = createOakParquetTexture(anisotropy);
  trackTexture(oakTex.map);
  trackTexture(oakTex.roughnessMap);

  const rugTex = createLoungeRugTexture(anisotropy);
  trackTexture(rugTex);

  const plasterTex = createPlasterTexture(anisotropy);
  trackTexture(plasterTex);

  const skyTex = createWindowSkyTexture(anisotropy);
  const duskSkyTex = createDuskSkyTexture(anisotropy);
  const nightSkyTex = createNightSkyTexture(anisotropy);
  trackTexture(skyTex);
  trackTexture(duskSkyTex);
  trackTexture(nightSkyTex);

  const shadowTex = createContactShadowTexture();
  trackTexture(shadowTex);

  // Shared PBR material library (deliberate roughness & metalness contrast >= 0.25)
  const mats = {
    floorOak: new THREE.MeshStandardMaterial({
      map: oakTex.map,
      roughnessMap: oakTex.roughnessMap,
      roughness: 0.72,
      metalness: 0.0,
    }),
    oak: new THREE.MeshStandardMaterial({
      color: 0xcab08d,
      roughness: 0.68,
      metalness: 0.0,
    }),
    walnut: new THREE.MeshStandardMaterial({
      color: 0x5c4636,
      roughness: 0.62,
      metalness: 0.0,
    }),
    plaster: new THREE.MeshStandardMaterial({
      map: plasterTex,
      roughness: 0.9,
      metalness: 0.0,
    }),
    concreteEdge: new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.85,
      metalness: 0.05,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x263241,
      roughness: 0.34,
      metalness: 0.82,
    }),
    brushedAlum: new THREE.MeshStandardMaterial({
      color: 0xcfd6de,
      roughness: 0.24,
      metalness: 0.88,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.08,
      metalness: 0.0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    chairFabric: new THREE.MeshStandardMaterial({
      color: 0x3f4c5e,
      roughness: 0.88,
      metalness: 0.0,
    }),
    plasticDark: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.48,
      metalness: 0.1,
    }),
    lampGlow: new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.65,
      roughness: 0.4,
    }),
    mug: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.28,
      metalness: 0.02,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      color: 0xe7e5e4,
      roughness: 0.42,
      metalness: 0.0,
    }),
    soil: new THREE.MeshStandardMaterial({
      color: 0x3f3328,
      roughness: 0.96,
      metalness: 0.0,
    }),
    stem: new THREE.MeshStandardMaterial({
      color: 0x5c4732,
      roughness: 0.85,
      metalness: 0.0,
    }),
    leafDark: new THREE.MeshStandardMaterial({
      color: 0x2f6f4e,
      roughness: 0.56,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    leafLight: new THREE.MeshStandardMaterial({
      color: 0x458b62,
      roughness: 0.52,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    shadowMat: new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  };

  // === FLOOR SLAB & ARCHITECTURAL PLINTH ===
  const floorSlab = new THREE.Mesh(
    new THREE.BoxGeometry(OFFICE_DIMS.width, OFFICE_DIMS.floorThickness, OFFICE_DIMS.depth),
    mats.floorOak
  );
  floorSlab.position.y = -OFFICE_DIMS.floorThickness / 2;
  floorSlab.receiveShadow = true;
  root.add(floorSlab);

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(OFFICE_DIMS.width + 0.5, 0.3, OFFICE_DIMS.depth + 0.5),
    mats.concreteEdge
  );
  plinth.position.y = -OFFICE_DIMS.floorThickness - 0.14;
  plinth.receiveShadow = true;
  root.add(plinth);

  // === BACK & LEFT ARCHITECTURAL WALLS WITH PANORAMIC DAYLIGHT WINDOWS ===
  const wallH = OFFICE_DIMS.wallHeight;
  const backZ = -OFFICE_DIMS.halfD;
  const leftX = -OFFICE_DIMS.halfW;

  // Back wall lower apron + header + side piers (leaving window bays open)
  const backApron = new THREE.Mesh(
    new THREE.BoxGeometry(OFFICE_DIMS.width, 0.95, 0.28),
    mats.plaster
  );
  backApron.position.set(0, 0.475, backZ);
  backApron.receiveShadow = true;
  root.add(backApron);

  const backHeader = new THREE.Mesh(
    new THREE.BoxGeometry(OFFICE_DIMS.width, 0.55, 0.28),
    mats.plaster
  );
  backHeader.position.set(0, wallH - 0.275, backZ);
  root.add(backHeader);

  // Solid center section behind Kanban board so Kanban pops crisply
  const kanbanBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, wallH, 0.28),
    mats.plaster
  );
  kanbanBackWall.position.set(ZONE_POSITIONS.kanban.x, wallH / 2, backZ);
  kanbanBackWall.receiveShadow = true;
  root.add(kanbanBackWall);

  // Back solid corner piers
  [-10.9, 10.9].forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, wallH, 0.28), mats.plaster);
    pier.position.set(px, wallH / 2, backZ);
    pier.receiveShadow = true;
    root.add(pier);
  });

  // Back window glazing + exterior sky mural plane
  const skyPlaneMat = new THREE.MeshBasicMaterial({ map: skyTex });
  const skyPlaneBack = new THREE.Mesh(
    new THREE.PlaneGeometry(OFFICE_DIMS.width + 8, wallH + 2.2),
    skyPlaneMat
  );
  skyPlaneBack.position.set(0, wallH * 0.55, backZ - 1.35);
  root.add(skyPlaneBack);

  // Left & Right back window glass panes + aluminum mullions
  [
    { cx: -6.3, w: 7.0 },
    { cx: 7.1, w: 5.4 },
  ].forEach(({ cx, w }) => {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH - 1.5), mats.glass);
    pane.position.set(cx, 0.95 + (wallH - 1.5) / 2, backZ);
    pane.renderOrder = 2;
    root.add(pane);

    const mullionCount = Math.max(2, Math.floor(w / 2.2));
    for (let m = 0; m <= mullionCount; m++) {
      const mx = cx - w / 2 + (w / mullionCount) * m;
      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, wallH - 1.48, 0.14),
        mats.darkMetal
      );
      mullion.position.set(mx, 0.95 + (wallH - 1.5) / 2, backZ);
      root.add(mullion);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.08, 0.34), mats.concreteEdge);
    sill.position.set(cx, 0.96, backZ + 0.02);
    root.add(sill);
  });

  // Left wall (solid lower apron + panoramic glass windows)
  const leftApron = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.95, OFFICE_DIMS.depth),
    mats.plaster
  );
  leftApron.position.set(leftX, 0.475, 0);
  leftApron.receiveShadow = true;
  root.add(leftApron);

  const leftHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.55, OFFICE_DIMS.depth),
    mats.plaster
  );
  leftHeader.position.set(leftX, wallH - 0.275, 0);
  root.add(leftHeader);

  [-7.5, 7.5].forEach((pz) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.28, wallH, 2.0), mats.plaster);
    pier.position.set(leftX, wallH / 2, pz);
    root.add(pier);
  });

  const leftSkyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(OFFICE_DIMS.depth + 6, wallH + 2.2),
    skyPlaneMat
  );
  leftSkyPlane.rotation.y = Math.PI / 2;
  leftSkyPlane.position.set(leftX - 1.35, wallH * 0.55, 0);
  root.add(leftSkyPlane);

  const leftGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(OFFICE_DIMS.depth - 4.0, wallH - 1.5),
    mats.glass
  );
  leftGlass.rotation.y = Math.PI / 2;
  leftGlass.position.set(leftX, 0.95 + (wallH - 1.5) / 2, 0);
  leftGlass.renderOrder = 2;
  root.add(leftGlass);

  for (let z = -6.2; z <= 6.2; z += 3.1) {
    const mul = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, wallH - 1.48, 0.08),
      mats.darkMetal
    );
    mul.position.set(leftX, 0.95 + (wallH - 1.5) / 2, z);
    root.add(mul);
  }

  // Instanced acoustic slatted oak ceiling baffles along back edge (single draw call)
  const baffleGeo = new THREE.BoxGeometry(0.12, 0.28, 3.6);
  const baffleCount = 11;
  const baffleInst = new THREE.InstancedMesh(baffleGeo, mats.oak, baffleCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < baffleCount; i++) {
    dummy.position.set(-10 + i * 2.0, wallH - 0.14, backZ + 1.8);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    baffleInst.setMatrixAt(i, dummy.matrix);
  }
  baffleInst.instanceMatrix.needsUpdate = true;
  baffleInst.castShadow = true;
  baffleInst.computeBoundingSphere();
  root.add(baffleInst);

  // Subtle floor snap grid for Edit Layout mode
  const editGrid = new THREE.GridHelper(OFFICE_DIMS.width - 1, 23, 0x0f766e, 0x94a3b8);
  editGrid.position.y = 0.036;
  const gridMats = Array.isArray(editGrid.material) ? editGrid.material : [editGrid.material];
  gridMats.forEach((m) => {
    m.transparent = true;
    m.opacity = 0.32;
  });
  editGrid.visible = false;
  root.add(editGrid);

  // Baseboard trim
  const backBase = new THREE.Mesh(
    new THREE.BoxGeometry(OFFICE_DIMS.width, 0.12, 0.05),
    mats.darkMetal
  );
  backBase.position.set(0, 0.06, backZ + 0.16);
  root.add(backBase);

  const leftBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.12, OFFICE_DIMS.depth),
    mats.darkMetal
  );
  leftBase.position.set(leftX + 0.16, 0.06, 0);
  root.add(leftBase);

  // Subtle floor zone rugs (offset >= 0.02 Y with polygonOffset to avoid Z-fighting)
  const standupRugMat = new THREE.MeshStandardMaterial({
    map: rugTex,
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const standupRug = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.025, 5.4), standupRugMat);
  standupRug.position.set(ZONE_POSITIONS.standup.x, 0.02, ZONE_POSITIONS.standup.z);
  standupRug.receiveShadow = true;
  root.add(standupRug);

  const deskRugMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const deskRug = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.025, 5.6), deskRugMat);
  deskRug.position.set(-0.4, 0.02, -1.25);
  deskRug.receiveShadow = true;
  root.add(deskRug);

  // === DYNAMIC BOT WORKSTATION DESKS ===
  const deskHandles = slots.map((slot) => {
    const h = buildDeskStation(slot, anisotropy, mats, trackTexture, clickProxies);
    root.add(h.group);
    return h;
  });

  // === LIVE KANBAN WALL & DESK ===
  const kanbanGroup = new THREE.Group();
  kanbanGroup.position.set(ZONE_POSITIONS.kanban.x, 0, ZONE_POSITIONS.kanban.z);
  root.add(kanbanGroup);

  // Credenza ledge below board
  const kanbanCredenza = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.72, 0.78), mats.walnut);
  kanbanCredenza.position.set(0, 0.36, 0.1);
  kanbanCredenza.castShadow = true;
  kanbanCredenza.receiveShadow = true;
  kanbanGroup.add(kanbanCredenza);
  const kanbanTop = new THREE.Mesh(new THREE.BoxGeometry(6.24, 0.05, 0.86), mats.oak);
  kanbanTop.position.set(0, 0.745, 0.12);
  kanbanGroup.add(kanbanTop);

  // Steel frame holding angled board
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(6.0, 3.1, 0.14), mats.darkMetal);
  boardFrame.position.set(0, 2.42, -0.58);
  boardFrame.castShadow = true;
  kanbanGroup.add(boardFrame);

  const initCounts: Record<KanbanColumn, number> = {
    backlog: 0,
    queued: 0,
    running: 0,
    approval: 0,
    done: 0,
  };
  let kanbanBoardTex = createKanbanBoardTexture(initCounts, anisotropy);
  const kanbanBoardMat = new THREE.MeshStandardMaterial({
    map: kanbanBoardTex,
    roughness: 0.48,
    metalness: 0.02,
  });
  const kanbanFace = new THREE.Mesh(new THREE.PlaneGeometry(5.76, 2.88), kanbanBoardMat);
  kanbanFace.position.set(0, 2.42, -0.5);
  kanbanGroup.add(kanbanFace);

  const kanbanCardsGroup = new THREE.Group();
  kanbanCardsGroup.position.set(0, 2.42, -0.47);
  kanbanGroup.add(kanbanCardsGroup);
  let activeCardTextures: THREE.Texture[] = [];

  addProxyBox(
    kanbanGroup,
    [6.2, 3.8, 1.3],
    [0, 1.9, -0.1],
    { kind: "kanban" },
    clickProxies
  );

  // === STANDUP / GROUP CHAT CONFERENCE LOUNGE ===
  const standupGroup = new THREE.Group();
  standupGroup.position.set(ZONE_POSITIONS.standup.x, 0, ZONE_POSITIONS.standup.z);
  root.add(standupGroup);

  // Sculpted steel pedestal legs
  [-1.05, 1.05].forEach((px) => {
    const baseFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.5, 0.05, 18),
      mats.darkMetal
    );
    baseFoot.position.set(px, 0.05, 0);
    standupGroup.add(baseFoot);
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 0.7, 16),
      mats.darkMetal
    );
    col.position.set(px, 0.4, 0);
    col.castShadow = true;
    standupGroup.add(col);
  });

  // Oval/pill conference tabletop via ExtrudeGeometry
  const tableShape = new THREE.Shape();
  const tw = 1.65;
  const tr = 1.02;
  tableShape.absarc(-tw * 0.55, 0, tr, Math.PI / 2, (Math.PI * 3) / 2, false);
  tableShape.lineTo(tw * 0.55, -tr);
  tableShape.absarc(tw * 0.55, 0, tr, -Math.PI / 2, Math.PI / 2, false);
  tableShape.lineTo(-tw * 0.55, tr);
  const tableGeo = new THREE.ExtrudeGeometry(tableShape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  tableGeo.rotateX(Math.PI / 2);
  const tableTop = new THREE.Mesh(tableGeo, mats.oak);
  tableTop.position.set(0, 0.81, 0);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  standupGroup.add(tableTop);

  // Center brushed-aluminum power grommet strip
  const grommet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.015, 0.18), mats.brushedAlum);
  grommet.position.set(0, 0.83, 0);
  standupGroup.add(grommet);

  // 6 minimal lounge stools spaced cleanly around conference table
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const sx = Math.cos(a) * 1.9;
    const sz = Math.sin(a) * 1.48;
    const stool = new THREE.Group();
    stool.position.set(sx, 0, sz);
    stool.rotation.y = Math.atan2(-sx, -sz);
    const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.03, 12), mats.darkMetal);
    sBase.position.y = 0.04;
    stool.add(sBase);
    const sStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 10), mats.brushedAlum);
    sStem.position.y = 0.25;
    stool.add(sStem);
    const cushion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.23, 0.08, 16),
      mats.chairFabric
    );
    cushion.position.y = 0.48;
    cushion.castShadow = true;
    stool.add(cushion);
    standupGroup.add(stool);
  }

  // Standup Overview Monitor Easel on the east end of the conference area
  const easelGroup = new THREE.Group();
  easelGroup.position.set(3.2, 0, -0.4);
  easelGroup.rotation.y = -Math.PI / 2.6;
  const eStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.3, 0.14), mats.darkMetal);
  eStand.position.y = 1.15;
  eStand.castShadow = true;
  easelGroup.add(eStand);
  const eFoot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.56), mats.darkMetal);
  eFoot.position.y = 0.03;
  easelGroup.add(eFoot);
  const eFrame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.48, 0.08), mats.plasticDark);
  eFrame.position.set(0, 1.75, 0.08);
  eFrame.castShadow = true;
  easelGroup.add(eFrame);
  let standupScreenTex: THREE.CanvasTexture | null = null;
  const standupScreenMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.25,
    metalness: 0.05,
    emissive: 0x1e293b,
    emissiveIntensity: 0.35,
  });
  const ePanel = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 1.32), standupScreenMat);
  ePanel.position.set(0, 1.75, 0.125);
  easelGroup.add(ePanel);
  standupGroup.add(easelGroup);

  addProxyBox(
    standupGroup,
    [4.4, 1.3, 2.8],
    [0, 0.65, 0],
    { kind: "standup" },
    clickProxies
  );

  // === APPROVAL & GOVERNANCE DESK ===
  const approvalGroup = new THREE.Group();
  approvalGroup.position.set(ZONE_POSITIONS.approvals.x, 0, ZONE_POSITIONS.approvals.z);
  approvalGroup.rotation.y = 0.28;
  root.add(approvalGroup);

  const aShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.0), mats.shadowMat);
  aShadow.rotation.x = -Math.PI / 2;
  aShadow.position.y = 0.02;
  approvalGroup.add(aShadow);

  const aBody = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.96, 0.88), mats.ceramic);
  aBody.position.y = 0.48;
  aBody.castShadow = true;
  aBody.receiveShadow = true;
  approvalGroup.add(aBody);
  const aFrontAccent = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.22, 0.06), mats.oak);
  aFrontAccent.position.set(0, 0.84, 0.43);
  approvalGroup.add(aFrontAccent);
  const aCounter = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.06, 1.02), mats.oak);
  aCounter.position.set(0, 0.99, 0);
  aCounter.castShadow = true;
  approvalGroup.add(aCounter);

  // Approval status lamp beacon (calm static material tinted amber when approvals pending)
  const approvalLampMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.2,
  });
  const lampPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.08, 14),
    mats.darkMetal
  );
  lampPedestal.position.set(-1.1, 1.06, 0.12);
  approvalGroup.add(lampPedestal);
  const lampDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    approvalLampMat
  );
  lampDome.position.set(-1.1, 1.1, 0.12);
  approvalGroup.add(lampDome);

  const approvalSignTex = createNameplateTexture(
    "Approvals",
    "Human-in-the-loop gate",
    "#b45309",
    anisotropy
  );
  trackTexture(approvalSignTex);
  const aSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 0.32),
    new THREE.MeshStandardMaterial({ map: approvalSignTex, roughness: 0.4 })
  );
  aSign.position.set(0.15, 0.56, 0.45);
  approvalGroup.add(aSign);

  // Ledger screen on counter
  const ledger = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.03), mats.plasticDark);
  ledger.position.set(0.75, 1.2, -0.1);
  ledger.rotation.y = -0.22;
  approvalGroup.add(ledger);

  addProxyBox(
    approvalGroup,
    [3.4, 1.7, 1.4],
    [0, 0.85, 0],
    { kind: "approvals" },
    clickProxies
  );

  // === MCP GATEWAY SERVER RACK ===
  const mcpGroup = new THREE.Group();
  mcpGroup.position.set(ZONE_POSITIONS.mcp.x, 0, ZONE_POSITIONS.mcp.z);
  mcpGroup.rotation.y = -Math.PI / 2;
  root.add(mcpGroup);

  const mcpLeds: THREE.MeshStandardMaterial[] = [];
  [-0.58, 0.58].forEach((rx, cabIdx) => {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.55, 0.88), mats.darkMetal);
    cab.position.set(rx, 1.275, 0);
    cab.castShadow = true;
    cab.receiveShadow = true;
    mcpGroup.add(cab);

    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 2.38, 0.05),
      mats.brushedAlum
    );
    doorFrame.position.set(rx, 1.27, 0.44);
    mcpGroup.add(doorFrame);

    for (let u = 0; u < 6; u++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.74, 0.24, 0.06),
        mats.plasticDark
      );
      blade.position.set(rx, 0.48 + u * 0.34, 0.455);
      mcpGroup.add(blade);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: cabIdx === 0 && u < 4 ? 0.75 : 0.35,
        roughness: 0.2,
      });
      mcpLeds.push(ledMat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.02), ledMat);
      led.position.set(rx + 0.25, 0.48 + u * 0.34, 0.49);
      mcpGroup.add(led);
    }
  });

  const mcpSignTex = createNameplateTexture(
    "MCP Gateway",
    "/api/mcp · OAuth PKCE",
    "#0f766e",
    anisotropy
  );
  trackTexture(mcpSignTex);
  const mcpSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.4),
    new THREE.MeshStandardMaterial({ map: mcpSignTex, roughness: 0.4 })
  );
  mcpSign.position.set(0, 2.86, 0.42);
  mcpGroup.add(mcpSign);

  addProxyBox(
    mcpGroup,
    [2.3, 2.9, 1.2],
    [0, 1.45, 0.1],
    { kind: "mcp" },
    clickProxies
  );

  // === COFFEE BAR & CREDENZA ===
  const coffeeGroup = new THREE.Group();
  coffeeGroup.position.set(ZONE_POSITIONS.coffee.x, 0, ZONE_POSITIONS.coffee.z);
  coffeeGroup.rotation.y = Math.PI / 2;
  root.add(coffeeGroup);

  const cBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.78), mats.walnut);
  cBase.position.y = 0.45;
  cBase.castShadow = true;
  cBase.receiveShadow = true;
  coffeeGroup.add(cBase);
  const cTop = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.05, 0.86), mats.ceramic);
  cTop.position.y = 0.925;
  coffeeGroup.add(cTop);
  // Espresso machine composite
  const emBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.4), mats.brushedAlum);
  emBody.position.set(-0.55, 1.17, -0.05);
  emBody.castShadow = true;
  coffeeGroup.add(emBody);
  const emHead = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.18), mats.darkMetal);
  emHead.position.set(-0.55, 1.22, 0.2);
  coffeeGroup.add(emHead);
  [-0.1, 0.12, 0.34, 0.54].forEach((cx, i) => {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.036, 0.095, 12),
      i % 2 === 0 ? mats.mug : mats.oak
    );
    cup.position.set(cx, 1.0, 0.08 + (i % 2) * 0.1);
    coffeeGroup.add(cup);
  });

  // === UNIVERSAL BRAIN ARCHIVE WALL ===
  const brainGroup = new THREE.Group();
  brainGroup.position.set(ZONE_POSITIONS.brain.x, 0, ZONE_POSITIONS.brain.z);
  root.add(brainGroup);

  const brainBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.72), mats.walnut);
  brainBase.position.set(0, 0.425, 0.05);
  brainBase.castShadow = true;
  brainBase.receiveShadow = true;
  brainGroup.add(brainBase);

  const brainTop = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.05, 0.8), mats.oak);
  brainTop.position.set(0, 0.875, 0.05);
  brainGroup.add(brainTop);

  // Twin side oak bookshelf piers + center display glass screen
  [-1.55, 1.55].forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.75, 0.52), mats.oak);
    pier.position.set(px, 1.375, -0.1);
    pier.castShadow = true;
    brainGroup.add(pier);
  });
  const brainCap = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.14, 0.56), mats.oak);
  brainCap.position.set(0, 2.76, -0.1);
  brainGroup.add(brainCap);

  const brainFrame = new THREE.Mesh(new THREE.BoxGeometry(2.74, 1.72, 0.08), mats.darkMetal);
  brainFrame.position.set(0, 1.82, -0.12);
  brainGroup.add(brainFrame);

  let brainArchiveTex = createBrainArchiveTexture([], 0, anisotropy);
  const brainScreenMat = new THREE.MeshStandardMaterial({
    map: brainArchiveTex,
    roughness: 0.35,
    metalness: 0.04,
    emissive: 0x0f172a,
    emissiveMap: brainArchiveTex,
    emissiveIntensity: 0.25,
  });
  const brainScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.58, 1.58), brainScreenMat);
  brainScreen.position.set(0, 1.82, -0.075);
  brainGroup.add(brainScreen);

  addProxyBox(
    brainGroup,
    [3.6, 2.9, 1.1],
    [0, 1.45, 0],
    { kind: "brain" },
    clickProxies
  );

  // === SKILL GYM BOOTH (Plugin Forks & Training) ===
  const gymGroup = new THREE.Group();
  gymGroup.position.set(ZONE_POSITIONS.gym.x, 0, ZONE_POSITIONS.gym.z);
  root.add(gymGroup);

  const gymPlatform = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.62, 0.08, 32),
    mats.concreteEdge
  );
  gymPlatform.position.y = 0.04;
  gymPlatform.receiveShadow = true;
  gymGroup.add(gymPlatform);

  const gymRingMat = new THREE.MeshStandardMaterial({
    color: 0x8b5cf6,
    emissive: 0x8b5cf6,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.2,
  });
  const gymRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.032, 10, 48), gymRingMat);
  gymRing.rotation.x = Math.PI / 2;
  gymRing.position.y = 0.09;
  gymGroup.add(gymRing);

  // Curved glass half-enclosure posts
  [-1.1, 0, 1.1].forEach((a) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 0.08), mats.darkMetal);
    post.position.set(Math.sin(a) * 1.45, 1.18, Math.cos(a + Math.PI) * 1.45);
    gymGroup.add(post);
  });
  const gymGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.46, 1.46, 2.1, 24, 1, true, Math.PI * 0.6, Math.PI * 0.8),
    mats.glass
  );
  gymGlass.position.y = 1.18;
  gymGlass.renderOrder = 3;
  gymGroup.add(gymGlass);

  const gymSignTex = createNameplateTexture("Skill Gym", "Plugin training booth", "#6d28d9", anisotropy);
  trackTexture(gymSignTex);
  const gymSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.28, 0.34),
    new THREE.MeshStandardMaterial({ map: gymSignTex, roughness: 0.4 })
  );
  gymSign.position.set(0, 2.48, -1.35);
  gymGroup.add(gymSign);

  addProxyBox(
    gymGroup,
    [3.1, 2.6, 3.1],
    [0, 1.3, 0],
    { kind: "gym" },
    clickProxies
  );

  // === JANITOR / CLEANUP STATION ===
  const janitorGroup = new THREE.Group();
  janitorGroup.position.set(ZONE_POSITIONS.janitor.x, 0, ZONE_POSITIONS.janitor.z);
  janitorGroup.rotation.y = Math.PI / 2;
  root.add(janitorGroup);

  const jCab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.85, 0.68), mats.ceramic);
  jCab.position.y = 0.925;
  jCab.castShadow = true;
  jCab.receiveShadow = true;
  janitorGroup.add(jCab);
  const jTrim = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.72), mats.darkMetal);
  jTrim.position.y = 1.86;
  janitorGroup.add(jTrim);
  const jDoorLine = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.65, 0.03), mats.darkMetal);
  jDoorLine.position.set(0, 0.92, 0.345);
  janitorGroup.add(jDoorLine);

  const janitorLampMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.4,
    roughness: 0.25,
    metalness: 0.2,
  });
  const jLamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.04), janitorLampMat);
  jLamp.position.set(0, 1.93, 0.25);
  janitorGroup.add(jLamp);

  const jSignTex = createNameplateTexture("Janitor", "Workspace temp cleanup", "#475569", anisotropy);
  trackTexture(jSignTex);
  const jSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.16, 0.31),
    new THREE.MeshStandardMaterial({ map: jSignTex, roughness: 0.4 })
  );
  jSign.position.set(0, 1.38, 0.35);
  janitorGroup.add(jSign);

  addProxyBox(
    janitorGroup,
    [1.9, 2.2, 1.1],
    [0, 1.1, 0.1],
    { kind: "janitor" },
    clickProxies
  );

  // Stacked physical amber inbox folders on Approvals counter (reflecting real pending count)
  const approvalFoldersGroup = new THREE.Group();
  approvalFoldersGroup.position.set(-0.35, 1.03, 0.05);
  approvalGroup.add(approvalFoldersGroup);
  const folderGeo = new THREE.BoxGeometry(0.32, 0.038, 0.24);
  const folderMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.6,
    metalness: 0.02,
  });

  // === ARCHITECTURAL POTTED PLANTS ===
  [
    { x: -10.8, z: -7.2, s: 1.2 },
    { x: 4.5, z: -7.2, s: 1.1 },
    { x: -10.8, z: 6.4, s: 1.15 },
    { x: 10.8, z: 6.9, s: 1.1 },
    { x: 7.4, z: -7.2, s: 0.95 },
  ].forEach((p) => {
    const planter = buildPlanter(p.s, mats);
    planter.position.set(p.x, 0, p.z);
    root.add(planter);
  });

  // === FADING HANDOFF ARCS ===
  const arcsGroup = new THREE.Group();
  root.add(arcsGroup);
  interface ActiveArc {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    ttl: number;
  }
  const activeArcs: ActiveArc[] = [];

  // === LIVE UPDATE HANDLERS ===
  const syncDesksForBots = (bots: BotProfile[], activeSlots: DeskSlot[]) => {
    deskHandles.forEach((dh, i) => {
      const bot = bots[i];
      if (!bot) {
        dh.proxy.userData = { kind: "desk", deskIndex: i };
        return;
      }
      const accent = getBotAccentColor(bot, i);
      const accentHex = hexString(accent);
      const plateTex = createNameplateTexture(bot.name, bot.role, accentHex, anisotropy);
      const oldPlate = dh.nameplateMat.map;
      dh.nameplateMat.map = plateTex;
      dh.nameplateMat.needsUpdate = true;
      oldPlate?.dispose();

      const mL = createMonitorTexture((i % 3) as 0 | 1 | 2, accentHex, anisotropy);
      const mR = createMonitorTexture(((i + 1) % 3) as 0 | 1 | 2, accentHex, anisotropy);
      const oldL = dh.screenMatL.map;
      const oldR = dh.screenMatR.map;
      dh.screenMatL.map = mL;
      dh.screenMatL.emissiveMap = mL;
      dh.screenMatL.needsUpdate = true;
      dh.screenMatR.map = mR;
      dh.screenMatR.emissiveMap = mR;
      dh.screenMatR.needsUpdate = true;
      oldL?.dispose();
      oldR?.dispose();

      dh.proxy.userData = { kind: "bot", botId: bot.id, deskIndex: activeSlots[i]?.index ?? i };
    });
  };

  let cardProxies: THREE.Object3D[] = [];

  const updateKanban = (items: BotKanbanItem[], bots: BotProfile[]) => {
    const counts: Record<KanbanColumn, number> = {
      backlog: 0,
      queued: 0,
      running: 0,
      approval: 0,
      done: 0,
    };
    items.forEach((it) => {
      counts[it.column] = (counts[it.column] || 0) + 1;
    });

    const newTex = createKanbanBoardTexture(counts, anisotropy);
    kanbanBoardMat.map = newTex;
    kanbanBoardMat.needsUpdate = true;
    kanbanBoardTex.dispose();
    kanbanBoardTex = newTex;

    while (kanbanCardsGroup.children.length > 0) {
      const child = kanbanCardsGroup.children.pop() as THREE.Mesh;
      child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
    activeCardTextures.forEach((t) => t.dispose());
    activeCardTextures = [];
    cardProxies = [];

    const cols: KanbanColumn[] = ["backlog", "queued", "running", "approval", "done"];
    const boardW = 5.76;
    const boardH = 2.88;
    const colW = boardW / 5;

    cols.forEach((col, colIdx) => {
      const colItems = items.filter((it) => it.column === col).slice(0, 4);
      colItems.forEach((item, rowIdx) => {
        const botName =
          bots.find((b) => b.id === item.assignedBotId)?.name || "Unassigned";
        const tex = createKanbanCardTexture(item, botName, anisotropy);
        activeCardTextures.push(tex);
        const cardMat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.55,
          metalness: 0.02,
        });
        const card = new THREE.Mesh(
          new THREE.BoxGeometry(colW * 0.84, 0.44, 0.042),
          cardMat
        );
        const cx = -boardW / 2 + colW * (colIdx + 0.5);
        const cy = boardH / 2 - 1.0 - rowIdx * 0.52;
        card.position.set(cx, cy, 0.03);
        card.castShadow = true;
        card.layers.enable(1);
        card.userData = { kind: "kanban_card", taskId: item.id };
        kanbanCardsGroup.add(card);
        cardProxies.push(card);
      });
    });
  };

  const updateBrainArchive = (entries: BrainEntry[]) => {
    const pinned = entries.filter((e) => e.pinned).map((e) => e.title);
    const nextTex = createBrainArchiveTexture(pinned, entries.length, anisotropy);
    brainScreenMat.map = nextTex;
    brainScreenMat.emissiveMap = nextTex;
    brainScreenMat.needsUpdate = true;
    brainArchiveTex.dispose();
    brainArchiveTex = nextTex;
  };

  const updateStandupScreen = (snapshot: BotsSnapshot) => {
    const tex = createStandupScreenTexture(snapshot, anisotropy);
    standupScreenMat.map = tex;
    standupScreenMat.emissiveMap = tex;
    standupScreenMat.needsUpdate = true;
    standupScreenTex?.dispose();
    standupScreenTex = tex;
  };

  const updateMcpStatus = (healthy: boolean, activeConcurrent: number) => {
    mcpLeds.forEach((mat, idx) => {
      if (!healthy) {
        mat.color.setHex(0xd97706);
        mat.emissive.setHex(0xd97706);
        mat.emissiveIntensity = idx % 2 === 0 ? 0.8 : 0.2;
      } else if (activeConcurrent > 0 && idx < Math.max(4, activeConcurrent * 3)) {
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 0.95;
      } else {
        mat.color.setHex(0x10b981);
        mat.emissive.setHex(0x10b981);
        mat.emissiveIntensity = idx % 3 === 0 ? 0.72 : 0.35;
      }
    });
  };

  const updateApprovalsBadge = (pendingCount: number) => {
    const hex = pendingCount > 0 ? 0xf59e0b : 0x10b981;
    approvalLampMat.color.setHex(hex);
    approvalLampMat.emissive.setHex(hex);
    approvalLampMat.emissiveIntensity = pendingCount > 0 ? 0.95 : 0.4;

    while (approvalFoldersGroup.children.length > 0) {
      approvalFoldersGroup.remove(approvalFoldersGroup.children[0]);
    }
    const visible = Math.min(8, Math.max(0, pendingCount));
    for (let i = 0; i < visible; i++) {
      const f = new THREE.Mesh(folderGeo, folderMat);
      f.position.set((i % 2) * 0.025, 0.02 + i * 0.042, (i % 3 - 1) * 0.015);
      f.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.08;
      f.castShadow = true;
      approvalFoldersGroup.add(f);
    }
  };

  const updateJanitorBadge = (residualCount: number) => {
    const hex = residualCount > 0 ? 0xf59e0b : 0x10b981;
    janitorLampMat.color.setHex(hex);
    janitorLampMat.emissive.setHex(hex);
    janitorLampMat.emissiveIntensity = residualCount > 0 ? 0.9 : 0.4;
  };

  const updateGymActive = (active: boolean) => {
    gymRingMat.emissiveIntensity = active ? 1.15 : 0.35;
  };

  const applyPodPositions = (activeSlots: DeskSlot[]) => {
    deskHandles.forEach((dh, i) => {
      const slot = activeSlots[i];
      if (!slot) return;
      dh.group.position.set(slot.position.x, 0, slot.position.z);
      dh.group.rotation.y = slot.rotationY;
    });
  };

  const setChairPulledOut = (deskIndex: number, pulledOut: boolean, dt: number) => {
    const dh = deskHandles[deskIndex];
    if (!dh) return;
    const targetZ = pulledOut ? 1.14 : 0.78;
    dh.chairGroup.position.z = THREE.MathUtils.damp(dh.chairGroup.position.z, targetZ, 5.5, dt);
  };

  const setEditGridVisible = (visible: boolean) => {
    editGrid.visible = visible;
  };

  const applyStudioTheme = (themeId: OfficeThemeId) => {
    const pal = OFFICE_THEMES[themeId] || OFFICE_THEMES.oak;
    mats.floorOak.color.setHex(pal.floorTint);
    deskRugMat.color.setHex(pal.rugColor);
    mats.plaster.color.setHex(pal.wallColor);
    mats.oak.color.setHex(pal.oakColor);
  };

  const applyLightingMood = (
    mood: ResolvedLightingMood,
    scene: THREE.Scene,
    lighting: OfficeLightingRig
  ) => {
    if (mood === "day") {
      scene.background = new THREE.Color(0xdce5ef);
      scene.fog = new THREE.Fog(0xdce5ef, 28, 58);
      lighting.hemi.color.setHex(0xeef5ff);
      lighting.hemi.groundColor.setHex(0xa89278);
      lighting.hemi.intensity = 0.95;
      lighting.keyLight.color.setHex(0xfff1dc);
      lighting.keyLight.intensity = 1.85;
      lighting.keyLight.position.set(-14, 18, 12);
      lighting.rimLight.color.setHex(0xc7dcf5);
      lighting.rimLight.intensity = 0.7;
      mats.lampGlow.emissiveIntensity = 0.45;
      skyPlaneMat.map = skyTex;
      skyPlaneMat.needsUpdate = true;
      deskHandles.forEach((d) => {
        d.screenMatL.emissiveIntensity = 0.42;
        d.screenMatR.emissiveIntensity = 0.42;
      });
      brainScreenMat.emissiveIntensity = 0.25;
      standupScreenMat.emissiveIntensity = 0.35;
    } else if (mood === "dusk") {
      scene.background = new THREE.Color(0x524c63);
      scene.fog = new THREE.Fog(0x524c63, 28, 60);
      lighting.hemi.color.setHex(0xd8b4fe);
      lighting.hemi.groundColor.setHex(0x5b4636);
      lighting.hemi.intensity = 0.78;
      lighting.keyLight.color.setHex(0xfdb97d);
      lighting.keyLight.intensity = 1.55;
      lighting.keyLight.position.set(-18, 9, 10);
      lighting.rimLight.color.setHex(0x8fa8d6);
      lighting.rimLight.intensity = 0.65;
      mats.lampGlow.emissiveIntensity = 1.35;
      skyPlaneMat.map = duskSkyTex;
      skyPlaneMat.needsUpdate = true;
      deskHandles.forEach((d) => {
        d.screenMatL.emissiveIntensity = 0.68;
        d.screenMatR.emissiveIntensity = 0.68;
      });
      brainScreenMat.emissiveIntensity = 0.48;
      standupScreenMat.emissiveIntensity = 0.52;
    } else {
      scene.background = new THREE.Color(0x161f2e);
      scene.fog = new THREE.Fog(0x161f2e, 26, 56);
      lighting.hemi.color.setHex(0x64748b);
      lighting.hemi.groundColor.setHex(0x1e293b);
      lighting.hemi.intensity = 0.62;
      lighting.keyLight.color.setHex(0xcbd5e1);
      lighting.keyLight.intensity = 0.9;
      lighting.keyLight.position.set(-12, 16, 12);
      lighting.rimLight.color.setHex(0x38bdf8);
      lighting.rimLight.intensity = 0.75;
      mats.lampGlow.emissiveIntensity = 1.8;
      skyPlaneMat.map = nightSkyTex;
      skyPlaneMat.needsUpdate = true;
      deskHandles.forEach((d) => {
        d.screenMatL.emissiveIntensity = 0.92;
        d.screenMatR.emissiveIntensity = 0.92;
      });
      brainScreenMat.emissiveIntensity = 0.7;
      standupScreenMat.emissiveIntensity = 0.68;
    }
  };

  const spawnHandoffArc = (from: Vec2, to: Vec2, colorHex = 0x38bdf8) => {
    const start = new THREE.Vector3(from.x, 1.35, from.z);
    const end = new THREE.Vector3(to.x, 1.35, to.z);
    const mid = start.clone().lerp(end, 0.5);
    mid.y = 2.1 + Math.min(1.6, start.distanceTo(end) * 0.16);
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const geo = new THREE.TubeGeometry(curve, 20, 0.032, 6, false);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    arcsGroup.add(mesh);
    activeArcs.push({ mesh, mat, age: 0, ttl: 3.4 });
  };

  const updateTransientEffects = (dt: number): boolean => {
    for (let i = activeArcs.length - 1; i >= 0; i--) {
      const a = activeArcs[i];
      a.age += dt;
      const ratio = a.age / a.ttl;
      if (ratio >= 1) {
        arcsGroup.remove(a.mesh);
        a.mesh.geometry.dispose();
        a.mat.dispose();
        activeArcs.splice(i, 1);
      } else {
        a.mat.opacity = 0.9 * (1 - ratio);
      }
    }
    return activeArcs.length > 0;
  };

  const dispose = () => {
    activeArcs.forEach((a) => {
      a.mesh.geometry.dispose();
      a.mat.dispose();
    });
    activeCardTextures.forEach((t) => t.dispose());
    kanbanBoardTex.dispose();
    brainArchiveTex.dispose();
    standupScreenTex?.dispose();
    folderGeo.dispose();
    folderMat.dispose();
    textures.forEach((t) => t.dispose());
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return {
    root,
    clickProxies,
    getCardProxies: () => cardProxies,
    deskGroups: deskHandles.map((d) => d.group),
    mcpLeds,
    approvalLampMat,
    janitorLampMat,
    updateKanban,
    updateBrainArchive,
    updateStandupScreen,
    updateMcpStatus,
    updateApprovalsBadge,
    updateJanitorBadge,
    updateGymActive,
    syncDesksForBots,
    applyPodPositions,
    setChairPulledOut,
    setEditGridVisible,
    applyStudioTheme,
    applyLightingMood,
    spawnHandoffArc,
    updateTransientEffects,
    dispose,
  };
}

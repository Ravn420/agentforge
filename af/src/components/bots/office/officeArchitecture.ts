import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type {
  BotKanbanItem,
  BotProfile,
  BotsSnapshot,
  BotTeam,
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
  createApprovalsScreenTexture,
  createBrainArchiveTexture,
  createBrainstormBoardTexture,
  createContactShadowTexture,
  createDevPipelineTexture,
  createDuskSkyTexture,
  createKanbanBoardTexture,
  createKanbanCardTexture,
  createLoungeRugTexture,
  createMonitorTexture,
  createNameplateTexture,
  createNightSkyTexture,
  createOakParquetTexture,
  createPlasterTexture,
  createResearchBoardTexture,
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
  updateResearchBoard: (brainCount: number) => void;
  updateDevBoard: (runningCount: number, queuedCount: number) => void;
  updateMcpStatus: (healthy: boolean, activeConcurrent: number) => void;
  updateApprovalsBadge: (
    pendingCount: number,
    autoApprove?: boolean,
    activeSummary?: string,
    activeBot?: string,
    activeTool?: string
  ) => void;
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
  scene.fog = new THREE.Fog(0xdce5ef, 34, 78);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  const hemi = new THREE.HemisphereLight(0xeef5ff, 0xa89278, 0.95);
  hemi.position.set(OFFICE_DIMS.centerX, 14, 0);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
  keyLight.position.set(-10, 19, 14);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 64;
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 26;
    keyLight.shadow.camera.top = 15;
    keyLight.shadow.camera.bottom = -15;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.radius = 2.5;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc7dcf5, 0.7);
  rimLight.position.set(26, 12, -16);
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
    walnut?: THREE.Material;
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

  const isManagerDesk = slot.index === 0;

  // Tabletop (beveled feel via layered lip, wider executive top for manager desk)
  const topWidth = isManagerDesk ? 2.32 : 2.04;
  const topDepth = isManagerDesk ? 1.05 : 0.92;
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(topWidth, isManagerDesk ? 0.075 : 0.06, topDepth),
    isManagerDesk ? sharedMats.walnut : sharedMats.oak
  );
  top.position.set(0, 0.75, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  // Executive leather blotter on manager desk
  if (isManagerDesk) {
    const blotter = new THREE.Mesh(
      new THREE.BoxGeometry(1.08, 0.012, 0.52),
      sharedMats.plasticDark
    );
    blotter.position.set(0, 0.792, 0.12);
    g.add(blotter);
  }

  // Front privacy/modesty screen panel (slight contrast)
  const modesty = new THREE.Mesh(
    new THREE.BoxGeometry(isManagerDesk ? 2.18 : 1.94, isManagerDesk ? 0.36 : 0.28, 0.03),
    sharedMats.chairFabric
  );
  modesty.position.set(0, isManagerDesk ? 0.88 : 0.92, -0.43);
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
  const defaultPlateTitle = isManagerDesk ? "Director" : "Open Desk";
  const defaultPlateSub = isManagerDesk ? "Executive Manager (Delegation)" : "Available";
  const defaultPlateColor = isManagerDesk ? "#6d28d9" : "#64748b";
  const plateTex = createNameplateTexture(defaultPlateTitle, defaultPlateSub, defaultPlateColor, anisotropy);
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

  if (isManagerDesk) {
    const headrest = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.18, 0.06),
      sharedMats.chairFabric
    );
    headrest.position.set(0, 1.05, 0.22);
    headrest.castShadow = true;
    chairGroup.add(headrest);

    [-0.28, 0.28].forEach((ax) => {
      const armrest = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.22, 0.32),
        sharedMats.darkMetal
      );
      armrest.position.set(ax, 0.62, 0.05);
      armrest.castShadow = true;
      chairGroup.add(armrest);
    });
  }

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
  anisotropy: number,
  teams: BotTeam[] = []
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

  // === FLOOR SLAB & ARCHITECTURAL PLINTH (Main Studio + North Wing Back Extension) ===
  const floorSlab = new THREE.Mesh(
    new THREE.BoxGeometry(24, OFFICE_DIMS.floorThickness, 27),
    mats.floorOak
  );
  floorSlab.position.set(0, -OFFICE_DIMS.floorThickness / 2, -5.0);
  floorSlab.receiveShadow = true;
  root.add(floorSlab);

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(24.5, 0.3, 27.5),
    mats.concreteEdge
  );
  plinth.position.set(0, -OFFICE_DIMS.floorThickness - 0.14, -5.0);
  plinth.receiveShadow = true;
  root.add(plinth);

  // === ARCHITECTURAL WALLS ===
  const wallH = OFFICE_DIMS.wallHeight;
  const leftX = -OFFICE_DIMS.halfW;
  const rightX = OFFICE_DIMS.halfW;

  // Left wall (solid lower apron + panoramic glass windows)
  const leftApron = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.95, 27),
    mats.plaster
  );
  leftApron.position.set(leftX, 0.475, -5.0);
  leftApron.receiveShadow = true;
  root.add(leftApron);

  const leftHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.55, 27),
    mats.plaster
  );
  leftHeader.position.set(leftX, wallH - 0.275, -5.0);
  root.add(leftHeader);

  [-13.5, -4.5, 4.5].forEach((pz) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.28, wallH, 2.0), mats.plaster);
    pier.position.set(leftX, wallH / 2, pz);
    root.add(pier);
  });

  const skyPlaneMat = new THREE.MeshBasicMaterial({ map: skyTex });
  const leftSkyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(33, wallH + 2.2),
    skyPlaneMat
  );
  leftSkyPlane.rotation.y = Math.PI / 2;
  leftSkyPlane.position.set(leftX - 1.35, wallH * 0.55, -5.0);
  root.add(leftSkyPlane);

  const leftGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(23, wallH - 1.5),
    mats.glass
  );
  leftGlass.rotation.y = Math.PI / 2;
  leftGlass.position.set(leftX, 0.95 + (wallH - 1.5) / 2, -5.0);
  leftGlass.renderOrder = 2;
  root.add(leftGlass);

  for (let z = -14.0; z <= 4.0; z += 3.5) {
    const mul = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, wallH - 1.48, 0.08),
      mats.darkMetal
    );
    mul.position.set(leftX, 0.95 + (wallH - 1.5) / 2, z);
    root.add(mul);
  }

  // Right wall (solid lower apron + panoramic glass windows)
  const rightApron = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.95, 27),
    mats.plaster
  );
  rightApron.position.set(rightX, 0.475, -5.0);
  rightApron.receiveShadow = true;
  root.add(rightApron);

  const rightHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.55, 27),
    mats.plaster
  );
  rightHeader.position.set(rightX, wallH - 0.275, -5.0);
  root.add(rightHeader);

  [-13.5, -4.5, 4.5].forEach((pz) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.28, wallH, 2.0), mats.plaster);
    pier.position.set(rightX, wallH / 2, pz);
    root.add(pier);
  });

  const rightSkyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(33, wallH + 2.2),
    skyPlaneMat
  );
  rightSkyPlane.rotation.y = -Math.PI / 2;
  rightSkyPlane.position.set(rightX + 1.35, wallH * 0.55, -5.0);
  root.add(rightSkyPlane);

  const rightGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(23, wallH - 1.5),
    mats.glass
  );
  rightGlass.rotation.y = Math.PI / 2;
  rightGlass.position.set(rightX, 0.95 + (wallH - 1.5) / 2, -5.0);
  rightGlass.renderOrder = 2;
  root.add(rightGlass);

  for (let z = -14.0; z <= 4.0; z += 3.5) {
    const mul = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, wallH - 1.48, 0.08),
      mats.darkMetal
    );
    mul.position.set(rightX, 0.95 + (wallH - 1.5) / 2, z);
    root.add(mul);
  }

  // Outer North Back Wall at z = -18.5 with window bays and solid display piers behind each room
  const northZ = -18.5;
  const northApron = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.95, 0.28),
    mats.plaster
  );
  northApron.position.set(0, 0.475, northZ);
  northApron.receiveShadow = true;
  root.add(northApron);

  const northHeader = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.55, 0.28),
    mats.plaster
  );
  northHeader.position.set(0, wallH - 0.275, northZ);
  root.add(northHeader);

  // Solid display piers at x = -8.0, 0.0, 8.0 behind the 3 room wall displays
  [-8.0, 0.0, 8.0].forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, wallH, 0.28), mats.plaster);
    pier.position.set(px, wallH / 2, northZ);
    pier.receiveShadow = true;
    root.add(pier);
  });
  [-11.5, 11.5].forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, wallH, 0.28), mats.plaster);
    pier.position.set(px, wallH / 2, northZ);
    root.add(pier);
  });

  const skyPlaneNorth = new THREE.Mesh(
    new THREE.PlaneGeometry(32, wallH + 2.2),
    skyPlaneMat
  );
  skyPlaneNorth.position.set(0, wallH * 0.55, northZ - 1.35);
  root.add(skyPlaneNorth);

  [
    { cx: -4.0, w: 7.2 },
    { cx: 4.0, w: 7.2 },
  ].forEach(({ cx, w }) => {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH - 1.5), mats.glass);
    pane.position.set(cx, 0.95 + (wallH - 1.5) / 2, northZ);
    pane.renderOrder = 2;
    root.add(pane);

    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH - 1.48, 0.14), mats.darkMetal);
    mullion.position.set(cx, 0.95 + (wallH - 1.5) / 2, northZ);
    root.add(mullion);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.08, 0.34), mats.concreteEdge);
    sill.position.set(cx, 0.96, northZ + 0.02);
    root.add(sill);
  });

  // Instanced acoustic slatted oak ceiling baffles along back extension (single draw call)
  const baffleGeo = new THREE.BoxGeometry(0.12, 0.28, 3.6);
  const baffleCount = 16;
  const baffleInst = new THREE.InstancedMesh(baffleGeo, mats.oak, baffleCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < baffleCount; i++) {
    dummy.position.set(-10 + i * 2.0, wallH - 0.14, -13.5);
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
  const editGrid = new THREE.GridHelper(23, 33, 0x0f766e, 0x94a3b8);
  editGrid.position.set(0, 0.036, -5.0);
  const gridMats = Array.isArray(editGrid.material) ? editGrid.material : [editGrid.material];
  gridMats.forEach((m) => {
    m.transparent = true;
    m.opacity = 0.32;
  });
  editGrid.visible = false;
  root.add(editGrid);

  // Baseboard trim
  const northBase = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.12, 0.05),
    mats.darkMetal
  );
  northBase.position.set(0, 0.06, northZ + 0.16);
  root.add(northBase);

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

  // High-resolution interactive Widescreen Approvals & Governance Console
  let approvalsScreenTex = createApprovalsScreenTexture(0, false, "", "", "", anisotropy);
  trackTexture(approvalsScreenTex);
  const approvalsScreenMat = new THREE.MeshStandardMaterial({
    map: approvalsScreenTex,
    roughness: 0.22,
    metalness: 0.05,
    emissive: 0x0f172a,
    emissiveMap: approvalsScreenTex,
    emissiveIntensity: 0.52,
  });

  const screenMountBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.32), mats.darkMetal);
  screenMountBase.position.set(0.65, 1.02, 0.05);
  approvalGroup.add(screenMountBase);
  [-0.38, 0.38].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.038, 0.56, 12), mats.brushedAlum);
    post.position.set(0.65 + px, 1.28, 0.05);
    approvalGroup.add(post);
  });

  // Large curved-feel widescreen Governance & Approvals Display
  const screenBack = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.18, 0.06), mats.darkMetal);
  screenBack.position.set(0.65, 1.74, 0.02);
  screenBack.rotation.y = -0.22;
  screenBack.rotation.x = -0.06;
  screenBack.castShadow = true;
  approvalGroup.add(screenBack);

  const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(1.84, 1.14, 0.065), mats.plasticDark);
  screenBezel.position.set(0.65, 1.74, 0.02);
  screenBezel.rotation.y = -0.22;
  screenBezel.rotation.x = -0.06;
  approvalGroup.add(screenBezel);

  const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(1.80, 1.10), approvalsScreenMat);
  screenFace.position.set(0.65, 1.74, 0.054);
  screenFace.rotation.y = -0.22;
  screenFace.rotation.x = -0.06;
  approvalGroup.add(screenFace);

  // Overhead ambient LED indicator light on the screen
  const screenLedMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });
  const screenLed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.025, 0.03), screenLedMat);
  screenLed.position.set(0.65, 2.34, 0.02);
  screenLed.rotation.y = -0.22;
  screenLed.rotation.x = -0.06;
  approvalGroup.add(screenLed);

  addProxyBox(
    approvalGroup,
    [3.6, 2.5, 1.8],
    [0.3, 1.3, 0],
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

  // === EAST WING GLASS PARTITIONS & 3 DEDICATED ROOMS ===
  const wingDividerX = 12.6;
  const partH = 3.15;

  // Helper to build a framed glass partition segment along Z or X
  const addGlassPartitionZ = (x: number, zMin: number, zMax: number) => {
    const len = zMax - zMin;
    const cz = (zMin + zMax) / 2;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, partH - 0.18), mats.glass);
    pane.rotation.y = Math.PI / 2;
    pane.position.set(x, partH / 2, cz);
    pane.renderOrder = 3;
    root.add(pane);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, len + 0.06), mats.darkMetal);
    topRail.position.set(x, partH, cz);
    root.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, len + 0.06), mats.darkMetal);
    botRail.position.set(x, 0.04, cz);
    root.add(botRail);

    [zMin, zMax].forEach((zp) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, partH + 0.04, 0.11), mats.darkMetal);
      post.position.set(x, partH / 2, zp);
      post.castShadow = true;
      root.add(post);
    });
  };

  const addGlassPartitionX = (z: number, xMin: number, xMax: number) => {
    const len = xMax - xMin;
    const cx = (xMin + xMax) / 2;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, partH - 0.18), mats.glass);
    pane.position.set(cx, partH / 2, z);
    pane.renderOrder = 3;
    root.add(pane);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.06, 0.09, 0.1), mats.darkMetal);
    topRail.position.set(cx, partH, z);
    root.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.06, 0.08, 0.1), mats.darkMetal);
    botRail.position.set(cx, 0.04, z);
    root.add(botRail);

    for (let px = xMin; px <= xMax + 0.05; px += len / 2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, partH + 0.04, 0.11), mats.darkMetal);
      post.position.set(px, partH / 2, z);
      root.add(post);
    }
  };

  // North partition wall segments leaving three wide 2.2m open doorways along z = -8.5:
  //   Deep Research: x -6.7 .. -4.5  |  Brainstorming: x -1.1 .. +1.1  |  Development: x +4.5 .. +6.7
  const northPartZ = -8.5;
  addGlassPartitionX(northPartZ, -11.85, -6.7);
  addGlassPartitionX(northPartZ, -4.5, -1.1);
  addGlassPartitionX(northPartZ, 1.1, 4.5);
  addGlassPartitionX(northPartZ, 6.7, 11.85);

  // Z-running glass room dividers separating the 3 rooms (from z = -18.35 to -8.65)
  addGlassPartitionZ(-4.0, -18.35, -8.65);
  addGlassPartitionZ(4.0, -18.35, -8.65);

  // Doorway transom headers with room-colored accent strips + crisp nameplates facing main office (+Z)
  const roomDoorHeaders = [
    { x: -5.6, title: "Research Room", sub: "Evidence & citations", color: "#0f766e", hex: 0x0f766e },
    { x: 0.0, title: "Brainstorming Lounge", sub: "Ideation & architecture", color: "#4f46e5", hex: 0x4f46e5 },
    { x: 5.6, title: "Development Office", sub: "Build, test & ship", color: "#2563eb", hex: 0x2563eb },
  ];
  roomDoorHeaders.forEach((rh) => {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.14, 0.12), mats.darkMetal);
    lintel.position.set(rh.x, partH, northPartZ);
    root.add(lintel);

    const accentMat = new THREE.MeshStandardMaterial({
      color: rh.hex,
      emissive: rh.hex,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.15,
    });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.06, 0.15), accentMat);
    strip.position.set(rh.x, partH - 0.09, northPartZ);
    root.add(strip);

    const signTex = createNameplateTexture(rh.title, rh.sub, rh.color, anisotropy);
    trackTexture(signTex);
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.44, 0.06),
      mats.darkMetal
    );
    plaque.position.set(rh.x, partH + 0.27, northPartZ);
    root.add(plaque);

    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.39),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42 })
    );
    face.position.set(rh.x, partH + 0.27, northPartZ + 0.036);
    root.add(face);
  });

  // Reusable composite swivel chair for East Wing rooms
  const buildRoomChair = (x: number, z: number, rotY: number): THREE.Group => {
    const cg = new THREE.Group();
    cg.position.set(x, 0, z);
    cg.rotation.y = rotY;
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.26), mats.darkMetal);
      spoke.position.set(Math.sin(a) * 0.13, 0.055, Math.cos(a) * 0.13);
      spoke.rotation.y = a;
      cg.add(spoke);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.022, 8), mats.plasticDark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(Math.sin(a) * 0.24, 0.025, Math.cos(a) * 0.24);
      cg.add(wheel);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.36, 10), mats.brushedAlum);
    stem.position.y = 0.23;
    cg.add(stem);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.46), mats.chairFabric);
    seat.position.y = 0.44;
    seat.castShadow = true;
    cg.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.05), mats.chairFabric);
    back.position.set(0, 0.74, 0.22);
    back.rotation.x = -0.08;
    back.castShadow = true;
    cg.add(back);
    return cg;
  };

  // --- ROOM 1: DEEP RESEARCH LAB (North-East, center 17.3, -5.65, teal #0f766e) ---
  const researchGroup = new THREE.Group();
  researchGroup.position.set(ZONE_POSITIONS.research.x, 0, ZONE_POSITIONS.research.z);
  root.add(researchGroup);

  const researchRugMat = new THREE.MeshStandardMaterial({
    color: 0xd9ece9,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const researchRug = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.025, 3.8), researchRugMat);
  researchRug.position.set(0, 0.02, 0);
  researchRug.receiveShadow = true;
  researchGroup.add(researchRug);

  const rShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), mats.shadowMat);
  rShadow.rotation.x = -Math.PI / 2;
  rShadow.position.set(0, 0.036, 0);
  researchGroup.add(rShadow);

  // Composite oak + steel research table
  const rTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.065, 1.22), mats.oak);
  rTop.position.set(0, 0.76, 0);
  rTop.castShadow = true;
  rTop.receiveShadow = true;
  researchGroup.add(rTop);
  [[-1.14, -0.48], [-1.14, 0.48], [1.14, -0.48], [1.14, 0.48]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.73, 0.065), mats.darkMetal);
    leg.position.set(lx, 0.365, lz);
    leg.castShadow = true;
    researchGroup.add(leg);
  });
  const rBeam = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.05, 0.05), mats.darkMetal);
  rBeam.position.set(0, 0.14, 0);
  researchGroup.add(rBeam);

  // Dual study monitors + stacked research binders + architect lamp
  const rMonTexL = createMonitorTexture(0, "#0f766e", anisotropy);
  const rMonTexR = createMonitorTexture(2, "#0284c7", anisotropy);
  trackTexture(rMonTexL);
  trackTexture(rMonTexR);
  [
    { x: -0.58, tex: rMonTexL, rotY: 0.16 },
    { x: 0.18, tex: rMonTexR, rotY: -0.1 },
  ].forEach((m) => {
    const mg = new THREE.Group();
    mg.position.set(m.x, 1.07, -0.18);
    mg.rotation.y = m.rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.03), mats.plasticDark);
    body.castShadow = true;
    mg.add(body);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.32),
      new THREE.MeshStandardMaterial({ map: m.tex, emissiveMap: m.tex, emissive: 0x0f172a, emissiveIntensity: 0.42, roughness: 0.24 })
    );
    panel.position.z = 0.017;
    mg.add(panel);
    researchGroup.add(mg);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.12), mats.brushedAlum);
    stand.position.set(m.x, 0.87, -0.2);
    researchGroup.add(stand);
  });
  // Stacked binders
  const binderColors = [0x0f766e, 0x334155, 0x0284c7];
  binderColors.forEach((hex, idx) => {
    const bMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62, metalness: 0.02 });
    const binder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.24), bMat);
    binder.position.set(0.88, 0.82 + idx * 0.058, 0.14);
    binder.rotation.y = (idx - 1) * 0.12;
    binder.castShadow = true;
    researchGroup.add(binder);
  });
  // Architect lamp on left corner
  const rLampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.025, 14), mats.darkMetal);
  rLampBase.position.set(-1.08, 0.805, 0.22);
  researchGroup.add(rLampBase);
  const rLampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.44, 8), mats.darkMetal);
  rLampArm.position.set(-1.04, 1.01, 0.2);
  rLampArm.rotation.z = -0.22;
  researchGroup.add(rLampArm);
  const rLampHead = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.11, 14), mats.lampGlow);
  rLampHead.position.set(-0.92, 1.21, 0.18);
  rLampHead.rotation.z = -0.45;
  researchGroup.add(rLampHead);

  // 2 swivel chairs
  researchGroup.add(buildRoomChair(-0.62, 0.92, 0.12));
  researchGroup.add(buildRoomChair(0.62, 0.92, -0.18));

  // Low oak bookshelf pier on north wall with varied-height muted hardcover books
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(0, 0, -2.52);
  const shelfBody = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 0.44), mats.walnut);
  shelfBody.position.y = 0.46;
  shelfBody.castShadow = true;
  shelfBody.receiveShadow = true;
  shelfGroup.add(shelfBody);
  const shelfTop = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.05, 0.48), mats.oak);
  shelfTop.position.y = 0.945;
  shelfGroup.add(shelfTop);
  const bookPalette = [0x0f766e, 0x334155, 0x475569, 0x1e3a8a, 0x64748b, 0x94a3b8];
  for (let b = 0; b < 14; b++) {
    const bh = 0.22 + (b % 4) * 0.035;
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, bh, 0.2),
      new THREE.MeshStandardMaterial({ color: bookPalette[b % bookPalette.length], roughness: 0.78 })
    );
    book.position.set(-1.15 + b * 0.085, 0.97 + bh / 2, 0);
    book.castShadow = true;
    shelfGroup.add(book);
  }
  researchGroup.add(shelfGroup);

  // Framed Citation & Evidence Display on east wall facing -X
  const rFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.02, 3.26), mats.darkMetal);
  rFrame.position.set(4.52, 2.15, 0);
  rFrame.castShadow = true;
  researchGroup.add(rFrame);
  let researchBoardTex = createResearchBoardTexture(0, anisotropy);
  const researchScreenMat = new THREE.MeshStandardMaterial({
    map: researchBoardTex,
    roughness: 0.34,
    metalness: 0.04,
    emissive: 0x0f172a,
    emissiveMap: researchBoardTex,
    emissiveIntensity: 0.28,
  });
  const rBoardFace = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.86), researchScreenMat);
  rBoardFace.rotation.y = -Math.PI / 2;
  rBoardFace.position.set(4.468, 2.15, 0);
  researchGroup.add(rBoardFace);

  addProxyBox(
    researchGroup,
    [8.2, 2.8, 4.9],
    [0.2, 1.4, 0],
    { kind: "research" },
    clickProxies
  );

  // --- ROOM 2: BRAINSTORMING STUDIO (Mid-East, center 17.3, 0.0, indigo #4f46e5) ---
  const brainstormGroup = new THREE.Group();
  brainstormGroup.position.set(ZONE_POSITIONS.brainstorm.x, 0, ZONE_POSITIONS.brainstorm.z);
  root.add(brainstormGroup);

  const bsRugMat = new THREE.MeshStandardMaterial({
    color: 0xe3e4f4,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const bsRug = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.025, 3.8), bsRugMat);
  bsRug.position.set(0, 0.02, 0);
  bsRug.receiveShadow = true;
  brainstormGroup.add(bsRug);

  const bsShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.7), mats.shadowMat);
  bsShadow.rotation.x = -Math.PI / 2;
  bsShadow.position.set(0, 0.036, 0);
  brainstormGroup.add(bsShadow);

  // Beveled oak low coffee table with steel hairpin legs
  const ctShape = new THREE.Shape();
  ctShape.absarc(-0.55, 0, 0.48, Math.PI / 2, (Math.PI * 3) / 2, false);
  ctShape.lineTo(0.55, -0.48);
  ctShape.absarc(0.55, 0, 0.48, -Math.PI / 2, Math.PI / 2, false);
  ctShape.lineTo(-0.55, 0.48);
  const ctGeo = new THREE.ExtrudeGeometry(ctShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  ctGeo.rotateX(Math.PI / 2);
  const ctTop = new THREE.Mesh(ctGeo, mats.oak);
  ctTop.position.set(0, 0.52, 0);
  ctTop.castShadow = true;
  ctTop.receiveShadow = true;
  brainstormGroup.add(ctTop);
  [[-0.78, -0.32], [-0.78, 0.32], [0.78, -0.32], [0.78, 0.32]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.48, 8), mats.darkMetal);
    leg.position.set(lx, 0.24, lz);
    leg.rotation.z = lx < 0 ? 0.14 : -0.14;
    leg.castShadow = true;
    brainstormGroup.add(leg);
  });

  // Sketch pads + sticky note stack + mugs on coffee table
  const sketchPad = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.018, 0.34),
    mats.ceramic
  );
  sketchPad.position.set(-0.28, 0.54, 0.04);
  sketchPad.rotation.y = 0.18;
  brainstormGroup.add(sketchPad);
  const stickyStack = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.032, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.72 })
  );
  stickyStack.position.set(0.32, 0.548, -0.08);
  stickyStack.rotation.y = -0.25;
  brainstormGroup.add(stickyStack);
  const marker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.16, 8),
    new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.4 })
  );
  marker.rotation.z = Math.PI / 2;
  marker.position.set(0.12, 0.538, 0.18);
  brainstormGroup.add(marker);

  // 2 composite upholstered studio lounge chairs with armrests & accent cushions
  const loungeFabricMat = new THREE.MeshStandardMaterial({
    color: 0x4338ca,
    roughness: 0.88,
    metalness: 0.0,
  });
  const cushionAccentMat = new THREE.MeshStandardMaterial({
    color: 0xe0e7ff,
    roughness: 0.86,
    metalness: 0.0,
  });
  const buildLoungeChair = (cx: number, cz: number, rotY: number) => {
    const lg = new THREE.Group();
    lg.position.set(cx, 0, cz);
    lg.rotation.y = rotY;
    [[-0.32, -0.28], [-0.32, 0.28], [0.32, -0.28], [0.32, 0.28]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.26, 8), mats.walnut);
      leg.position.set(lx, 0.13, lz);
      leg.castShadow = true;
      lg.add(leg);
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.68), loungeFabricMat);
    base.position.y = 0.34;
    base.castShadow = true;
    lg.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.16), loungeFabricMat);
    back.position.set(0, 0.64, 0.26);
    back.rotation.x = -0.14;
    back.castShadow = true;
    lg.add(back);
    [-0.36, 0.36].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.64), loungeFabricMat);
      arm.position.set(ax, 0.49, 0);
      arm.castShadow = true;
      lg.add(arm);
    });
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.1), cushionAccentMat);
    pillow.position.set(0, 0.56, 0.14);
    pillow.rotation.x = -0.24;
    lg.add(pillow);
    return lg;
  };
  brainstormGroup.add(buildLoungeChair(-1.45, 1.52, -0.35));
  brainstormGroup.add(buildLoungeChair(1.45, 1.52, 0.35));

  // Rolling flip-chart easel in north-east corner
  const flipGroup = new THREE.Group();
  flipGroup.position.set(3.0, 0, -1.72);
  flipGroup.rotation.y = -Math.PI * 0.72;
  const flipBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.48), mats.darkMetal);
  flipBase.position.y = 0.04;
  flipGroup.add(flipBase);
  [-0.4, 0.4].forEach((px) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.78, 0.05), mats.darkMetal);
    leg.position.set(px, 0.92, 0);
    leg.castShadow = true;
    flipGroup.add(leg);
  });
  const flipBoard = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.15, 0.045), mats.ceramic);
  flipBoard.position.set(0, 1.38, 0.03);
  flipBoard.castShadow = true;
  flipGroup.add(flipBoard);
  const flipHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.12, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.48 })
  );
  flipHeader.position.set(0, 1.88, 0.035);
  flipGroup.add(flipHeader);
  brainstormGroup.add(flipGroup);

  // Large framed Idea Whiteboard on east wall facing -X
  const bsFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.02, 3.26), mats.darkMetal);
  bsFrame.position.set(4.52, 2.15, 0);
  bsFrame.castShadow = true;
  brainstormGroup.add(bsFrame);
  const brainstormBoardTex = createBrainstormBoardTexture(anisotropy);
  trackTexture(brainstormBoardTex);
  const brainstormScreenMat = new THREE.MeshStandardMaterial({
    map: brainstormBoardTex,
    roughness: 0.36,
    metalness: 0.03,
    emissive: 0x1e1b4b,
    emissiveMap: brainstormBoardTex,
    emissiveIntensity: 0.16,
  });
  const bsFace = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.86), brainstormScreenMat);
  bsFace.rotation.y = -Math.PI / 2;
  bsFace.position.set(4.468, 2.15, 0);
  brainstormGroup.add(bsFace);

  addProxyBox(
    brainstormGroup,
    [8.2, 2.8, 4.9],
    [0.2, 1.4, 0],
    { kind: "brainstorm" },
    clickProxies
  );

  // --- ROOM 3: DEVELOPMENT WORKSHOP (South-East, center 17.3, +5.65, blue #2563eb) ---
  const devGroup = new THREE.Group();
  devGroup.position.set(ZONE_POSITIONS.development.x, 0, ZONE_POSITIONS.development.z);
  root.add(devGroup);

  const devRugMat = new THREE.MeshStandardMaterial({
    color: 0xdbe5f4,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const devRug = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.025, 3.8), devRugMat);
  devRug.position.set(0, 0.02, 0);
  devRug.receiveShadow = true;
  devGroup.add(devRug);

  const dShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.75), mats.shadowMat);
  dShadow.rotation.x = -Math.PI / 2;
  dShadow.position.set(0, 0.036, 0);
  devGroup.add(dShadow);

  // Engineering workstation pod
  const dTop = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.065, 1.15), mats.walnut);
  dTop.position.set(0, 0.76, 0);
  dTop.castShadow = true;
  dTop.receiveShadow = true;
  devGroup.add(dTop);
  [[-1.16, -0.46], [-1.16, 0.46], [1.16, -0.46], [1.16, 0.46]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.73, 0.065), mats.darkMetal);
    leg.position.set(lx, 0.365, lz);
    leg.castShadow = true;
    devGroup.add(leg);
  });

  // Twin curved-feel ultrawide engineering monitors + mechanical keyboards
  const dMonTexL = createMonitorTexture(1, "#2563eb", anisotropy);
  const dMonTexR = createMonitorTexture(2, "#0ea5e9", anisotropy);
  trackTexture(dMonTexL);
  trackTexture(dMonTexR);
  [
    { x: -0.62, tex: dMonTexL, rotY: 0.14 },
    { x: 0.62, tex: dMonTexR, rotY: -0.14 },
  ].forEach((m) => {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.28, 10), mats.brushedAlum);
    stand.position.set(m.x, 0.9, -0.22);
    devGroup.add(stand);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.4, 0.035), mats.plasticDark);
    body.position.set(m.x, 1.12, -0.16);
    body.rotation.y = m.rotY;
    body.castShadow = true;
    devGroup.add(body);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.35),
      new THREE.MeshStandardMaterial({ map: m.tex, emissiveMap: m.tex, emissive: 0x0f172a, emissiveIntensity: 0.5, roughness: 0.22 })
    );
    panel.position.set(m.x, 1.12, -0.14);
    panel.rotation.y = m.rotY;
    devGroup.add(panel);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.14), mats.brushedAlum);
    kb.position.set(m.x, 0.805, 0.2);
    devGroup.add(kb);
  });

  // Vertical LED build server tower on left side of desk
  const buildTower = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.58, 0.48), mats.darkMetal);
  buildTower.position.set(-1.12, 0.3, -0.22);
  buildTower.castShadow = true;
  devGroup.add(buildTower);
  const towerLedMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const towerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.02), towerLedMat);
  towerStrip.position.set(-0.98, 0.3, 0.025);
  devGroup.add(towerStrip);

  devGroup.add(buildRoomChair(-0.62, 0.9, 0.1));
  devGroup.add(buildRoomChair(0.62, 0.9, -0.12));

  // Hardware / Device Prototype Bench against south-east wall
  const benchGroup = new THREE.Group();
  benchGroup.position.set(2.45, 0, 2.02);
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.72), mats.oak);
  benchTop.position.set(0, 0.82, 0);
  benchTop.castShadow = true;
  benchGroup.add(benchTop);
  const benchBody = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.78, 0.62), mats.ceramic);
  benchBody.position.set(0, 0.39, 0);
  benchBody.castShadow = true;
  benchGroup.add(benchBody);
  // Tablet & phone test stands
  [-0.55, 0, 0.48].forEach((tx, idx) => {
    const devH = idx === 0 ? 0.32 : idx === 1 ? 0.24 : 0.18;
    const devW = idx === 0 ? 0.44 : idx === 1 ? 0.3 : 0.11;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.12), mats.brushedAlum);
    stand.position.set(tx, 0.88, 0);
    benchGroup.add(stand);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(devW, devH, 0.022), mats.plasticDark);
    screen.position.set(tx, 0.88 + devH / 2, 0.02);
    screen.rotation.x = -0.22;
    screen.castShadow = true;
    benchGroup.add(screen);
  });
  devGroup.add(benchGroup);

  // Wall-mounted CI Pipeline Display on east wall facing -X
  const dFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.02, 3.26), mats.darkMetal);
  dFrame.position.set(4.52, 2.15, 0);
  dFrame.castShadow = true;
  devGroup.add(dFrame);
  let devBoardTex = createDevPipelineTexture(0, 0, anisotropy);
  const devScreenMat = new THREE.MeshStandardMaterial({
    map: devBoardTex,
    roughness: 0.28,
    metalness: 0.05,
    emissive: 0x0f172a,
    emissiveMap: devBoardTex,
    emissiveIntensity: 0.45,
  });
  const dFace = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.86), devScreenMat);
  dFace.rotation.y = -Math.PI / 2;
  dFace.position.set(4.468, 2.15, 0);
  devGroup.add(dFace);

  addProxyBox(
    devGroup,
    [8.2, 2.8, 4.9],
    [0.2, 1.4, 0],
    { kind: "development" },
    clickProxies
  );

  // === ARCHITECTURAL POTTED PLANTS ===
  [
    { x: -10.8, z: -7.2, s: 1.2 },
    { x: 4.5, z: -7.2, s: 1.1 },
    { x: -10.8, z: 6.4, s: 1.15 },
    { x: 10.8, z: 6.9, s: 1.1 },
    { x: 7.4, z: -7.2, s: 0.95 },
    { x: 13.7, z: -7.35, s: 0.98 },
    { x: 13.7, z: 1.85, s: 0.96 },
    { x: 13.7, z: 7.4, s: 1.0 },
  ].forEach((p) => {
    const planter = buildPlanter(p.s, mats);
    planter.position.set(p.x, 0, p.z);
    root.add(planter);
  });

  // === DYNAMIC TEAM ROOMS & SECOND STORY BUILDING ===
  if (teams && teams.length > 0) {
    teams.forEach((team, idx) => {
      const isFloor2 = idx >= 3;
      const roomIdx = idx % 3;
      const rx = roomIdx === 0 ? -8.0 : roomIdx === 1 ? 0.0 : 8.0;
      const rz = isFloor2 ? (roomIdx === 0 ? -13.5 : roomIdx === 1 ? -13.5 : -13.5) : (roomIdx === 0 ? 12.0 : roomIdx === 1 ? 12.0 : 12.0);
      const groupY = isFloor2 ? 4.9 : 0;
      
      const teamGroup = new THREE.Group();
      teamGroup.position.set(rx, groupY, rz);
      root.add(teamGroup);

      const memberCount = Math.max(3, team.members?.length || 3);
      const teamRugMat = new THREE.MeshStandardMaterial({
        color: 0x1e3a8a,
        roughness: 0.82,
        metalness: 0.05,
      });
      const teamRug = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.02, 5.2), teamRugMat);
      teamRug.position.set(0, 0.015, 0);
      teamGroup.add(teamRug);

      const teamSignTex = createNameplateTexture(`${team.emoji || "🚀"} ${team.name}`, `${memberCount} members • ${team.taskFocus || "Active team"}`, "#2563eb", anisotropy);
      trackTexture(teamSignTex);
      const teamSign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 0.52),
        new THREE.MeshStandardMaterial({ map: teamSignTex, roughness: 0.4 })
      );
      teamSign.position.set(0, 2.7, -2.6);
      teamGroup.add(teamSign);

      for (let m = 0; m < memberCount; m++) {
        const col = m % 3;
        const row = Math.floor(m / 3);
        const wx = (col - 1) * 2.2;
        const wz = (row - 0.5) * 1.8;
        
        const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.8), mats.oak);
        deskTop.position.set(wx, 0.75, wz);
        deskTop.castShadow = true;
        teamGroup.add(deskTop);

        [-0.7, 0.7].forEach((dx) => {
          [-0.35, 0.35].forEach((dz) => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), mats.darkMetal);
            leg.position.set(wx + dx, 0.36, wz + dz);
            teamGroup.add(leg);
          });
        });

        const mon = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.04), mats.plasticDark);
        mon.position.set(wx, 1.05, wz - 0.2);
        teamGroup.add(mon);

        const chair = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), mats.chairFabric);
        chair.position.set(wx, 0.45, wz + 0.6);
        teamGroup.add(chair);
      }
    });

    if (teams.length > 3) {
      const floor2Slab = new THREE.Mesh(
        new THREE.BoxGeometry(OFFICE_DIMS.width, 0.24, OFFICE_DIMS.depth),
        mats.floorOak
      );
      floor2Slab.position.set(0, 4.9, 0);
      floor2Slab.receiveShadow = true;
      root.add(floor2Slab);

      const floor2Ceiling = new THREE.Mesh(
        new THREE.BoxGeometry(OFFICE_DIMS.width, 0.24, OFFICE_DIMS.depth),
        mats.plaster
      );
      floor2Ceiling.position.set(0, 9.8, 0);
      root.add(floor2Ceiling);

      const wallFront = new THREE.Mesh(new THREE.PlaneGeometry(OFFICE_DIMS.width, 4.9), mats.glass);
      wallFront.position.set(0, 7.35, OFFICE_DIMS.halfD);
      root.add(wallFront);

      const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(OFFICE_DIMS.width, 4.9), mats.glass);
      wallBack.rotation.y = Math.PI;
      wallBack.position.set(0, 7.35, -OFFICE_DIMS.halfD);
      root.add(wallBack);
    }
  }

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

  const updateResearchBoard = (brainCount: number) => {
    const nextTex = createResearchBoardTexture(brainCount, anisotropy);
    researchScreenMat.map = nextTex;
    researchScreenMat.emissiveMap = nextTex;
    researchScreenMat.needsUpdate = true;
    researchBoardTex.dispose();
    researchBoardTex = nextTex;
  };

  const updateDevBoard = (runningCount: number, queuedCount: number) => {
    const nextTex = createDevPipelineTexture(runningCount, queuedCount, anisotropy);
    devScreenMat.map = nextTex;
    devScreenMat.emissiveMap = nextTex;
    devScreenMat.needsUpdate = true;
    devBoardTex.dispose();
    devBoardTex = nextTex;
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

  const updateApprovalsBadge = (
    pendingCount: number,
    autoApprove = false,
    activeSummary = "",
    activeBot = "",
    activeTool = ""
  ) => {
    const hex = autoApprove ? 0x10b981 : pendingCount > 0 ? 0xf59e0b : 0x10b981;
    approvalLampMat.color.setHex(hex);
    approvalLampMat.emissive.setHex(hex);
    approvalLampMat.emissiveIntensity = pendingCount > 0 ? 0.95 : 0.45;
    screenLedMat.color.setHex(hex);
    screenLedMat.emissive.setHex(hex);
    screenLedMat.emissiveIntensity = autoApprove ? 0.95 : pendingCount > 0 ? 1.1 : 0.45;

    const oldTex = approvalsScreenMat.map;
    const newTex = createApprovalsScreenTexture(
      pendingCount,
      autoApprove,
      activeBot,
      activeTool,
      activeSummary,
      anisotropy
    );
    trackTexture(newTex);
    approvalsScreenMat.map = newTex;
    approvalsScreenMat.emissiveMap = newTex;
    approvalsScreenMat.needsUpdate = true;
    oldTex?.dispose();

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
    researchRugMat.color.setHex(themeId === "slate" ? 0xcfdbe0 : 0xd9ece9);
    bsRugMat.color.setHex(themeId === "slate" ? 0xd2d5e6 : 0xe3e4f4);
    devRugMat.color.setHex(themeId === "slate" ? 0xcad8eb : 0xdbe5f4);
  };

  const applyLightingMood = (
    mood: ResolvedLightingMood,
    scene: THREE.Scene,
    lighting: OfficeLightingRig
  ) => {
    if (mood === "day") {
      scene.background = new THREE.Color(0xdce5ef);
      scene.fog = new THREE.Fog(0xdce5ef, 34, 78);
      lighting.hemi.color.setHex(0xeef5ff);
      lighting.hemi.groundColor.setHex(0xa89278);
      lighting.hemi.intensity = 0.95;
      lighting.keyLight.color.setHex(0xfff1dc);
      lighting.keyLight.intensity = 1.85;
      lighting.keyLight.position.set(-10, 19, 14);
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
      researchScreenMat.emissiveIntensity = 0.28;
      brainstormScreenMat.emissiveIntensity = 0.16;
      devScreenMat.emissiveIntensity = 0.45;
    } else if (mood === "dusk") {
      scene.background = new THREE.Color(0x524c63);
      scene.fog = new THREE.Fog(0x524c63, 34, 78);
      lighting.hemi.color.setHex(0xd8b4fe);
      lighting.hemi.groundColor.setHex(0x5b4636);
      lighting.hemi.intensity = 0.78;
      lighting.keyLight.color.setHex(0xfdb97d);
      lighting.keyLight.intensity = 1.55;
      lighting.keyLight.position.set(-14, 10, 12);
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
      researchScreenMat.emissiveIntensity = 0.48;
      brainstormScreenMat.emissiveIntensity = 0.34;
      devScreenMat.emissiveIntensity = 0.68;
    } else {
      scene.background = new THREE.Color(0x161f2e);
      scene.fog = new THREE.Fog(0x161f2e, 32, 74);
      lighting.hemi.color.setHex(0x64748b);
      lighting.hemi.groundColor.setHex(0x1e293b);
      lighting.hemi.intensity = 0.62;
      lighting.keyLight.color.setHex(0xcbd5e1);
      lighting.keyLight.intensity = 0.9;
      lighting.keyLight.position.set(-10, 16, 12);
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
      researchScreenMat.emissiveIntensity = 0.72;
      brainstormScreenMat.emissiveIntensity = 0.52;
      devScreenMat.emissiveIntensity = 0.92;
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
    researchBoardTex.dispose();
    devBoardTex.dispose();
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
    updateResearchBoard,
    updateDevBoard,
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

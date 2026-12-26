import * as THREE from "three";
import type { BotProfile } from "../../../shared/botTypes";
import { ACTIVITY_META, BotActivityState, Vec2 } from "./officeLayout";

export interface SharedBotAssets {
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;
  ringGeo: THREE.RingGeometry;
  shellMat: THREE.MeshStandardMaterial;
  darkTrimMat: THREE.MeshStandardMaterial;
  brushedMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  cupMat: THREE.MeshStandardMaterial;
  thighGeo: THREE.CapsuleGeometry;
  bootGeo: THREE.BoxGeometry;
  soleGeo: THREE.BoxGeometry;
  torsoGeo: THREE.CylinderGeometry;
  chestGeo: THREE.BoxGeometry;
  collarGeo: THREE.TorusGeometry;
  sleeveGeo: THREE.CapsuleGeometry;
  handGeo: THREE.SphereGeometry;
  neckGeo: THREE.CylinderGeometry;
  headGeo: THREE.BoxGeometry;
  headCapGeo: THREE.CylinderGeometry;
  visorGeo: THREE.BoxGeometry;
  eyeGeo: THREE.BoxGeometry;
  earCupGeo: THREE.CylinderGeometry;
  bandGeo: THREE.TorusGeometry;
  stemGeo: THREE.CylinderGeometry;
  tipGeo: THREE.SphereGeometry;
  cupGeo: THREE.CylinderGeometry;
  proxyGeo: THREE.BoxGeometry;
  proxyMat: THREE.MeshBasicMaterial;
}

export function createSharedBotAssets(shadowTex: THREE.Texture): SharedBotAssets {
  return {
    shadowGeo: new THREE.PlaneGeometry(0.82, 0.82),
    shadowMat: new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    ringGeo: new THREE.RingGeometry(0.38, 0.48, 28),
    shellMat: new THREE.MeshStandardMaterial({
      color: 0xf4f6f9,
      roughness: 0.34,
      metalness: 0.08,
    }),
    darkTrimMat: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.35,
    }),
    brushedMat: new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.86,
    }),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    cupMat: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.28,
      metalness: 0.04,
    }),
    thighGeo: new THREE.CapsuleGeometry(0.068, 0.26, 6, 10),
    bootGeo: new THREE.BoxGeometry(0.14, 0.11, 0.22),
    soleGeo: new THREE.BoxGeometry(0.15, 0.035, 0.23),
    torsoGeo: new THREE.CylinderGeometry(0.19, 0.165, 0.5, 14),
    chestGeo: new THREE.BoxGeometry(0.22, 0.28, 0.14),
    collarGeo: new THREE.TorusGeometry(0.145, 0.025, 8, 18),
    sleeveGeo: new THREE.CapsuleGeometry(0.056, 0.24, 6, 10),
    handGeo: new THREE.SphereGeometry(0.058, 10, 10),
    neckGeo: new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10),
    headGeo: new THREE.BoxGeometry(0.38, 0.31, 0.33),
    headCapGeo: new THREE.CylinderGeometry(0.16, 0.19, 0.06, 14),
    visorGeo: new THREE.BoxGeometry(0.3, 0.15, 0.05),
    eyeGeo: new THREE.BoxGeometry(0.058, 0.036, 0.01),
    earCupGeo: new THREE.CylinderGeometry(0.075, 0.075, 0.045, 14),
    bandGeo: new THREE.TorusGeometry(0.205, 0.016, 8, 18, Math.PI),
    stemGeo: new THREE.CylinderGeometry(0.01, 0.012, 0.13, 8),
    tipGeo: new THREE.SphereGeometry(0.032, 10, 10),
    cupGeo: new THREE.CylinderGeometry(0.046, 0.036, 0.095, 12),
    proxyGeo: new THREE.BoxGeometry(0.76, 1.78, 0.76),
    proxyMat: new THREE.MeshBasicMaterial({ visible: false }),
  };
}

export function disposeSharedBotAssets(assets: SharedBotAssets) {
  Object.values(assets).forEach((v) => {
    if (v && typeof (v as { dispose?: () => void }).dispose === "function") {
      (v as { dispose: () => void }).dispose();
    }
  });
}

export interface BotCharacterRig {
  botId: string;
  name: string;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  cupMesh: THREE.Mesh;
  jacketMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  antennaTipMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  proxy: THREE.Mesh;
  state: BotActivityState;
  seated: boolean;
  isMoving: boolean;
  targetPos: { x: number; z: number };
  waypoints: Vec2[];
  targetFacing: number;
  phase: number;
  wanderTimer: number;
  wanderMode: "desk" | "kanban" | "coffee" | "brain";
  reason: string;
  taskTitle?: string;
}

export function createBotCharacterRig(
  bot: BotProfile,
  accentHex: number,
  shared: SharedBotAssets,
  startPos: { x: number; z: number },
  startFacing: number,
  phaseOffset: number
): BotCharacterRig {
  const group = new THREE.Group();
  group.position.set(startPos.x, 0, startPos.z);
  group.rotation.y = startFacing;

  const shadow = new THREE.Mesh(shared.shadowGeo, shared.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ringMesh = new THREE.Mesh(shared.ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.032;
  ringMesh.visible = false;
  group.add(ringMesh);

  // Only per-bot color materials are uniquely allocated
  const jacketMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: ACTIVITY_META.idle.visorHex,
    emissiveIntensity: 0.55,
    roughness: 0.16,
    metalness: 0.2,
  });
  const antennaTipMat = new THREE.MeshStandardMaterial({
    color: ACTIVITY_META.idle.visorHex,
    emissive: ACTIVITY_META.idle.visorHex,
    emissiveIntensity: 0.6,
    roughness: 0.25,
    metalness: 0.15,
  });

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const makeLeg = (x: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(x, 0.52, 0);
    const thigh = new THREE.Mesh(shared.thighGeo, shared.darkTrimMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    legPivot.add(thigh);
    const boot = new THREE.Mesh(shared.bootGeo, shared.darkTrimMat);
    boot.position.set(0, -0.455, 0.04);
    boot.castShadow = true;
    legPivot.add(boot);
    const sole = new THREE.Mesh(shared.soleGeo, shared.shellMat);
    sole.position.set(0, -0.502, 0.04);
    legPivot.add(sole);
    bodyPivot.add(legPivot);
    return legPivot;
  };
  const leftLeg = makeLeg(-0.11);
  const rightLeg = makeLeg(0.11);

  const torso = new THREE.Mesh(shared.torsoGeo, jacketMat);
  torso.position.y = 0.78;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const chestPlate = new THREE.Mesh(shared.chestGeo, shared.shellMat);
  chestPlate.position.set(0, 0.8, 0.125);
  bodyPivot.add(chestPlate);

  const collar = new THREE.Mesh(shared.collarGeo, shared.brushedMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.035;
  bodyPivot.add(collar);

  const makeArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.245, 0.96, 0);
    const sleeve = new THREE.Mesh(shared.sleeveGeo, jacketMat);
    sleeve.position.y = -0.17;
    sleeve.castShadow = true;
    armPivot.add(sleeve);
    const hand = new THREE.Mesh(shared.handGeo, shared.shellMat);
    hand.position.y = -0.35;
    hand.castShadow = true;
    armPivot.add(hand);
    bodyPivot.add(armPivot);
    return armPivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Coffee cup prop attached to right hand (visible only when on Break)
  const cupMesh = new THREE.Mesh(shared.cupGeo, shared.cupMat);
  cupMesh.position.set(0, -0.36, 0.09);
  cupMesh.visible = false;
  rightArm.add(cupMesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24, 0);
  bodyPivot.add(headGroup);

  const neck = new THREE.Mesh(shared.neckGeo, shared.brushedMat);
  neck.position.y = -0.14;
  headGroup.add(neck);

  const head = new THREE.Mesh(shared.headGeo, shared.shellMat);
  head.position.y = 0.04;
  head.castShadow = true;
  headGroup.add(head);

  const headCap = new THREE.Mesh(shared.headCapGeo, shared.shellMat);
  headCap.position.y = 0.21;
  headGroup.add(headCap);

  const visor = new THREE.Mesh(shared.visorGeo, visorMat);
  visor.position.set(0, 0.05, 0.162);
  headGroup.add(visor);

  [-0.072, 0.072].forEach((ex) => {
    const eye = new THREE.Mesh(shared.eyeGeo, shared.eyeMat);
    eye.position.set(ex, 0.058, 0.19);
    headGroup.add(eye);
  });

  [-0.205, 0.205].forEach((hx) => {
    const cup = new THREE.Mesh(shared.earCupGeo, shared.darkTrimMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(hx, 0.05, 0);
    headGroup.add(cup);
  });
  const band = new THREE.Mesh(shared.bandGeo, shared.brushedMat);
  band.position.set(0, 0.06, 0);
  headGroup.add(band);

  const stem = new THREE.Mesh(shared.stemGeo, shared.brushedMat);
  stem.position.set(0, 0.29, 0);
  headGroup.add(stem);
  const tip = new THREE.Mesh(shared.tipGeo, antennaTipMat);
  tip.position.set(0, 0.365, 0);
  headGroup.add(tip);

  const proxy = new THREE.Mesh(shared.proxyGeo, shared.proxyMat);
  proxy.position.set(0, 0.89, 0);
  proxy.layers.set(1);
  proxy.userData = { kind: "bot", botId: bot.id };
  group.add(proxy);

  return {
    botId: bot.id,
    name: bot.name,
    group,
    bodyPivot,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    cupMesh,
    jacketMat,
    visorMat,
    antennaTipMat,
    ringMat,
    ringMesh,
    proxy,
    state: "idle",
    seated: true,
    isMoving: false,
    targetPos: { x: startPos.x, z: startPos.z },
    waypoints: [],
    targetFacing: startFacing,
    phase: phaseOffset,
    wanderTimer: 6 + phaseOffset * 3.1,
    wanderMode: "desk",
    reason: "At workstation",
  };
}

export function assignBotPath(rig: BotCharacterRig, dest: Vec2, path: Vec2[]) {
  rig.targetPos.x = dest.x;
  rig.targetPos.z = dest.z;
  rig.waypoints = path.length > 0 ? path : [dest];
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export function updateBotCharacterRig(
  rig: BotCharacterRig,
  dt: number,
  elapsed: number,
  allRigs?: Iterable<BotCharacterRig>
) {
  // Follow next waypoint along A* path
  let activeTarget = rig.waypoints[0] || rig.targetPos;
  let dx = activeTarget.x - rig.group.position.x;
  let dz = activeTarget.z - rig.group.position.z;
  let dist = Math.hypot(dx, dz);

  while (rig.waypoints.length > 1 && dist < 0.22) {
    rig.waypoints.shift();
    activeTarget = rig.waypoints[0];
    dx = activeTarget.x - rig.group.position.x;
    dz = activeTarget.z - rig.group.position.z;
    dist = Math.hypot(dx, dz);
  }

  // Tint visor & antenna cleanly based on current live state
  const targetHex = ACTIVITY_META[rig.state].visorHex;
  rig.visorMat.emissive.setHex(targetHex);
  rig.antennaTipMat.color.setHex(targetHex);
  rig.antennaTipMat.emissive.setHex(targetHex);
  rig.cupMesh.visible = rig.wanderMode === "coffee" && !rig.seated && dist < 0.8;

  const isWalking = dist > 0.14;
  rig.isMoving = isWalking;

  if (isWalking) {
    const speed =
      rig.state === "standup" || rig.state === "working" || rig.state === "skill_gym"
        ? 2.55
        : 1.85;
    let vx = dx / dist;
    let vz = dz / dist;

    // Soft neighbor separation steering so bots don't merge in corridors
    if (allRigs) {
      let sepX = 0;
      let sepZ = 0;
      for (const other of allRigs) {
        if (other.botId === rig.botId) continue;
        const ox = rig.group.position.x - other.group.position.x;
        const oz = rig.group.position.z - other.group.position.z;
        const d = Math.hypot(ox, oz);
        if (d > 0.01 && d < 0.85) {
          const push = (0.85 - d) * 0.85;
          sepX += (ox / d) * push;
          sepZ += (oz / d) * push;
        }
      }
      vx += sepX;
      vz += sepZ;
      const vLen = Math.hypot(vx, vz) || 1;
      vx /= vLen;
      vz /= vLen;
    }

    const step = Math.min(dist, speed * dt);
    rig.group.position.x += vx * step;
    rig.group.position.z += vz * step;

    const moveAngle = Math.atan2(vx, vz);
    rig.group.rotation.y = dampAngle(rig.group.rotation.y, moveAngle, 9, dt);

    const stride = elapsed * (speed * 4.2) + rig.phase;
    rig.bodyPivot.position.y = THREE.MathUtils.damp(
      rig.bodyPivot.position.y,
      Math.abs(Math.sin(stride)) * 0.045,
      12,
      dt
    );
    rig.leftLeg.rotation.x = Math.sin(stride) * 0.55;
    rig.rightLeg.rotation.x = -Math.sin(stride) * 0.55;
    rig.leftArm.rotation.x = -Math.sin(stride) * 0.45;
    rig.rightArm.rotation.x = Math.sin(stride) * 0.45;
    rig.headGroup.rotation.y = THREE.MathUtils.damp(rig.headGroup.rotation.y, 0, 6, dt);
    rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, 0, 6, dt);
  } else {
    rig.waypoints = [];
    rig.group.rotation.y = dampAngle(rig.group.rotation.y, rig.targetFacing, 7, dt);

    if (rig.seated) {
      rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, -0.14, 8, dt);
      rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -1.25, 8, dt);
      rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -1.25, 8, dt);
      const typing =
        rig.state === "paused"
          ? 0
          : rig.state === "working"
          ? 1
          : rig.state === "idle"
          ? 0.35
          : 0;
      const t = elapsed * (rig.state === "working" ? 10 : 3.2) + rig.phase;
      rig.leftArm.rotation.x = THREE.MathUtils.damp(
        rig.leftArm.rotation.x,
        -0.88 + Math.sin(t) * 0.14 * typing,
        10,
        dt
      );
      rig.rightArm.rotation.x = THREE.MathUtils.damp(
        rig.rightArm.rotation.x,
        -0.88 + Math.cos(t * 1.15) * 0.14 * typing,
        10,
        dt
      );
      rig.headGroup.rotation.x = THREE.MathUtils.damp(
        rig.headGroup.rotation.x,
        rig.state === "paused" ? 0.18 : 0.1 + Math.sin(elapsed * 1.4 + rig.phase) * 0.03,
        6,
        dt
      );
      rig.headGroup.rotation.y = THREE.MathUtils.damp(
        rig.headGroup.rotation.y,
        rig.state === "paused" ? 0 : Math.sin(elapsed * 0.7 + rig.phase) * 0.1,
        5,
        dt
      );
    } else {
      rig.bodyPivot.position.y = THREE.MathUtils.damp(
        rig.bodyPivot.position.y,
        Math.sin(elapsed * 2.1 + rig.phase) * 0.012,
        8,
        dt
      );
      rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 8, dt);
      rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 8, dt);

      if (rig.state === "standup") {
        rig.leftArm.rotation.x = THREE.MathUtils.damp(
          rig.leftArm.rotation.x,
          -0.45 + Math.sin(elapsed * 3.1 + rig.phase) * 0.22,
          8,
          dt
        );
        rig.rightArm.rotation.x = THREE.MathUtils.damp(
          rig.rightArm.rotation.x,
          -0.28 + Math.cos(elapsed * 2.4 + rig.phase) * 0.18,
          8,
          dt
        );
        rig.headGroup.rotation.y = THREE.MathUtils.damp(
          rig.headGroup.rotation.y,
          Math.sin(elapsed * 0.9 + rig.phase) * 0.2,
          5,
          dt
        );
      } else if (rig.state === "approval" || rig.state === "brain_write") {
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.58, 7, dt);
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0.06, 7, dt);
      } else if (rig.state === "brain_read") {
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.3, 7, dt);
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.35, 7, dt);
        rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, -0.22, 5, dt);
      } else if (rig.state === "skill_gym") {
        const pulse = Math.sin(elapsed * 4.5 + rig.phase) * 0.35;
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.9 + pulse, 10, dt);
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.9 - pulse, 10, dt);
      } else if (rig.state === "cleanup") {
        const sweep = Math.sin(elapsed * 5 + rig.phase) * 0.35;
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.55 + sweep, 10, dt);
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.25 - sweep * 0.5, 10, dt);
      } else if (rig.wanderMode === "coffee") {
        rig.rightArm.rotation.x = THREE.MathUtils.damp(
          rig.rightArm.rotation.x,
          -0.95 + Math.sin(elapsed * 1.1 + rig.phase) * 0.14,
          7,
          dt
        );
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0.05, 8, dt);
      } else {
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0.05, 8, dt);
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.05, 8, dt);
      }

      if (rig.state !== "standup") {
        rig.headGroup.rotation.y = THREE.MathUtils.damp(
          rig.headGroup.rotation.y,
          Math.sin(elapsed * 0.9 + rig.phase) * 0.16,
          5,
          dt
        );
      }
      if (rig.state !== "brain_read") {
        rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, -0.04, 5, dt);
      }
    }
  }
}

export function disposeBotCharacterRig(rig: BotCharacterRig) {
  // Shared geometries/materials are disposed once via disposeSharedBotAssets
  rig.jacketMat.dispose();
  rig.visorMat.dispose();
  rig.antennaTipMat.dispose();
  rig.ringMat.dispose();
}

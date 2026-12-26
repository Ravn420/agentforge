import type { GameDevConnectorSpec, GameDevConnectorStatus } from "../../shared/gameDevTypes";
import { CREATION_CONNECTORS } from "./registryCreation";
import { SHIPPING_CONNECTORS } from "./registryShipping";
import { isConnectorConfigured, getMaskedConnectorConfig } from "./security";

export const GAMEDEV_CONNECTORS: GameDevConnectorSpec[] = [
  ...CREATION_CONNECTORS,
  ...SHIPPING_CONNECTORS,
];

const BY_ID = new Map<string, GameDevConnectorSpec>(GAMEDEV_CONNECTORS.map((c) => [c.id, c]));
const BY_NAME = new Map<string, GameDevConnectorSpec>(
  GAMEDEV_CONNECTORS.map((c) => [c.name.toLowerCase(), c])
);

export function getGameDevConnector(idOrName: string): GameDevConnectorSpec | null {
  const key = String(idOrName || "").trim();
  return BY_ID.get(key) || BY_NAME.get(key.toLowerCase()) || null;
}

export function listGameDevStatuses(): GameDevConnectorStatus[] {
  return GAMEDEV_CONNECTORS.map((spec) => {
    const masked = getMaskedConnectorConfig(spec);
    return {
      id: spec.id,
      name: spec.name,
      catalogGroup: spec.catalogGroup,
      category: spec.category,
      desc: spec.desc,
      architecture: spec.architecture,
      architectureLabel: spec.architectureLabel,
      requiresKey: spec.requiresKey,
      configured: masked.configured,
      ready: masked.ready,
      updatedAt: masked.updatedAt,
      actionCount: spec.actions.length,
      presetCount: spec.presets.length,
    };
  });
}

export function getConfiguredGameDevMap(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const spec of GAMEDEV_CONNECTORS) {
    if (spec.requiresKey && isConnectorConfigured(spec)) {
      out[spec.name] = true;
    }
  }
  return out;
}

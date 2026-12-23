import { agencyRoute } from "./agency";

import type { H3Event } from "h3";

interface UnitItem {
  id: string;
  secret: string;
  name?: string | null;
  enabled: boolean;
}

export interface UnitSupply {
  open: boolean;
  items: UnitItem[];
}

// A unit's supply as its head reads it, null to anyone the agency does not answer as one.
export async function headSupply(event: H3Event, unit: number): Promise<UnitSupply | null> {
  try {
    return await agencyRoute<UnitSupply>("GET", `/organisation-supply/${unit}`, undefined, {}, event);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 403) return null;

    throw error;
  }
}

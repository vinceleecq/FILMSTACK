export const gearFormats = ['135', '120', '其他'] as const;
export const gearRegions = ['日系', '德系', '国产', '其他'] as const;

export interface GearCameraDraft {
  name: string;
  brand: string;
  format: (typeof gearFormats)[number];
  region: (typeof gearRegions)[number];
}

export interface GearLens {
  id: string;
  name: string;
}

export interface GearCamera extends GearCameraDraft {
  id: string;
  coverRevision: number;
  lenses: GearLens[];
}

export function gearKey(name: string) {
  return name.trim().normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ');
}

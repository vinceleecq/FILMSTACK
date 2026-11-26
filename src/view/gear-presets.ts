import type { GearCameraDraft } from '../shared/gear';

const groups: { brand: string; region: GearCameraDraft['region']; format: GearCameraDraft['format']; cameras: string[] }[] = [
  { brand: 'Nikon', region: '日系', format: '135', cameras: ['Nikon FM2', 'Nikon FE2', 'Nikon F3', 'Nikon FM3A'] },
  { brand: 'Canon', region: '日系', format: '135', cameras: ['Canon AE-1', 'Canon A-1'] },
  { brand: 'Olympus', region: '日系', format: '135', cameras: ['Olympus OM-1', 'Olympus OM-2'] },
  { brand: 'Pentax', region: '日系', format: '135', cameras: ['Pentax K1000', 'Pentax MX'] },
  { brand: 'Mamiya', region: '日系', format: '120', cameras: ['Mamiya RB67', 'Mamiya RB67 Pro-S', 'Mamiya RZ67 Pro II', 'Mamiya C220', 'Mamiya C330'] },
  { brand: 'Leica', region: '德系', format: '135', cameras: ['Leica M3', 'Leica M6', 'Leica MP'] },
  { brand: 'Rollei', region: '德系', format: '120', cameras: ['Rolleiflex 2.8F'] },
  { brand: '海鸥', region: '国产', format: '135', cameras: ['海鸥 DF', '海鸥 DF-1'] },
  { brand: '海鸥', region: '国产', format: '120', cameras: ['海鸥 4A', '海鸥 4B-1'] },
  { brand: 'Hasselblad', region: '其他', format: '120', cameras: ['Hasselblad 500C/M'] },
];

export const cameraPresets: GearCameraDraft[] = groups.flatMap(({ brand, region, format, cameras }) =>
  cameras.map(name => ({ brand, name, format, region })));

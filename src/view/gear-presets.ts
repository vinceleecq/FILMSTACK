import { gearKey, type GearCameraDraft } from '../shared/gear';

const groups: { brand: string; region: GearCameraDraft['region']; format: GearCameraDraft['format']; cameras: string[] }[] = [
  { brand: 'Nikon', region: '日系', format: '135', cameras: ['Nikon FM2', 'Nikon FE2', 'Nikon F3', 'Nikon FM3A'] },
  { brand: 'Canon', region: '日系', format: '135', cameras: ['Canon AE-1', 'Canon A-1'] },
  { brand: 'Olympus', region: '日系', format: '135', cameras: ['Olympus OM-1', 'Olympus OM-2'] },
  { brand: 'Pentax', region: '日系', format: '135', cameras: ['Pentax K1000', 'Pentax MX'] },
  { brand: 'Mamiya', region: '日系', format: '120', cameras: ['Mamiya RB67', 'Mamiya RZ67 Pro II', 'Mamiya C330'] },
  { brand: 'Leica', region: '德系', format: '135', cameras: ['Leica M3', 'Leica M6', 'Leica MP'] },
  { brand: 'Rollei', region: '德系', format: '120', cameras: ['Rolleiflex 2.8F'] },
  { brand: '海鸥', region: '国产', format: '135', cameras: ['海鸥 DF', '海鸥 DF-1'] },
  { brand: '海鸥', region: '国产', format: '120', cameras: ['海鸥 4A', '海鸥 4B-1'] },
  { brand: 'Hasselblad', region: '其他', format: '120', cameras: ['Hasselblad 500C/M'] },
];

const illustratedPresets: (GearCameraDraft & { cover: string; background: string })[] = [
  // Original illustrations supplied by the user, credited to Won.Zone.
  { name: 'Minolta α-7 Ver.2', brand: 'Minolta', format: '135', region: '日系', cover: 'minolta-alpha-7.jpg', background: '#fefefe' },
  { name: 'Bronica SQ 系列', brand: 'Bronica', format: '120', region: '日系', cover: 'bronica-sq.jpg', background: '#fefefe' },
  { name: 'Bronica ETR 系列', brand: 'Bronica', format: '120', region: '日系', cover: 'bronica-etr.jpg', background: '#fefefe' },
  { name: 'Mamiya C220', brand: 'Mamiya', format: '120', region: '日系', cover: 'mamiya-c220.jpg', background: '#fdfdfd' },
  { name: 'Rolleiflex 中画幅单反', brand: 'Rollei', format: '120', region: '德系', cover: 'rolleiflex-slr.jpg', background: '#fefefe' },
  { name: 'Mamiya Universal Press', brand: 'Mamiya', format: '120', region: '日系', cover: 'mamiya-universal-press.jpg', background: '#fefefe' },
  { name: 'Voigtländer Bessa R', brand: 'Voigtländer', format: '135', region: '日系', cover: 'voigtlander-bessa-r.jpg', background: '#fefefe' },
  { name: 'Mamiya Six（折叠）', brand: 'Mamiya', format: '120', region: '日系', cover: 'mamiya-six-folder.jpg', background: '#fdfdfd' },
  { name: 'Kodak Retina 系列', brand: 'Kodak', format: '135', region: '德系', cover: 'kodak-retina.jpg', background: '#fefefe' },
  { name: 'Canon EOS 30', brand: 'Canon', format: '135', region: '日系', cover: 'canon-eos-30.jpg', background: '#fefefe' },
  { name: 'Minoltaflex III', brand: 'Minolta', format: '120', region: '日系', cover: 'minoltaflex-iii.jpg', background: '#fefefe' },
  { name: 'Nikon Nikomat', brand: 'Nikon', format: '135', region: '日系', cover: 'nikon-nikomat.png', background: '#fdfdfd' },
  { name: 'Mamiya RB67 Pro-S', brand: 'Mamiya', format: '120', region: '日系', cover: 'mamiya-rb67-pro-s.png', background: '#fdfdfd' },
];

export const cameraPresets: GearCameraDraft[] = [
  ...groups.flatMap(({ brand, region, format, cameras }) => cameras.map(name => ({ brand, name, format, region }))),
  ...illustratedPresets.map(({ name, brand, format, region }) => ({ name, brand, format, region })),
];

const coverByModel = new Map(illustratedPresets.map(({ name, cover, background }) => [
  gearKey(name), { src: import.meta.env.BASE_URL + 'gear-covers/' + cover, background },
]));

export function presetCover(name: string) {
  return coverByModel.get(gearKey(name));
}

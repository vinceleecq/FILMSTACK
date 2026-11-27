import { gearKey } from '../shared/gear';

const brandLogos = [
  { match: /^(?:nikon|nikomat|nikkormat)\b|^尼康/, file: 'nikon.svg', variant: 'badge' },
  { match: /^(?:zenza\s+)?bronica\b|^勃朗尼卡/, file: 'bronica.jpg', variant: 'paper' },
  { match: /^mamiya\b|^(?:玛米亚|瑪米亞)/, file: 'mamiya.png', variant: 'paper', artworkBox: 'inset(18% 0 25%)' },
  { match: /^(?:rollei|rolleiflex|rolleicord)\b|^(?:禄来|祿來)/, file: 'rollei.png', variant: 'transparent' },
];

export function CameraBrandLogo({ brand, model }: { brand?: string; model?: string }) {
  const name = gearKey(brand || model || '');
  const logo = brandLogos.find(item => item.match.test(name));
  if (!logo) return null;
  return <span className={`gear-brand-logo gear-brand-logo-${logo.variant}`} aria-hidden="true">
    <img alt="" src={import.meta.env.BASE_URL + 'gear-brand-logos/' + logo.file} draggable={false}
      style={logo.artworkBox ? { objectViewBox: logo.artworkBox } : undefined} />
  </span>;
}

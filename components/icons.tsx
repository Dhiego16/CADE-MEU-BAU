// Ícones SVG inline do app (traço, currentColor) — substituem os emojis
// que existiam na interface. Estilo azul/amarelo do app; o tamanho e a cor
// vêm de `size` e do `color` do elemento pai.
import type { CSSProperties, SVGProps } from 'react';

type IconProps = { size?: number; className?: string };

const svgProps = (size: number, className?: string): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className,
});

export const SunIcon = ({ size = 20, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
);

export const MoonIcon = ({ size = 20, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

export const PinIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

// Mesmo desenho do marcador /onibus.svg (frente do ônibus: para-brisa
// dividido, retrovisores e faróis), em traço currentColor para os cards.
export const BusIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M5 17V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5V17a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
    <path d="M7.5 7h4v4.5h-4zM12.5 7h4v4.5h-4z" />
    <path d="M5 11H3.8A.8.8 0 0 1 3 10.2V8.8A.8.8 0 0 1 3.8 8H5M19 11h1.2a.8.8 0 0 0 .8-.8V8.8A.8.8 0 0 0 20.2 8H19" />
    <circle cx="8.2" cy="15.4" r="1" />
    <circle cx="15.8" cy="15.4" r="1" />
    <path d="M10.6 15.4h2.8M7.5 19v1.5M16.5 19v1.5" />
  </svg>
);

export const ClockIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const CloudIcon = ({ size = 20, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
  </svg>
);

export const LockIcon = ({ size = 20, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const ChatIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
  </svg>
);

export const LinkIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);

export const SearchIcon = ({ size = 18, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.35-4.35" />
  </svg>
);

export const CompassIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
  </svg>
);

export const WarningIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

export const BanIcon = ({ size = 18, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <path d="m4.9 4.9 14.2 14.2" />
  </svg>
);

export const BulbIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M9 18h6" />
    <path d="M10 22h4" />
    <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z" />
  </svg>
);

export const TargetIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="2" />
  </svg>
);

export const GpsIcon = ({ size = 22, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="6.5" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    <path d="M12 1.8v3.4M12 18.8v3.4M1.8 12h3.4M18.8 12h3.4" />
  </svg>
);

export const WalkingIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="13" cy="4.5" r="1.8" />
    <path d="M13 8.5 11.5 13.5" />
    <path d="M13 9.5 16.5 11.5" />
    <path d="M13 9.5 9.5 11" />
    <path d="M11.5 13.5 14.5 17l1 4" />
    <path d="M11.5 13.5 8.5 16.5 7.5 21" />
  </svg>
);

export const SignalIcon = ({ size = 18, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 20h.01" />
    <path d="M8.5 16.4a5 5 0 0 1 7 0" />
    <path d="M5 12.9a10 10 0 0 1 14 0" />
    <path d="M2 8.8a15 15 0 0 1 20 0" />
  </svg>
);

export const CheckIcon = ({ size = 18, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <path d="m8 12.5 2.5 2.5L16 9.5" />
  </svg>
);

export const RunnerIcon = ({ size = 18, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <circle cx="14" cy="4.5" r="1.8" />
    <path d="M14 8.5 12 13" />
    <path d="M14 9l3.5-1" />
    <path d="M14 9l-3.5 1.5" />
    <path d="M12 13l3.5 3.5L18 20" />
    <path d="M12 13 8.5 16 6 20" />
  </svg>
);

export const ChevronDownIcon = ({ size = 16, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

// Ícone de compartilhar do app: quadrado com seta para cima (símbolo
// clássico do iOS), desenhado em SVG — é o ÚNICO ícone de compartilhar
// da interface (modal de instalação, botões de compartilhar linha/ponto).
// Sem emoji e sem imagem externa; cor via `color` (padrão: currentColor).
export const ShareIcon = ({ size = 20, className, color, style }: IconProps & { color?: string; style?: CSSProperties }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 14 14"
    fill="none"
    stroke={color ?? 'currentColor'}
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    role="img"
    aria-label="Compartilhar"
    className={className}
    style={style}
  >
    <path d="M7 1v7.5" />
    <path d="M4 3.8 7 1l3 2.8" />
    <path d="M3.5 6H2v7h10V6h-1.5" />
  </svg>
);

// Estrela de favoritar: `filled` = linha favoritada (preenchida);
// sem filled, só o contorno. A cor vem do elemento pai (currentColor) —
// nunca imagem preta, que sumia no tema escuro.
export const StarIcon = ({ size = 20, className, filled = false }: IconProps & { filled?: boolean }) => (
  <svg {...svgProps(size, className)} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 3 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.9-5.4 2.9 1-6L3.3 9.4l6-.9L12 3Z" />
  </svg>
);

export const CloseIcon = ({ size = 18, className }: IconProps) => (
  <svg {...svgProps(size, className)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

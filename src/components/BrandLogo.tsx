const OFFICIAL_LOGO_SRC = `${import.meta.env.BASE_URL}assets/aistudio/round_logo_bfe0453a.png`;

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  onDark?: boolean;
  decorative?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-7 h-7',
  md: 'w-8 h-8',
  lg: 'w-12 h-12',
};

export function BrandLogo({
  size = 'md',
  onDark = false,
  decorative = false,
  className = '',
}: BrandLogoProps) {
  return (
    <span
      aria-hidden={decorative || undefined}
      className={`inline-flex items-center justify-center rounded-full bg-black overflow-hidden shrink-0 select-none ${
        onDark ? 'ring-1 ring-white/20' : 'ring-1 ring-slate-900/10'
      } ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      <img
        src={OFFICIAL_LOGO_SRC}
        alt={decorative ? '' : 'ShopSteward'}
        draggable={false}
        className="w-full h-full object-contain scale-[1.2] pointer-events-none"
      />
    </span>
  );
}

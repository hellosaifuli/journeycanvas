const PATHS = {
  home: 'M3.5 11 12 4l8.5 7M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20.5 20.5',
  cart: 'M2.5 4h3l3 10.5h9.5l3-8H6.5M9 18.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM17 18.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  account: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 18.5c1.5-2 3.6-3 6-3s4.5 1 6 3',
  back: 'M20 12H5M11 5.5 4.5 12l6.5 6.5',
  forward: 'M4 12h15M13 5.5 19.5 12 13 18.5',
  down: 'm6 9.5 6 6 6-6',
  filter: 'M5 8h14M8 12h8M10.5 16h3',
  check: 'm5 12.5 4.5 4.5L19 7',
  cross: 'm6 6 12 12M18 6 6 18',
  receipt: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2ZM9 8.5h6M9 12.5h6',
  alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7.5v5.5M12 16v.5',
};

export type IconName = keyof typeof PATHS;

export interface IconProps {
  name: IconName;
  size?: number;
  weight?: number;
}

/** Always decorative. Give the button or heading around it a name in words. */
export function Icon({ name, size = 24, weight = 2 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

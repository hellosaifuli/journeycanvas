import css from './Skeleton.module.css';

export interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
}

/** Holds the place of something that is still loading. */
export function Skeleton({ width = '100%', height = 16, radius = 8 }: SkeletonProps) {
  return <span className={css.bone} style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

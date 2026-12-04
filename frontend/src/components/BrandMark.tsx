interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** Geometric 2x2 slot-grid mark representing Booking resource & time availability. */
export function BrandMark({ size = 20, className }: BrandMarkProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <rect x="2" y="2" width="9" height="9" rx="2" fill="#0E5A49" />
      <rect x="13" y="2" width="9" height="9" rx="2" fill="#0E5A49" />
      <rect x="2" y="13" width="9" height="9" rx="2" fill="#0E5A49" />
      <rect x="13" y="13" width="9" height="9" rx="2" fill="#B6D3CA" />
    </svg>
  );
}

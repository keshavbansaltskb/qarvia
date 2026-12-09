interface BrandLogoProps {
  className?: string;
  /**
   * Accessible label for the logo. Leave empty when the brand name is
   * already shown as text next to it, so screen readers do not repeat it.
   */
  alt?: string;
}

export function BrandLogo({ className = 'w-9 h-9', alt = '' }: BrandLogoProps) {
  return (
    <img
      src="/brand-logo.png"
      alt={alt}
      aria-hidden={alt ? undefined : true}
      width={512}
      height={512}
      draggable={false}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}

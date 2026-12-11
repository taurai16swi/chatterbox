type BrandLogoProps = {
  size?: "small" | "medium" | "large";
  tone?: "light" | "dark";
  showWordmark?: boolean;
};

export function BrandLogo({ size = "medium", tone = "dark", showWordmark = true }: BrandLogoProps) {
  return (
    <span className={`cb-brand cb-brand--${size} cb-brand--${tone}`} role="img" aria-label="Chatterbox">
      <span className="cb-brand-mark" aria-hidden="true">C</span>
      {showWordmark && (
        <span className="cb-brand-word" aria-hidden="true">
          chatterbox<span className="cb-brand-dot">.</span>
        </span>
      )}
    </span>
  );
}

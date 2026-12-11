export function BrandLogo({
  className = 'shell-logo',
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  const base = import.meta.env.BASE_URL;

  if (onDark) {
    return (
      <img
        src={`${base}gramik-logo-light.png`}
        alt="Gramik"
        className={className}
      />
    );
  }

  return (
    <span className="brand-logo-pair">
      <img
        src={`${base}gramik-logo.png`}
        alt="Gramik"
        className={`${className} logo-on-light`}
      />
      <img
        src={`${base}gramik-logo-light.png`}
        alt=""
        aria-hidden="true"
        className={`${className} logo-on-dark`}
      />
    </span>
  );
}

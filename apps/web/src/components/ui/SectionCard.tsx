import type { ReactNode } from 'react';

export function SectionCard({
  title,
  description,
  actions,
  children,
  className = '',
  bodyClassName = '',
  flush = false,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
}) {
  return (
    <section className={`card section-card ${className}`.trim()}>
      {title || actions ? (
        <div className="section-card-head">
          <div className="min-w-0">
            {title ? <h2 className="section-card-title">{title}</h2> : null}
            {description ? <p className="section-card-desc">{description}</p> : null}
          </div>
          {actions ? <div className="section-card-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className={`${flush ? '' : 'section-card-body'} ${bodyClassName}`.trim()}>
        {children}
      </div>
    </section>
  );
}

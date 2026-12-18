import './ui.css';

export function PageBackground({ children, className = '', ...props }) {
  return (
    <div className={`ca-page-bg ${className}`.trim()} {...props}>
      <div className="ca-page-bg__backdrop" aria-hidden="true">
        <div className="ca-page-bg__glow" />
        <div className="ca-page-bg__grid" />
      </div>
      {children}
    </div>
  );
}

export function PageContainer({ children, className = '', as: Component = 'div', ...props }) {
  return (
    <Component className={`ca-container ${className}`.trim()} {...props}>
      {children}
    </Component>
  );
}

export function GlassCard({
  children,
  variant = 'primary',
  interactive = false,
  className = '',
  as: Component = 'section',
  ...props
}) {
  const classes = [
    'ca-card',
    variant === 'secondary' ? 'ca-card--alt' : '',
    interactive ? 'ca-card--interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Component className={classes} {...props}>
      {children}
    </Component>
  );
}

export function SectionHeader({ eyebrow, title, subtitle, actions, className = '' }) {
  return (
    <header className={`ca-section-head ${className}`.trim()}>
      <div>
        {eyebrow && <span className="ca-section-head__eyebrow">{eyebrow}</span>}
        {title && <h2 className="ca-section-head__title">{title}</h2>}
        {subtitle && <p className="ca-section-head__sub">{subtitle}</p>}
      </div>
      {actions && <div className="ca-section-head__actions">{actions}</div>}
    </header>
  );
}

export function PrimaryButton({ children, size = 'md', className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`ca-btn ca-btn--primary ${size === 'sm' ? 'ca-btn--sm' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ children, size = 'md', className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`ca-btn ca-btn--secondary ${size === 'sm' ? 'ca-btn--sm' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}

export function StatusBadge({ children, variant = 'default', dot = false, className = '', ...props }) {
  const variantClass = variant !== 'default' ? `ca-badge--${variant}` : '';
  return (
    <span className={`ca-badge ${variantClass} ${className}`.trim()} {...props}>
      {dot && <span className="ca-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function DarkInput({ label, id, className = '', inputClassName = '', ...props }) {
  return (
    <div className={`ca-input-wrap ${className}`.trim()}>
      {label && (
        <label htmlFor={id} className="ca-input-label">
          {label}
        </label>
      )}
      <input id={id} className={`ca-input ${inputClassName}`.trim()} {...props} />
    </div>
  );
}

export function DarkModal({
  open = true,
  onClose,
  title,
  subtitle,
  wide = false,
  children,
  className = '',
  ariaLabel,
  ariaLabelledBy,
}) {
  if (!open) return null;
  const headingId = ariaLabelledBy || (title ? 'ca-modal-title' : undefined);
  return (
    <div className="ca-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className={`ca-modal ${wide ? 'ca-modal--wide' : ''} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={headingId}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || onClose) && (
          <div className="ca-modal__head">
            <div>
              {subtitle && <div className="ca-modal__subtitle">{subtitle}</div>}
              {title && (
                <h2 className="ca-modal__title" id={headingId}>
                  {title}
                </h2>
              )}
            </div>
            {onClose && (
              <button type="button" className="ca-modal__close" onClick={onClose} aria-label="Close">
                ✕
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function LoadingState({ title = 'Loading…', description, className = '' }) {
  return (
    <div className={`ca-state-box ${className}`.trim()} role="status" aria-live="polite">
      <span className="ca-spinner" aria-hidden="true" />
      <p className="ca-state-box__title">{title}</p>
      {description && <p className="ca-state-box__desc">{description}</p>}
    </div>
  );
}

export function EmptyState({ icon, title = 'Nothing here yet', description, action, className = '' }) {
  return (
    <div className={`ca-state-box ${className}`.trim()}>
      {icon && <div aria-hidden="true">{icon}</div>}
      <p className="ca-state-box__title">{title}</p>
      {description && <p className="ca-state-box__desc">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', description, action, className = '' }) {
  return (
    <div className={`ca-state-box ca-state-box--error ${className}`.trim()} role="alert">
      <p className="ca-state-box__title">{title}</p>
      {description && <p className="ca-state-box__desc">{description}</p>}
      {action}
    </div>
  );
}

import React from 'react';

/** Version affichée dans l'interface (voir CHANGELOG.md) */
export const APP_VERSION = '3.4';

/** Contrôle segmenté : un choix parmi quelques options courtes */
export const Segmented = <T extends string | number>({
  label,
  value,
  options,
  onChange,
  fill = false,
  role = 'group',
}: {
  label: string;
  value: T;
  options: { id: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
  /** Occupe toute la largeur (options de largeur égale) */
  fill?: boolean;
  /** 'radiogroup' pour un choix exclusif annoncé comme tel */
  role?: 'group' | 'radiogroup';
}) => (
  <div
    role={role}
    aria-label={label}
    className={`${fill ? 'flex w-full' : 'inline-flex'} p-0.5 rounded-lg bg-surface-container border border-surface-container-high`}
  >
    {options.map((opt) => {
      const active = value === opt.id;
      return (
        <button
          key={String(opt.id)}
          type="button"
          {...(role === 'radiogroup' ? { role: 'radio', 'aria-checked': active } : { 'aria-pressed': active })}
          title={opt.title}
          onClick={() => onChange(opt.id)}
          className={`${fill ? 'flex-1' : ''} h-8 px-2.5 rounded-md font-sans text-xs font-medium whitespace-nowrap transition-colors ${
            active
              ? 'bg-surface-container-highest light:bg-surface-container-low text-on-surface shadow-sm'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

/** Interrupteur accessible (role="switch") */
export const Switch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    className={`w-10 h-6 shrink-0 rounded-full p-0.5 transition-colors ${
      checked ? 'bg-primary-container' : 'bg-surface-container-highest'
    }`}
  >
    <span
      aria-hidden="true"
      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`}
    />
  </button>
);

/** Carte de section avec titre, description et action optionnelle */
export const Section: React.FC<{
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, description, action, children, className = '' }) => {
  const id = React.useId();
  return (
    <section
      aria-labelledby={id}
      className={`flex flex-col gap-4 p-4 sm:p-5 rounded-2xl bg-surface-container-low border border-surface-container-high light:shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="font-sans text-base font-semibold text-on-surface">
            {title}
          </h2>
          {description && <p className="mt-0.5 font-sans text-sm text-on-surface-variant">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
};

/** Libellé de champ */
export const FieldLabel: React.FC<{ children: React.ReactNode; hint?: React.ReactNode }> = ({ children, hint }) => (
  <div className="flex items-baseline justify-between gap-2">
    <span className="font-sans text-sm font-medium text-on-surface">{children}</span>
    {hint && <span className="font-sans text-xs text-on-surface-variant">{hint}</span>}
  </div>
);

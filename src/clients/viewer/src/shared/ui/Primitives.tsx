import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import css from './Primitives.module.css';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'quiet' };
export function Button({ variant = 'default', className = '', type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`${css.button} ${css[variant] ?? ''} ${className}`} />;
}

export function IconButton({ label, children, title, ...props }: Omit<ButtonProps, 'variant'> & { label: string }) {
  return <Button {...props} className={`${css.iconButton} ${props.className || ''}`} aria-label={label} data-tip={title ?? label}>{children}</Button>;
}

export function Pill({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'success' | 'warning' | 'error' }) {
  return <span className={`${css.pill} ${css[tone] ?? ''}`}>{children}</span>;
}

export function Input({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className={css.field}><span className={css.label}>{label}</span><input {...props} /></label>;
}

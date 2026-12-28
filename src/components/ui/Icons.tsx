import type { CSSProperties, ReactNode } from 'react';

export interface IconProps {
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
  'aria-hidden'?: boolean | 'true' | 'false';
}

function IconBase({
  size = 24,
  strokeWidth = 2.6,
  className,
  style,
  'aria-hidden': ariaHidden = true,
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden={ariaHidden}
    >
      {children}
    </svg>
  );
}

export function Download(props: IconProps) {
  return (
    <IconBase
      {...props}
      className={props.className ? `pack-download-svg ${props.className}` : 'pack-download-svg'}
      style={{ overflow: 'visible', ...props.style }}
    >
      <path className="pack-download-tray" d="M4.25 14.35V15.1C4.25 17.45 6.15 19.35 8.5 19.35H15.5C17.85 19.35 19.75 17.45 19.75 15.1V14.35" />
      <g className="pack-download-arrow">
        <path d="M12 4.65V13.4" />
        <path className="pack-download-head" d="M7.6 9.55L11.2 13.25Q12 14.05 12.8 13.25L16.4 9.55" />
      </g>
    </IconBase>
  );
}

export function ChevronDown(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6.2 9.4L11.15 14.35Q12 15.2 12.85 14.35L17.8 9.4" />
    </IconBase>
  );
}

export function X(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6.8 6.8L17.2 17.2" />
      <path d="M17.2 6.8L6.8 17.2" />
    </IconBase>
  );
}

export function Search(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10.7" cy="10.7" r="6.2" />
      <path d="M15.4 15.4L19.4 19.4" />
    </IconBase>
  );
}

export function Check(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.2 12.6L9.45 16.9Q10.25 17.7 11.05 16.85L18.8 7.5" />
    </IconBase>
  );
}

export function AlertCircle(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.8V12.6" />
      <circle cx="12" cy="16.2" r="1.35" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function AlertTriangle(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.15 4.8Q12 1.85 13.85 4.8L20.4 16.1Q22.1 19 18.7 19H5.3Q1.9 19 3.6 16.1Z" />
      <path d="M12 9.2V13" />
      <circle cx="12" cy="15.8" r="1.25" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export const TriangleAlert = AlertTriangle;

export function Copy(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="8.8" y="8.8" width="10.8" height="10.8" rx="3.2" />
      <path d="M15.2 8.8V7.4C15.2 5.63 13.77 4.2 12 4.2H7.4C5.63 4.2 4.2 5.63 4.2 7.4V12C4.2 13.77 5.63 15.2 7.4 15.2H8.8" />
    </IconBase>
  );
}

export function ArrowLeft(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19.2 12H5.6" />
      <path d="M10.6 6.8L5.9 11.2Q5.1 12 5.9 12.8L10.6 17.2" />
    </IconBase>
  );
}

export function ExternalLink(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13.5 4.8H18.1Q19.2 4.8 19.2 5.9V10.5" />
      <path d="M18.6 5.4L11.2 12.8" />
      <path d="M10.4 6.2H7.8C5.8 6.2 4.4 7.6 4.4 9.6V16.2C4.4 18.2 5.8 19.6 7.8 19.6H14.4C16.4 19.6 17.8 18.2 17.8 16.2V13.6" />
    </IconBase>
  );
}

export function Globe(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <ellipse cx="12" cy="12" rx="3.9" ry="8.4" />
      <path d="M3.6 12H20.4" />
    </IconBase>
  );
}

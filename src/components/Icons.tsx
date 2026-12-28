import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number
}

export function BrandLogoMark({ size = 30, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M5 7.5H12.2C14.7 7.5 16.4 8.9 16.4 11.1C16.4 12.7 15.4 13.8 13.9 14.3C15.8 14.8 17 16.2 17 18.1C17 20.6 15.1 22.5 12.3 22.5H5V7.5ZM8.2 13.2H11.6C12.7 13.2 13.4 12.6 13.4 11.6C13.4 10.6 12.7 10 11.6 10H8.2V13.2ZM8.2 19.9H11.9C13.1 19.9 13.9 19.2 13.9 18.1C13.9 16.9 13.1 16.2 11.9 16.2H8.2V19.9Z"
        fill="#F5A524"
      />
      <path
        d="M19.2 10.4C20.1 8.8 21.6 8 23.4 8C25.8 8 27.4 9.5 27.4 11.6C27.4 13 26.6 14 25.3 14.5C26.9 15 27.8 16.3 27.8 18.1C27.8 20.5 26 22.2 23.3 22.2C21.3 22.2 19.7 21.2 19 19.6"
        stroke="#F5F1E8"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconSparkle({ size = 20, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z"
        fill="#F5A524"
      />
    </svg>
  )
}

export function HeadlineUnderline({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 14"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M4 10.5C74 2.8 184 2.2 256 9.5"
        stroke="#F5A524"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function IconCodeBadge({ size = 18, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <rect
        x="2.25"
        y="4.25"
        width="15.5"
        height="11.5"
        rx="2.75"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M7.5 8L5.5 10L7.5 12M12.5 8L14.5 10L12.5 12M10.7 7.6L9.3 12.4"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconCheck({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M4.5 10.5L8.25 14.25L15.75 6.25"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconClock({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M10 6.25V10L12.75 11.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconShield({ size = 18, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M10 2.75L16.25 5.25V9.8C16.25 13.45 13.6 16.55 10 17.5C6.4 16.55 3.75 13.45 3.75 9.8V5.25L10 2.75Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M7.5 10.25L9.25 12L12.75 8.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconChatBubble({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M4.25 5.25C4.25 4.145 5.145 3.25 6.25 3.25H13.75C14.855 3.25 15.75 4.145 15.75 5.25V11.25C15.75 12.355 14.855 13.25 13.75 13.25H8.5L5.25 16.25V13.25H6.25"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconArrowRight({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M4.5 10H15.5M15.5 10L11 5.5M15.5 10L11 14.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconPlus({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M10 4.5V15.5M4.5 10H15.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function IconCopy({ size = 15, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <rect
        x="7.25"
        y="7.25"
        width="9"
        height="9"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <path
        d="M12.75 7.25V5.75C12.75 4.645 11.855 3.75 10.75 3.75H5.75C4.645 3.75 3.75 4.645 3.75 5.75V10.75C3.75 11.855 4.645 12.75 5.75 12.75H7.25"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function IconAlert({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M10 6.5V10.5M10 13.5H10.01"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function IconEye({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M2.5 10C4.2 6.8 6.85 5.25 10 5.25C13.15 5.25 15.8 6.8 17.5 10C15.8 13.2 13.15 14.75 10 14.75C6.85 14.75 4.2 13.2 2.5 10Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="10" r="2.25" stroke="currentColor" strokeWidth="1.65" />
    </svg>
  )
}

export function ProgressRing({
  completed,
  total,
  size = 34,
  attention = false,
}: {
  completed: number
  total: number
  size?: number
  attention?: boolean
}) {
  const strokeWidth = 3.2
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = total > 0 ? Math.min(1, Math.max(0, completed / total)) : 0
  const dashOffset = circumference * (1 - ratio)

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="progress-ring"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={
          attention ? 'rgba(245, 165, 36, 0.24)' : 'rgba(255, 255, 255, 0.1)'
        }
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#F5A524"
        strokeOpacity={completed === 0 ? 0.25 : 1}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  )
}

export function StatRing({
  percent,
  label,
  size = 64,
}: {
  percent: number
  label: string
  size?: number
}) {
  const strokeWidth = 5
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = Math.min(1, Math.max(0, percent / 100))
  const dashOffset = circumference * (1 - ratio)

  return (
    <div className="stat-ring">
      <div
        className="stat-ring__circle"
        style={{ width: size, height: size }}
        aria-label={`${percent} percent ${label}`}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="progress-ring"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#F5A524"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
        <span className="stat-ring__value tabular">{percent}%</span>
      </div>
      <span className="stat-ring__label">{label}</span>
    </div>
  )
}

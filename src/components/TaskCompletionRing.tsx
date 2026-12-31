import type { TaskProgressStatus } from '../lib/database.types'

interface TaskCompletionRingProps {
  status: TaskProgressStatus
  size?: number
}

/**
 * Ring-to-checkbox completion affordance for task checklist rows.
 * - Idle/in-progress/stuck renders a hollow ring (accent-tinted when active).
 * - Transitioning to 'done' sweeps the outer lime arc, fills the disc, and
 *   draws the dark #0E0F11 checkmark in sequence.
 * - Under prefers-reduced-motion: reduce, switches state instantaneously.
 */
export function TaskCompletionRing({
  status,
  size = 20,
}: TaskCompletionRingProps) {
  const isDone = status === 'done'
  const isActive = status === 'in_progress' || status === 'stuck'

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="task-ring"
      data-done={isDone ? 'true' : 'false'}
      data-active={isActive ? 'true' : 'false'}
    >
      <circle
        className="task-ring__track"
        cx="10"
        cy="10"
        r="7.25"
        strokeWidth="1.6"
      />
      <circle
        className="task-ring__arc"
        cx="10"
        cy="10"
        r="7.25"
        strokeWidth="1.75"
        strokeLinecap="round"
        pathLength={100}
      />
      <circle className="task-ring__fill" cx="10" cy="10" r="8" />
      <path
        className="task-ring__check"
        d="M6.4 10.2L8.9 12.6L13.7 7.6"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
      />
    </svg>
  )
}

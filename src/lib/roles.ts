/**
 * Account role definitions, routing decisions, and pending verified sign-up
 * role helpers for BridgeLab.
 *
 * Account roles are stored authoritatively in PostgreSQL (`public.profiles.role`)
 * and enforced by RLS policies + SECURITY DEFINER RPCs (`migrations/`).
 */
import type { AccountRole } from './database.types'

export type { AccountRole }

export interface RoleOption {
  readonly value: AccountRole
  readonly label: string
  readonly badge: string
  readonly summary: string
  readonly signUpCta: string
  readonly setupCta: string
}

export const ROLE_OPTIONS: readonly RoleOption[] = [
  {
    value: 'instructor',
    label: 'I teach / run sessions',
    badge: 'Instructor',
    summary:
      'Create live workshops, publish ordered tasks, and assist learners with consent.',
    signUpCta: 'Create instructor account',
    setupCta: 'Continue as instructor',
  },
  {
    value: 'participant',
    label: 'I am here to learn',
    badge: 'Participant',
    summary:
      'Join live sessions with a code, work through tasks, and request help.',
    signUpCta: 'Create participant account',
    setupCta: 'Continue as participant',
  },
] as const

export const MSG_ROLE_REQUIRED_SIGNUP =
  'Choose how you will use BridgeLab: select "I teach / run sessions" or "I am here to learn".'

export const MSG_ROLE_REQUIRED_SETUP =
  'Choose a role to continue: select "I teach / run sessions" or "I am here to learn".'

export const MSG_PARTICIPANT_INSTRUCTOR_DENIED =
  'Instructor controls are only available to instructor accounts. Your account is set up as a participant, so you were returned to your participant dashboard.'

export const MSG_INSTRUCTOR_DASHBOARD_ENFORCED =
  'Your account is set up as an instructor, so BridgeLab opened your instructor dashboard.'

export function isAccountRole(value: unknown): value is AccountRole {
  return value === 'instructor' || value === 'participant'
}

export function getRoleOption(role: AccountRole): RoleOption {
  return ROLE_OPTIONS[0].value === role ? ROLE_OPTIONS[0] : ROLE_OPTIONS[1]
}

export function getDashboardPathForRole(
  role: AccountRole,
): '/app/instructor' | '/app/participant' {
  return role === 'instructor' ? '/app/instructor' : '/app/participant'
}

export type DashboardAccessDecision =
  | {
      kind: 'require-role-choice'
    }
  | {
      kind: 'allow'
      role: AccountRole
    }
  | {
      kind: 'redirect'
      to: '/app/instructor' | '/app/participant'
      reason: 'default-dashboard' | 'instructor-dashboard-enforced'
      message: string | null
    }
  | {
      kind: 'deny-redirect'
      to: '/app/participant'
      reason: 'instructor-access-denied'
      message: string
    }

/**
 * Pure route-access guard for `/app`, `/app/instructor`, and `/app/participant`.
 *
 * - Legacy accounts without a stored role (`null`) always receive the safe
 *   one-time role choice instead of a broken or misrouted dashboard.
 * - Participants attempting to open `/app/instructor` by URL are explicitly
 *   denied and redirected back to `/app/participant`.
 * - Instructors always land on `/app/instructor` and are never forced into
 *   the participant view.
 */
export function resolveDashboardAccess(params: {
  pathname: string
  accountRole: AccountRole | null
}): DashboardAccessDecision {
  const { pathname, accountRole } = params

  if (!accountRole) {
    return { kind: 'require-role-choice' }
  }

  if (accountRole === 'participant') {
    if (pathname === '/app/participant') {
      return { kind: 'allow', role: 'participant' }
    }
    if (pathname === '/app/instructor') {
      return {
        kind: 'deny-redirect',
        to: '/app/participant',
        reason: 'instructor-access-denied',
        message: MSG_PARTICIPANT_INSTRUCTOR_DENIED,
      }
    }
    return {
      kind: 'redirect',
      to: '/app/participant',
      reason: 'default-dashboard',
      message: null,
    }
  }

  // accountRole === 'instructor'
  if (pathname === '/app/instructor') {
    return { kind: 'allow', role: 'instructor' }
  }
  if (pathname === '/app/participant') {
    return {
      kind: 'redirect',
      to: '/app/instructor',
      reason: 'instructor-dashboard-enforced',
      message: MSG_INSTRUCTOR_DASHBOARD_ENFORCED,
    }
  }
  return {
    kind: 'redirect',
    to: '/app/instructor',
    reason: 'default-dashboard',
    message: null,
  }
}

const PENDING_SIGNUP_ROLE_PREFIX = 'bridgelab:pending-signup-role:'

function pendingRoleStorageKey(email: string): string {
  return `${PENDING_SIGNUP_ROLE_PREFIX}${email.trim().toLowerCase()}`
}

/**
 * Remembers the role chosen during sign-up when email verification delays the
 * initial session token, so the role can be saved right after the user signs in.
 */
export function savePendingSignUpRole(email: string, role: AccountRole): void {
  const normalized = email.trim().toLowerCase()
  if (!normalized || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(pendingRoleStorageKey(normalized), role)
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function readPendingSignUpRole(
  email: string | null | undefined,
): AccountRole | null {
  const normalized = email?.trim().toLowerCase() ?? ''
  if (!normalized || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(pendingRoleStorageKey(normalized))
    return isAccountRole(raw) ? raw : null
  } catch {
    return null
  }
}

export function clearPendingSignUpRole(email: string | null | undefined): void {
  const normalized = email?.trim().toLowerCase() ?? ''
  if (!normalized || typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(pendingRoleStorageKey(normalized))
  } catch {
    // Ignore storage errors.
  }
}

import { beforeEach, describe, expect, it, vi } from 'vitest'
import migrationSql from '../../migrations/20270102120000_add_profile_role_and_backend_enforcement.sql?raw'
import { formatPostgrestError } from '../lib/postgrest'
import {
  clearPendingSignUpRole,
  getDashboardPathForRole,
  isAccountRole,
  readPendingSignUpRole,
  resolveDashboardAccess,
  ROLE_OPTIONS,
  savePendingSignUpRole,
} from '../lib/roles'
import * as postgrestModule from '../lib/postgrest'
import { setAccountRole } from '../lib/sessions'

describe('account role options and helpers', () => {
  it('exposes exact plain-language labels for instructor and participant', () => {
    const instructor = ROLE_OPTIONS.find((option) => option.value === 'instructor')
    const participant = ROLE_OPTIONS.find((option) => option.value === 'participant')

    expect(instructor?.label).toBe('I teach / run sessions')
    expect(participant?.label).toBe('I am here to learn')
  })

  it('validates account role strings strictly', () => {
    expect(isAccountRole('instructor')).toBe(true)
    expect(isAccountRole('participant')).toBe(true)
    expect(isAccountRole('admin')).toBe(false)
    expect(isAccountRole('')).toBe(false)
    expect(isAccountRole(null)).toBe(false)
  })

  it('maps each role to its canonical dashboard path', () => {
    expect(getDashboardPathForRole('instructor')).toBe('/app/instructor')
    expect(getDashboardPathForRole('participant')).toBe('/app/participant')
  })
})

describe('dashboard routing and access enforcement', () => {
  it('requires a one-time role choice for existing accounts with no stored role on any /app route', () => {
    expect(
      resolveDashboardAccess({ pathname: '/app', accountRole: null }),
    ).toEqual({ kind: 'require-role-choice' })

    expect(
      resolveDashboardAccess({ pathname: '/app/instructor', accountRole: null }),
    ).toEqual({ kind: 'require-role-choice' })

    expect(
      resolveDashboardAccess({ pathname: '/app/participant', accountRole: null }),
    ).toEqual({ kind: 'require-role-choice' })
  })

  it('lands instructors on /app/instructor and prevents forcing them into participant view', () => {
    expect(
      resolveDashboardAccess({ pathname: '/app', accountRole: 'instructor' }),
    ).toEqual({
      kind: 'redirect',
      to: '/app/instructor',
      reason: 'default-dashboard',
      message: null,
    })

    expect(
      resolveDashboardAccess({
        pathname: '/app/instructor',
        accountRole: 'instructor',
      }),
    ).toEqual({
      kind: 'allow',
      role: 'instructor',
    })

    const fromParticipantUrl = resolveDashboardAccess({
      pathname: '/app/participant',
      accountRole: 'instructor',
    })
    expect(fromParticipantUrl.kind).toBe('redirect')
    if (fromParticipantUrl.kind === 'redirect') {
      expect(fromParticipantUrl.to).toBe('/app/instructor')
      expect(fromParticipantUrl.reason).toBe('instructor-dashboard-enforced')
    }
  })

  it('lands participants on /app/participant and denies direct access to /app/instructor', () => {
    expect(
      resolveDashboardAccess({ pathname: '/app', accountRole: 'participant' }),
    ).toEqual({
      kind: 'redirect',
      to: '/app/participant',
      reason: 'default-dashboard',
      message: null,
    })

    expect(
      resolveDashboardAccess({
        pathname: '/app/participant',
        accountRole: 'participant',
      }),
    ).toEqual({
      kind: 'allow',
      role: 'participant',
    })

    const denied = resolveDashboardAccess({
      pathname: '/app/instructor',
      accountRole: 'participant',
    })
    expect(denied.kind).toBe('deny-redirect')
    if (denied.kind === 'deny-redirect') {
      expect(denied.to).toBe('/app/participant')
      expect(denied.reason).toBe('instructor-access-denied')
      expect(denied.message).toMatch(/instructor accounts/i)
      expect(denied.message).toMatch(/participant/i)
    }
  })
})

describe('pending email-verification role hint storage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('stores, reads case-insensitively by email, and clears a pending role choice', () => {
    savePendingSignUpRole('Adaeze@Example.com ', 'instructor')
    expect(readPendingSignUpRole('adaeze@example.com')).toBe('instructor')

    clearPendingSignUpRole('ADAEZE@EXAMPLE.COM')
    expect(readPendingSignUpRole('adaeze@example.com')).toBeNull()
  })
})

describe('setAccountRole data layer and plain error messages', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('returns an honest not-connected result when no PostgREST client is configured', async () => {
    vi.spyOn(postgrestModule, 'getPostgrestClient').mockReturnValue(null)

    const res = await setAccountRole('instructor', 'Adaeze Okonkwo')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.notConnected).toBe(true)
      expect(res.code).toBe('BACKEND_NOT_CONNECTED')
    }
  })

  it('calls the public.set_account_role RPC and returns the saved profile role', async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        id: 'user-1',
        display_name: 'Adaeze Okonkwo',
        role: 'instructor',
        created_at: '2027-01-02T12:00:00Z',
        updated_at: '2027-01-02T12:00:00Z',
      },
      error: null,
    })

    vi.spyOn(postgrestModule, 'getPostgrestClient').mockReturnValue({
      rpc: rpcMock,
    } as unknown as ReturnType<typeof postgrestModule.getPostgrestClient>)

    const res = await setAccountRole('instructor', '  Adaeze Okonkwo  ')
    expect(rpcMock).toHaveBeenCalledWith('set_account_role', {
      p_role: 'instructor',
      p_display_name: 'Adaeze Okonkwo',
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.role).toBe('instructor')
      expect(res.data.display_name).toBe('Adaeze Okonkwo')
    }
  })

  it('rejects an invalid role before issuing a network call', async () => {
    const rpcMock = vi.fn()
    vi.spyOn(postgrestModule, 'getPostgrestClient').mockReturnValue({
      rpc: rpcMock,
    } as unknown as ReturnType<typeof postgrestModule.getPostgrestClient>)

    const res = await setAccountRole('superuser' as 'instructor', 'Test')
    expect(rpcMock).not.toHaveBeenCalled()
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('INVALID_INPUT')
      expect(res.error).toMatch(/I teach \/ run sessions/i)
      expect(res.error).toMatch(/I am here to learn/i)
    }
  })

  it('maps role enforcement RPC errors into plain specific user-facing words', () => {
    expect(
      formatPostgrestError({
        code: '42501',
        message: 'Account role is already set and cannot be changed',
      }),
    ).toMatch(/already saved and cannot be changed/i)

    expect(
      formatPostgrestError({
        code: '42501',
        message: 'Only instructor accounts can create sessions',
      }),
    ).toMatch(/only instructor accounts can create/i)

    expect(
      formatPostgrestError({
        code: '42501',
        message: 'Only instructor accounts can request workspace permission',
      }),
    ).toMatch(/only instructor accounts can request/i)

    expect(
      formatPostgrestError({
        code: '42501',
        message: 'Only participant accounts can join sessions with a join code',
      }),
    ).toMatch(/instructor accounts cannot join workshops as participants/i)

    expect(
      formatPostgrestError({
        code: '42501',
        message: 'Choose your account role before creating a session',
      }),
    ).toMatch(/finish choosing your account role/i)
  })
})

describe('backend SQL role enforcement migration invariants', () => {
  it('keeps profiles.role nullable for legacy accounts and restricts direct role writes', () => {
    expect(migrationSql).toMatch(/add column if not exists role text null/i)
    expect(migrationSql).toMatch(
      /role is null or role in \('instructor', 'participant'\)/i,
    )
    expect(migrationSql).toMatch(
      /grant insert \(id, display_name\), update \(id, display_name\) on table public\.profiles to authenticated/i,
    )
    expect(migrationSql).toMatch(
      /create or replace function public\.set_account_role/i,
    )
    expect(migrationSql).toMatch(/profiles_prevent_role_reassignment/i)
  })

  it('enforces instructor account role on session creation, permissions, and RLS helpers without USING (true)', () => {
    const sqlWithoutComments = migrationSql.replace(/--[^\n]*/g, '')
    expect(sqlWithoutComments).not.toMatch(/using\s*\(\s*true\s*\)/i)
    expect(sqlWithoutComments).not.toMatch(/with check\s*\(\s*true\s*\)/i)
    expect(sqlWithoutComments).toMatch(/private\.is_instructor_account/i)
    expect(migrationSql).toMatch(/Only instructor accounts can create sessions/i)
    expect(migrationSql).toMatch(
      /Only instructor accounts can request workspace permission/i,
    )
    expect(migrationSql).toMatch(
      /Only participant accounts can join sessions with a join code/i,
    )
  })
})

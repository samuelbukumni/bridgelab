import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProfileRow } from '../lib/database.types'
import { RouterProvider } from '../lib/router'

const authMocks = vi.hoisted(() => ({
  useAuthSession: vi.fn(),
  signUpWithEmail: vi.fn(),
  signInWithEmail: vi.fn(),
  signOutUser: vi.fn(),
  isAuthRetryableFetchError: vi.fn(() => false),
  authConfig: {
    isConfigured: true,
    hasPublishableKey: true,
    authBaseUrl: 'https://example.test/auth',
    configWarning: null,
  },
}))

const sessionMocks = vi.hoisted(() => ({
  getOwnProfile: vi.fn(),
  setAccountRole: vi.fn(),
  upsertOwnProfile: vi.fn(),
  listMySessions: vi.fn(),
  listMyMemberships: vi.fn(),
}))

const postgrestMocks = vi.hoisted(() => ({
  dataApiConfig: {
    isConfigured: true,
    hasPublishableKey: true,
    restBaseUrl: 'https://example.test/rest',
    configWarning: null,
  },
}))

vi.mock('../lib/auth', () => ({
  authConfig: authMocks.authConfig,
  useAuthSession: authMocks.useAuthSession,
  signUpWithEmail: authMocks.signUpWithEmail,
  signInWithEmail: authMocks.signInWithEmail,
  signOutUser: authMocks.signOutUser,
  isAuthRetryableFetchError: authMocks.isAuthRetryableFetchError,
}))

vi.mock('../lib/sessions', () => ({
  getOwnProfile: sessionMocks.getOwnProfile,
  setAccountRole: sessionMocks.setAccountRole,
  upsertOwnProfile: sessionMocks.upsertOwnProfile,
  listMySessions: sessionMocks.listMySessions,
  listMyMemberships: sessionMocks.listMyMemberships,
}))

vi.mock('../lib/postgrest', () => ({
  dataApiConfig: postgrestMocks.dataApiConfig,
}))

vi.mock('../pages/InstructorDashboard', () => ({
  InstructorDashboard: ({ currentUserName }: { currentUserName: string }) => (
    <div data-testid="instructor-dashboard">
      Instructor Dashboard for {currentUserName}
    </div>
  ),
}))

vi.mock('../pages/ParticipantDashboard', () => ({
  ParticipantDashboard: ({ currentUserName }: { currentUserName: string }) => (
    <div data-testid="participant-dashboard">
      Participant Dashboard for {currentUserName}
    </div>
  ),
}))

import { ProtectedAppShell } from '../pages/ProtectedAppShell'
import { SignInPage } from '../pages/SignInPage'
import { SignUpPage } from '../pages/SignUpPage'

function makeProfile(
  overrides: Partial<ProfileRow> & Pick<ProfileRow, 'id' | 'display_name' | 'role'>,
): ProfileRow {
  return {
    created_at: '2027-01-02T12:00:00Z',
    updated_at: '2027-01-02T12:00:00Z',
    ...overrides,
  }
}

function setBrowserUrl(url: string) {
  window.history.replaceState(null, '', url)
}

describe('SignUpPage role selector and role saving', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    authMocks.isAuthRetryableFetchError.mockReturnValue(false)
    window.localStorage.clear()
    window.scrollTo = vi.fn()
    setBrowserUrl('/sign-up')

    authMocks.useAuthSession.mockReturnValue({
      data: null,
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: false,
      refetch: vi.fn(),
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('shows plain role choices and blocks submit with a specific error when no role is selected', async () => {
    render(
      <RouterProvider>
        <SignUpPage />
      </RouterProvider>,
    )

    expect(
      screen.getByRole('radio', { name: /I teach \/ run sessions/i }),
    ).toBeTruthy()
    expect(
      screen.getByRole('radio', { name: /I am here to learn/i }),
    ).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: 'Adaeze Okonkwo' },
    })
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'adaeze@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'workshop-pass-123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm password$/i), {
      target: { value: 'workshop-pass-123' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Create/i }))

    expect(
      await screen.findByText(/Choose how you will use BridgeLab/i),
    ).toBeTruthy()
    expect(authMocks.signUpWithEmail).not.toHaveBeenCalled()
    expect(sessionMocks.setAccountRole).not.toHaveBeenCalled()
  })

  it('saves instructor role on sign-up and lands on /app/instructor', async () => {
    authMocks.signUpWithEmail.mockResolvedValue({
      ok: true,
      signedIn: true,
      user: {
        id: 'user-inst-1',
        name: 'Adaeze Okonkwo',
        email: 'adaeze@example.com',
      },
      error: null,
    })

    sessionMocks.setAccountRole.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'user-inst-1',
        display_name: 'Adaeze Okonkwo',
        role: 'instructor',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <SignUpPage />
      </RouterProvider>,
    )

    fireEvent.click(
      screen.getByRole('radio', { name: /I teach \/ run sessions/i }),
    )
    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: 'Adaeze Okonkwo' },
    })
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'adaeze@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'workshop-pass-123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm password$/i), {
      target: { value: 'workshop-pass-123' },
    })

    fireEvent.click(
      screen.getByRole('button', { name: /Create instructor account/i }),
    )

    await waitFor(() => {
      expect(sessionMocks.setAccountRole).toHaveBeenCalledWith(
        'instructor',
        'Adaeze Okonkwo',
      )
    })

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/instructor')
    })
  })

  it('saves participant role on sign-up and lands on /app/participant', async () => {
    authMocks.signUpWithEmail.mockResolvedValue({
      ok: true,
      signedIn: true,
      user: {
        id: 'user-part-1',
        name: 'Chinedu Eze',
        email: 'chinedu@example.com',
      },
      error: null,
    })

    sessionMocks.setAccountRole.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'user-part-1',
        display_name: 'Chinedu Eze',
        role: 'participant',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <SignUpPage />
      </RouterProvider>,
    )

    fireEvent.click(screen.getByRole('radio', { name: /I am here to learn/i }))
    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: 'Chinedu Eze' },
    })
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'chinedu@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'learner-pass-123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm password$/i), {
      target: { value: 'learner-pass-123' },
    })

    fireEvent.click(
      screen.getByRole('button', { name: /Create participant account/i }),
    )

    await waitFor(() => {
      expect(sessionMocks.setAccountRole).toHaveBeenCalledWith(
        'participant',
        'Chinedu Eze',
      )
    })

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/participant')
    })
  })

  it('shows a specific error and retries only role saving without re-creating the account if setAccountRole fails', async () => {
    authMocks.signUpWithEmail.mockResolvedValue({
      ok: true,
      signedIn: true,
      user: {
        id: 'user-retry-1',
        name: 'Tunde Balogun',
        email: 'tunde@example.com',
      },
      error: null,
    })

    sessionMocks.setAccountRole
      .mockResolvedValueOnce({
        ok: false,
        data: null,
        error:
          'Could not reach BridgeLab right now. Check your connection and try again.',
        code: null,
        notConnected: false,
      })
      .mockResolvedValueOnce({
        ok: true,
        data: makeProfile({
          id: 'user-retry-1',
          display_name: 'Tunde Balogun',
          role: 'instructor',
        }),
        error: null,
        code: null,
        notConnected: false,
      })

    render(
      <RouterProvider>
        <SignUpPage />
      </RouterProvider>,
    )

    fireEvent.click(
      screen.getByRole('radio', { name: /I teach \/ run sessions/i }),
    )
    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: 'Tunde Balogun' },
    })
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'tunde@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'workshop-pass-123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm password$/i), {
      target: { value: 'workshop-pass-123' },
    })

    fireEvent.click(
      screen.getByRole('button', { name: /Create instructor account/i }),
    )

    expect(
      await screen.findByText(/Your account was created, but we could not save your role/i),
    ).toBeTruthy()
    expect(window.location.pathname).toBe('/sign-up')

    fireEvent.click(screen.getByRole('button', { name: /Retry saving role/i }))

    await waitFor(() => {
      expect(authMocks.signUpWithEmail).toHaveBeenCalledTimes(1)
      expect(sessionMocks.setAccountRole).toHaveBeenCalledTimes(2)
      expect(window.location.pathname).toBe('/app/instructor')
    })
  })
})

describe('SignInPage role-based landing', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    authMocks.isAuthRetryableFetchError.mockReturnValue(false)
    window.localStorage.clear()
    window.scrollTo = vi.fn()

    authMocks.useAuthSession.mockReturnValue({
      data: null,
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: false,
      refetch: vi.fn(),
    })

    sessionMocks.upsertOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'u1',
        display_name: 'Adaeze Okonkwo',
        role: 'instructor',
      }),
      error: null,
      code: null,
      notConnected: false,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('lands an instructor on /app/instructor even when ?next=/app/participant was requested', async () => {
    setBrowserUrl('/sign-in?next=%2Fapp%2Fparticipant')

    authMocks.signInWithEmail.mockResolvedValue({
      ok: true,
      signedIn: true,
      user: {
        id: 'user-inst-2',
        name: 'Adaeze Okonkwo',
        email: 'adaeze@example.com',
      },
      error: null,
    })

    sessionMocks.getOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'user-inst-2',
        display_name: 'Adaeze Okonkwo',
        role: 'instructor',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <SignInPage />
      </RouterProvider>,
    )

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'adaeze@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'workshop-pass-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/instructor')
    })
  })

  it('lands a returning participant on /app/participant on sign-in', async () => {
    setBrowserUrl('/sign-in')

    authMocks.signInWithEmail.mockResolvedValue({
      ok: true,
      signedIn: true,
      user: {
        id: 'user-part-2',
        name: 'Chinedu Eze',
        email: 'chinedu@example.com',
      },
      error: null,
    })

    sessionMocks.getOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'user-part-2',
        display_name: 'Chinedu Eze',
        role: 'participant',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <SignInPage />
      </RouterProvider>,
    )

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'chinedu@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'learner-pass-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/participant')
    })
  })
})

describe('ProtectedAppShell dashboard routing, legacy role choice, and participant access denial', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    authMocks.isAuthRetryableFetchError.mockReturnValue(false)
    window.localStorage.clear()
    window.scrollTo = vi.fn()

    sessionMocks.listMySessions.mockResolvedValue({
      ok: true,
      data: [],
      error: null,
      code: null,
      notConnected: false,
    })
    sessionMocks.upsertOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'u-any',
        display_name: 'Test User',
        role: null,
      }),
      error: null,
      code: null,
      notConnected: false,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('denies a participant navigating directly to /app/instructor, never renders InstructorDashboard, and redirects to /app/participant with a plain notice', async () => {
    setBrowserUrl('/app/instructor')

    authMocks.useAuthSession.mockReturnValue({
      data: {
        user: {
          id: 'part-99',
          name: 'Chinedu Eze',
          email: 'chinedu@example.com',
        },
        session: { access_token: 'tok' },
      },
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: true,
      refetch: vi.fn(),
    })

    sessionMocks.getOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'part-99',
        display_name: 'Chinedu Eze',
        role: 'participant',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <ProtectedAppShell />
      </RouterProvider>,
    )

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/participant')
    })

    expect(screen.getByTestId('participant-dashboard')).toBeTruthy()
    expect(screen.queryByTestId('instructor-dashboard')).toBeNull()
    expect(
      screen.getByText(/Instructor controls are only available to instructor accounts/i),
    ).toBeTruthy()
    expect(screen.queryByRole('link', { name: /^Instructor$/i })).toBeNull()
  })

  it('keeps an instructor on /app/instructor even if they land on /app/participant', async () => {
    setBrowserUrl('/app/participant')

    authMocks.useAuthSession.mockReturnValue({
      data: {
        user: {
          id: 'inst-42',
          name: 'Adaeze Okonkwo',
          email: 'adaeze@example.com',
        },
        session: { access_token: 'tok' },
      },
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: true,
      refetch: vi.fn(),
    })

    sessionMocks.getOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'inst-42',
        display_name: 'Adaeze Okonkwo',
        role: 'instructor',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <ProtectedAppShell />
      </RouterProvider>,
    )

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/instructor')
    })

    expect(screen.getByTestId('instructor-dashboard')).toBeTruthy()
    expect(screen.queryByTestId('participant-dashboard')).toBeNull()
  })

  it('gives an existing account with no stored role a safe one-time role choice instead of a broken dashboard', async () => {
    setBrowserUrl('/app/instructor')

    authMocks.useAuthSession.mockReturnValue({
      data: {
        user: {
          id: 'legacy-1',
          name: 'Ngozi Udeh',
          email: 'ngozi@example.com',
        },
        session: { access_token: 'tok' },
      },
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: true,
      refetch: vi.fn(),
    })

    sessionMocks.getOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'legacy-1',
        display_name: 'Ngozi Udeh',
        role: null,
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    sessionMocks.setAccountRole.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'legacy-1',
        display_name: 'Ngozi Udeh',
        role: 'instructor',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <ProtectedAppShell />
      </RouterProvider>,
    )

    expect(
      await screen.findByRole('heading', { name: /Choose how you use BridgeLab/i }),
    ).toBeTruthy()
    expect(screen.queryByTestId('instructor-dashboard')).toBeNull()
    expect(screen.queryByTestId('participant-dashboard')).toBeNull()

    // Submitting without choosing shows a specific error
    fireEvent.click(screen.getByRole('button', { name: /Save role/i }))
    expect(
      await screen.findByText(/Choose a role to continue/i),
    ).toBeTruthy()
    expect(sessionMocks.setAccountRole).not.toHaveBeenCalled()

    // Pick instructor and continue
    fireEvent.click(
      screen.getByRole('radio', { name: /I teach \/ run sessions/i }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: /Continue as instructor/i }),
    )

    await waitFor(() => {
      expect(sessionMocks.setAccountRole).toHaveBeenCalledWith(
        'instructor',
        'Ngozi Udeh',
      )
    })

    await waitFor(() => {
      expect(screen.getByTestId('instructor-dashboard')).toBeTruthy()
      expect(window.location.pathname).toBe('/app/instructor')
    })
  })

  it('allows an existing account without a role to choose participant and land on /app/participant', async () => {
    setBrowserUrl('/app')

    authMocks.useAuthSession.mockReturnValue({
      data: {
        user: {
          id: 'legacy-2',
          name: 'Kemi Adeyemi',
          email: 'kemi@example.com',
        },
        session: { access_token: 'tok' },
      },
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: true,
      refetch: vi.fn(),
    })

    sessionMocks.getOwnProfile.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'legacy-2',
        display_name: 'Kemi Adeyemi',
        role: null,
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    sessionMocks.setAccountRole.mockResolvedValue({
      ok: true,
      data: makeProfile({
        id: 'legacy-2',
        display_name: 'Kemi Adeyemi',
        role: 'participant',
      }),
      error: null,
      code: null,
      notConnected: false,
    })

    render(
      <RouterProvider>
        <ProtectedAppShell />
      </RouterProvider>,
    )

    expect(
      await screen.findByRole('heading', { name: /Choose how you use BridgeLab/i }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /I am here to learn/i }))
    fireEvent.click(
      screen.getByRole('button', { name: /Continue as participant/i }),
    )

    await waitFor(() => {
      expect(sessionMocks.setAccountRole).toHaveBeenCalledWith(
        'participant',
        'Kemi Adeyemi',
      )
    })

    await waitFor(() => {
      expect(screen.getByTestId('participant-dashboard')).toBeTruthy()
      expect(window.location.pathname).toBe('/app/participant')
    })
  })

  it('shows a plain error and retry control instead of guessing a role when profile lookup fails', async () => {
    setBrowserUrl('/app/instructor')

    authMocks.useAuthSession.mockReturnValue({
      data: {
        user: {
          id: 'err-user-1',
          name: 'Damilola Ojo',
          email: 'damilola@example.com',
        },
        session: { access_token: 'tok' },
      },
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: true,
      refetch: vi.fn(),
    })

    sessionMocks.getOwnProfile
      .mockResolvedValueOnce({
        ok: false,
        data: null,
        error:
          'Could not reach BridgeLab right now. Check your connection and try again.',
        code: null,
        notConnected: false,
      })
      .mockResolvedValueOnce({
        ok: true,
        data: makeProfile({
          id: 'err-user-1',
          display_name: 'Damilola Ojo',
          role: 'participant',
        }),
        error: null,
        code: null,
        notConnected: false,
      })

    render(
      <RouterProvider>
        <ProtectedAppShell />
      </RouterProvider>,
    )

    expect(
      await screen.findByRole('heading', {
        name: /We could not load your account role/i,
      }),
    ).toBeTruthy()
    expect(screen.queryByTestId('instructor-dashboard')).toBeNull()
    expect(screen.queryByTestId('participant-dashboard')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/app/participant')
      expect(screen.getByTestId('participant-dashboard')).toBeTruthy()
    })
  })
})


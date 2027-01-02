import { describe, expect, it } from 'vitest'
import {
  createInitialPracticeShellState,
  executePracticeCommand,
  formatPromptCwd,
  resolveVirtualPath,
  SUPPORTED_PRACTICE_COMMANDS,
  type PracticeCommandResult,
  type PracticeShellState,
} from './practiceShell'

function runSequence(
  initialState: PracticeShellState,
  commands: readonly string[],
): { state: PracticeShellState; results: PracticeCommandResult[] } {
  let state = initialState
  const results: PracticeCommandResult[] = []
  for (const command of commands) {
    const result = executePracticeCommand(state, command)
    results.push(result)
    state = result.nextState
  }
  return { state, results }
}

describe('createInitialPracticeShellState', () => {
  it('seeds learner home context and starter virtual files', () => {
    const state = createInitialPracticeShellState()

    expect(state.cwd).toBe('/home/learner')
    expect(state.prevCwd).toBe('/home/learner')
    expect(state.home).toBe('/home/learner')
    expect(state.user).toBe('learner')
    expect(state.hostname).toBe('bridgelab-practice')
    expect(state.history).toEqual([])

    expect(state.fs['/']?.type).toBe('dir')
    expect(state.fs['/home']?.type).toBe('dir')
    expect(state.fs['/home/learner']?.type).toBe('dir')
    expect(state.fs['/home/learner/.bashrc']?.type).toBe('file')
    expect(state.fs['/home/learner/README.txt']?.type).toBe('file')
    expect(state.fs['/home/learner/notes.md']?.type).toBe('file')
    expect(state.fs['/home/learner/workshop']?.type).toBe('dir')
    expect(state.fs['/home/learner/workshop/config.env.example']?.type).toBe('file')
    expect(state.fs['/home/learner/workshop/setup.sh']).toMatchObject({
      type: 'file',
      mode: '-rwxr-xr-x',
    })
  })

  it('returns isolated state objects across calls', () => {
    const first = createInitialPracticeShellState()
    const second = createInitialPracticeShellState()

    const result = executePracticeCommand(first, 'mkdir isolated-dir')
    expect(result.nextState.fs['/home/learner/isolated-dir']?.type).toBe('dir')
    expect(first.fs['/home/learner/isolated-dir']).toBeUndefined()
    expect(second.fs['/home/learner/isolated-dir']).toBeUndefined()
  })
})

describe('resolveVirtualPath', () => {
  it.each([
    { input: '', cwd: '/home/learner/workshop', home: '/home/learner', want: '/home/learner' },
    { input: '   ', cwd: '/home/learner/workshop', home: '/home/learner', want: '/home/learner' },
    { input: '~', cwd: '/home/learner/workshop', home: '/home/learner', want: '/home/learner' },
    { input: '~/workshop', cwd: '/', home: '/home/learner', want: '/home/learner/workshop' },
    { input: '  ~/workshop/../notes.md  ', cwd: '/', home: '/home/learner', want: '/home/learner/notes.md' },
    { input: '.', cwd: '/home/learner/workshop', home: '/home/learner', want: '/home/learner/workshop' },
    { input: '..', cwd: '/home/learner/workshop', home: '/home/learner', want: '/home/learner' },
    { input: './setup.sh', cwd: '/home/learner/workshop', home: '/home/learner', want: '/home/learner/workshop/setup.sh' },
    { input: '../../..', cwd: '/home/learner/workshop', home: '/home/learner', want: '/' },
    { input: '../../../../../etc/hosts', cwd: '/home/learner', home: '/home/learner', want: '/etc/hosts' },
    { input: '/home//learner///workshop/', cwd: '/', home: '/home/learner', want: '/home/learner/workshop' },
    { input: '/', cwd: '/home/learner', home: '/home/learner', want: '/' },
  ])('resolves "$input" from "$cwd" to "$want"', ({ input, cwd, home, want }) => {
    expect(resolveVirtualPath(input, cwd, home)).toBe(want)
  })
})

describe('formatPromptCwd', () => {
  it('collapses home and its descendants to ~ without matching sibling prefixes', () => {
    expect(formatPromptCwd('/home/learner')).toBe('~')
    expect(formatPromptCwd('/home/learner/workshop')).toBe('~/workshop')
    expect(formatPromptCwd('/home/learner/workshop/sub')).toBe('~/workshop/sub')
    expect(formatPromptCwd('/home/learner2')).toBe('/home/learner2')
    expect(formatPromptCwd('/home')).toBe('/home')
    expect(formatPromptCwd('/')).toBe('/')
    expect(formatPromptCwd('/home/ada/lab', '/home/ada')).toBe('~/lab')
  })
})

describe('executePracticeCommand — parsing, quoting, escaping, and redirection', () => {
  it('treats empty or whitespace input as a no-op without mutating history', () => {
    const state = createInitialPracticeShellState()

    const empty = executePracticeCommand(state, '')
    expect(empty.exitCode).toBe(0)
    expect(empty.command).toBe('')
    expect(empty.output).toBe('')
    expect(empty.cwdBefore).toBe('/home/learner')
    expect(empty.cwdAfter).toBe('/home/learner')
    expect(empty.nextState).toBe(state)
    expect(empty.nextState.history).toEqual([])

    const spaces = executePracticeCommand(state, '   \t  ')
    expect(spaces.exitCode).toBe(0)
    expect(spaces.command).toBe('')
    expect(spaces.nextState).toBe(state)
  })

  it('handles quotes-only input cleanly without erroring', () => {
    const state = createInitialPracticeShellState()
    const result = executePracticeCommand(state, '""')

    expect(result.exitCode).toBe(0)
    expect(result.output).toBe('')
    expect(result.command).toBe('""')
    expect(result.nextState.history).toEqual(['""'])
  })

  it('preserves spacing and escaping semantics for double quotes, single quotes, and backslashes', () => {
    const state = createInitialPracticeShellState()

    const doubleQuoted = executePracticeCommand(
      state,
      'echo "hello   world" "say \\"hi\\""',
    )
    expect(doubleQuoted.exitCode).toBe(0)
    expect(doubleQuoted.output).toBe('hello   world say "hi"')

    const singleQuoted = executePracticeCommand(state, "echo 'literal \\n path'")
    expect(singleQuoted.exitCode).toBe(0)
    expect(singleQuoted.output).toBe('literal \\n path')

    const escapedSpace = executePracticeCommand(state, 'touch my\\ practice\\ file.txt')
    expect(escapedSpace.exitCode).toBe(0)
    expect(escapedSpace.nextState.fs['/home/learner/my practice file.txt']).toMatchObject({
      type: 'file',
      content: '',
      mode: '-rw-r--r--',
    })
  })

  it('supports > overwrite and >> append redirection with or without spaces around operators', () => {
    const initial = createInitialPracticeShellState()

    const writeTight = executePracticeCommand(initial, 'echo first>out.txt')
    expect(writeTight.exitCode).toBe(0)
    expect(writeTight.output).toBe('')
    expect(writeTight.nextState.fs['/home/learner/out.txt']).toMatchObject({
      type: 'file',
      mode: '-rw-r--r--',
      content: 'first\n',
    })

    const appendTight = executePracticeCommand(
      writeTight.nextState,
      'echo second>>out.txt',
    )
    expect(appendTight.exitCode).toBe(0)
    expect(appendTight.output).toBe('')
    expect(appendTight.nextState.fs['/home/learner/out.txt']).toMatchObject({
      type: 'file',
      content: 'first\nsecond\n',
    })

    // Custom mode should be preserved when overwriting with >
    const chmodRes = executePracticeCommand(appendTight.nextState, 'chmod 600 out.txt')
    const overwrite = executePracticeCommand(chmodRes.nextState, 'echo replaced > out.txt')
    expect(overwrite.exitCode).toBe(0)
    expect(overwrite.nextState.fs['/home/learner/out.txt']).toMatchObject({
      type: 'file',
      mode: '-rw-------',
      content: 'replaced\n',
    })
  })

  it('keeps > literal when embedded inside a quoted string', () => {
    const state = createInitialPracticeShellState()
    const result = executePracticeCommand(state, 'echo "left > right"')

    expect(result.exitCode).toBe(0)
    expect(result.output).toBe('left > right')
    expect(result.nextState.fs['/home/learner/right']).toBeUndefined()
  })

  it('reports redirection errors and skips file writes when the command fails', () => {
    const state = createInitialPracticeShellState()

    const missingTarget = executePracticeCommand(state, 'echo hello >')
    expect(missingTarget.exitCode).toBe(2)
    expect(missingTarget.output).toContain('syntax error')

    const missingParent = executePracticeCommand(state, 'echo hello > nope/out.txt')
    expect(missingParent.exitCode).toBe(1)
    expect(missingParent.output).toContain('No such file or directory')

    const dirTarget = executePracticeCommand(state, 'echo hello > workshop')
    expect(dirTarget.exitCode).toBe(1)
    expect(dirTarget.output).toContain('Is a directory')
    expect(dirTarget.nextState.fs['/home/learner/workshop']?.type).toBe('dir')

    const failedCmd = executePracticeCommand(state, 'cat missing.txt > error.txt')
    expect(failedCmd.exitCode).toBe(1)
    expect(failedCmd.output).toContain('cat: missing.txt: No such file or directory')
    expect(failedCmd.nextState.fs['/home/learner/error.txt']).toBeUndefined()
  })

  it('does not mutate input state fs, cwd, or history', () => {
    const initial = createInitialPracticeShellState()
    const initialKeys = Object.keys(initial.fs).sort()

    const after = executePracticeCommand(initial, 'mkdir lab')
    const afterCd = executePracticeCommand(after.nextState, 'cd lab')
    executePracticeCommand(afterCd.nextState, 'echo hi > note.txt')

    expect(Object.keys(initial.fs).sort()).toEqual(initialKeys)
    expect(initial.cwd).toBe('/home/learner')
    expect(initial.history).toEqual([])
  })
})

describe('executePracticeCommand — system info, environment, and history commands', () => {
  it('supports help, clear, pwd, whoami, hostname, uname, date, and env', () => {
    const state = createInitialPracticeShellState()

    const help = executePracticeCommand(state, 'help')
    expect(help.exitCode).toBe(0)
    expect(help.output).toContain('Simulated Linux Shell')
    for (const cmd of ['pwd', 'ls', 'cd', 'cat', 'ssh-keygen', 'grep', 'chmod']) {
      expect(help.output).toContain(cmd)
    }
    expect(SUPPORTED_PRACTICE_COMMANDS.length).toBe(24)

    const cleared = executePracticeCommand(state, 'clear')
    expect(cleared.exitCode).toBe(0)
    expect(cleared.output).toBe('')
    expect(cleared.clearScreen).toBe(true)

    expect(executePracticeCommand(state, 'pwd').output).toBe('/home/learner')
    expect(executePracticeCommand(state, 'whoami').output).toBe('learner')
    expect(executePracticeCommand(state, 'hostname').output).toBe('bridgelab-practice')

    const uname = executePracticeCommand(state, 'uname')
    expect(uname.exitCode).toBe(0)
    expect(uname.output).toBe('Linux (simulated practice shell)')

    const unameAll = executePracticeCommand(state, 'uname -a')
    expect(unameAll.exitCode).toBe(0)
    expect(unameAll.output).toContain('Linux bridgelab-practice')
    expect(unameAll.output).toContain('(simulated)')

    const dateRes = executePracticeCommand(state, 'date')
    expect(dateRes.exitCode).toBe(0)
    expect(dateRes.output).toMatch(/GMT$/)
    expect(Number.isNaN(Date.parse(dateRes.output))).toBe(false)

    const moved = executePracticeCommand(state, 'cd workshop')
    const envRes = executePracticeCommand(moved.nextState, 'env')
    expect(envRes.exitCode).toBe(0)
    expect(envRes.output.split('\n')).toEqual([
      'USER=learner',
      'HOME=/home/learner',
      'PWD=/home/learner/workshop',
      'HOSTNAME=bridgelab-practice',
      'SHELL=/bin/practice-sh (simulated)',
    ])
  })

  it('expands $HOME, $USER, $PWD, and $HOSTNAME in echo on word boundaries only', () => {
    const moved = executePracticeCommand(createInitialPracticeShellState(), 'cd workshop')
    const result = executePracticeCommand(
      moved.nextState,
      'echo $USER $HOME $PWD $HOSTNAME $HOME_EXTRA',
    )

    expect(result.exitCode).toBe(0)
    expect(result.output).toBe(
      'learner /home/learner /home/learner/workshop bridgelab-practice $HOME_EXTRA',
    )
  })

  it('records numbered history and caps history at the 100 most recent commands', () => {
    let state = createInitialPracticeShellState()
    for (let i = 1; i <= 105; i += 1) {
      state = executePracticeCommand(state, `echo cmd-${i}`).nextState
    }

    expect(state.history).toHaveLength(100)
    expect(state.history[0]).toBe('echo cmd-6')
    expect(state.history[99]).toBe('echo cmd-105')

    const histRes = executePracticeCommand(state, 'history')
    expect(histRes.exitCode).toBe(0)
    const lines = histRes.output.split('\n')
    expect(lines).toHaveLength(100)
    expect(lines[0]).toBe('  1  echo cmd-7')
    expect(lines[99]).toBe('100  history')
  })

  it('returns exit code 127 for unsupported commands', () => {
    const state = createInitialPracticeShellState()
    const result = executePracticeCommand(state, 'curl https://example.com')

    expect(result.exitCode).toBe(127)
    expect(result.output).toContain('Command not supported in practice terminal: "curl"')
    expect(result.output).toContain('help')
  })
})

describe('executePracticeCommand — navigation and filesystem operations', () => {
  it('handles cd navigation, cd -, home reset, and error cases', () => {
    const initial = createInitialPracticeShellState()

    const intoWorkshop = executePracticeCommand(initial, 'cd workshop')
    expect(intoWorkshop.exitCode).toBe(0)
    expect(intoWorkshop.output).toBe('')
    expect(intoWorkshop.cwdBefore).toBe('/home/learner')
    expect(intoWorkshop.cwdAfter).toBe('/home/learner/workshop')
    expect(intoWorkshop.nextState.prevCwd).toBe('/home/learner')

    const backDash = executePracticeCommand(intoWorkshop.nextState, 'cd -')
    expect(backDash.exitCode).toBe(0)
    expect(backDash.output).toBe('/home/learner')
    expect(backDash.cwdAfter).toBe('/home/learner')
    expect(backDash.nextState.prevCwd).toBe('/home/learner/workshop')

    const toRoot = executePracticeCommand(backDash.nextState, 'cd /')
    expect(toRoot.cwdAfter).toBe('/')
    const toHomeDefault = executePracticeCommand(toRoot.nextState, 'cd')
    expect(toHomeDefault.cwdAfter).toBe('/home/learner')

    const missing = executePracticeCommand(initial, 'cd does-not-exist')
    expect(missing.exitCode).toBe(1)
    expect(missing.output).toBe('cd: does-not-exist: No such file or directory')
    expect(missing.cwdAfter).toBe('/home/learner')

    const notDir = executePracticeCommand(initial, 'cd README.txt')
    expect(notDir.exitCode).toBe(1)
    expect(notDir.output).toBe('cd: README.txt: Not a directory')
    expect(notDir.cwdAfter).toBe('/home/learner')
  })

  it('supports ls with default, -a, -l, -la, file targets, and missing targets', () => {
    const state = createInitialPracticeShellState()

    const plain = executePracticeCommand(state, 'ls')
    expect(plain.exitCode).toBe(0)
    expect(plain.output).toContain('README.txt')
    expect(plain.output).toContain('notes.md')
    expect(plain.output).toContain('workshop/')
    expect(plain.output).not.toContain('.bashrc')

    const all = executePracticeCommand(state, 'ls -a')
    expect(all.exitCode).toBe(0)
    expect(all.output.startsWith('.  ..  ')).toBe(true)
    expect(all.output).toContain('.bashrc')

    const longOnly = executePracticeCommand(state, 'ls -l')
    expect(longOnly.exitCode).toBe(0)
    expect(longOnly.output).not.toContain('.bashrc')
    expect(longOnly.output.split('\n').every((line) => !line.endsWith(' .') && !line.endsWith(' ..'))).toBe(true)

    const subdir = executePracticeCommand(state, 'ls workshop')
    expect(subdir.exitCode).toBe(0)
    expect(subdir.output).toBe('config.env.example  setup.sh')

    const longAll = executePracticeCommand(state, 'ls -la')
    expect(longAll.exitCode).toBe(0)
    const lines = longAll.output.split('\n')
    expect(lines[0]).toBe('drwxr-xr-x 2 learner staff  4096 .')
    expect(lines[1]).toBe('drwxr-xr-x 2 learner staff  4096 ..')
    expect(lines.some((line) => line.includes('-rw-r--r--') && line.endsWith('.bashrc'))).toBe(true)
    expect(lines.some((line) => line.includes('drwxr-xr-x') && line.includes('4096 workshop/'))).toBe(true)

    const singleFile = executePracticeCommand(state, 'ls -l workshop/setup.sh')
    expect(singleFile.exitCode).toBe(0)
    expect(singleFile.output).toContain('-rwxr-xr-x 1 learner staff')
    expect(singleFile.output).toMatch(/setup\.sh$/)

    const singleFilePlain = executePracticeCommand(state, 'ls workshop/setup.sh')
    expect(singleFilePlain.exitCode).toBe(0)
    expect(singleFilePlain.output).toBe('setup.sh')

    const missing = executePracticeCommand(state, 'ls missing-path')
    expect(missing.exitCode).toBe(2)
    expect(missing.output).toBe("ls: cannot access 'missing-path': No such file or directory")
  })

  it('supports cat for single files, multiple files, and operand errors', () => {
    const state = createInitialPracticeShellState()

    const single = executePracticeCommand(state, 'cat notes.md')
    expect(single.exitCode).toBe(0)
    expect(single.output).toContain('# Workshop Notes')
    expect(single.output.endsWith('\n')).toBe(false)

    const multi = executePracticeCommand(
      state,
      'cat notes.md workshop/config.env.example',
    )
    expect(multi.exitCode).toBe(0)
    expect(multi.output).toContain('# Workshop Notes')
    expect(multi.output).toContain('APP_ENV=practice')

    expect(executePracticeCommand(state, 'cat').exitCode).toBe(1)
    expect(executePracticeCommand(state, 'cat nope.txt').exitCode).toBe(1)

    const dirErr = executePracticeCommand(state, 'cat workshop')
    expect(dirErr.exitCode).toBe(1)
    expect(dirErr.output).toBe('cat: workshop: Is a directory')
  })

  it('supports mkdir, mkdir -p, and rejects invalid creation paths', () => {
    const state = createInitialPracticeShellState()

    expect(executePracticeCommand(state, 'mkdir').exitCode).toBe(1)

    const created = executePracticeCommand(state, 'mkdir lab1 lab2')
    expect(created.exitCode).toBe(0)
    expect(created.nextState.fs['/home/learner/lab1']?.type).toBe('dir')
    expect(created.nextState.fs['/home/learner/lab2']?.type).toBe('dir')

    const duplicate = executePracticeCommand(created.nextState, 'mkdir lab1')
    expect(duplicate.exitCode).toBe(1)
    expect(duplicate.output).toContain('File exists')

    const missingParent = executePracticeCommand(state, 'mkdir a/b/c')
    expect(missingParent.exitCode).toBe(1)
    expect(missingParent.output).toContain('No such file or directory')

    const recursive = executePracticeCommand(state, 'mkdir -p a/b/c')
    expect(recursive.exitCode).toBe(0)
    expect(recursive.nextState.fs['/home/learner/a']?.type).toBe('dir')
    expect(recursive.nextState.fs['/home/learner/a/b']?.type).toBe('dir')
    expect(recursive.nextState.fs['/home/learner/a/b/c']?.type).toBe('dir')

    // -p is idempotent on existing directories
    const idempotent = executePracticeCommand(recursive.nextState, 'mkdir -p a/b/c')
    expect(idempotent.exitCode).toBe(0)

    // -p rejects files in target or ancestor position
    const fileExists = executePracticeCommand(state, 'mkdir -p README.txt')
    expect(fileExists.exitCode).toBe(1)
    expect(fileExists.output).toContain('File exists')

    const fileAncestor = executePracticeCommand(state, 'mkdir -p README.txt/child')
    expect(fileAncestor.exitCode).toBe(1)
    expect(fileAncestor.output).toContain('Not a directory')
  })

  it('supports touch for creating files, preserving existing file content, and rejecting missing parents', () => {
    const state = createInitialPracticeShellState()

    expect(executePracticeCommand(state, 'touch').exitCode).toBe(1)

    const created = executePracticeCommand(state, 'touch alpha.txt beta.txt')
    expect(created.exitCode).toBe(0)
    expect(created.nextState.fs['/home/learner/alpha.txt']).toMatchObject({
      type: 'file',
      content: '',
      mode: '-rw-r--r--',
    })
    expect(created.nextState.fs['/home/learner/beta.txt']?.type).toBe('file')

    const existingBefore = state.fs['/home/learner/notes.md']
    const touchedExisting = executePracticeCommand(state, 'touch notes.md')
    expect(touchedExisting.exitCode).toBe(0)
    const existingAfter = touchedExisting.nextState.fs['/home/learner/notes.md']
    expect(existingAfter?.type).toBe('file')
    if (existingBefore?.type === 'file' && existingAfter?.type === 'file') {
      expect(existingAfter.content).toBe(existingBefore.content)
      expect(existingAfter.mode).toBe(existingBefore.mode)
    }

    const badParent = executePracticeCommand(state, 'touch no-such-dir/file.txt')
    expect(badParent.exitCode).toBe(1)
    expect(badParent.output).toContain('No such file or directory')
  })

  it('supports rm for files, recursive directories, -f, cwd fallback, and protected path refusal', () => {
    const initial = createInitialPracticeShellState()

    expect(executePracticeCommand(initial, 'rm').exitCode).toBe(1)

    const rmFile = executePracticeCommand(initial, 'rm notes.md')
    expect(rmFile.exitCode).toBe(0)
    expect(rmFile.nextState.fs['/home/learner/notes.md']).toBeUndefined()

    const rmMissing = executePracticeCommand(initial, 'rm missing.txt')
    expect(rmMissing.exitCode).toBe(1)

    const rmForceMissing = executePracticeCommand(initial, 'rm -f missing.txt')
    expect(rmForceMissing.exitCode).toBe(0)

    const rmDirWithoutR = executePracticeCommand(initial, 'rm workshop')
    expect(rmDirWithoutR.exitCode).toBe(1)
    expect(rmDirWithoutR.output).toContain('Is a directory (use rm -r)')

    const rmDirRecursive = executePracticeCommand(initial, 'rm -r workshop')
    expect(rmDirRecursive.exitCode).toBe(0)
    expect(rmDirRecursive.nextState.fs['/home/learner/workshop']).toBeUndefined()
    expect(
      rmDirRecursive.nextState.fs['/home/learner/workshop/config.env.example'],
    ).toBeUndefined()
    expect(rmDirRecursive.nextState.fs['/home/learner/workshop/setup.sh']).toBeUndefined()

    const rmUpperR = executePracticeCommand(initial, 'rm -R workshop')
    expect(rmUpperR.exitCode).toBe(0)
    expect(rmUpperR.nextState.fs['/home/learner/workshop']).toBeUndefined()

    // Removing the current working directory falls back to home
    const { state: insideLab } = runSequence(initial, ['mkdir lab', 'cd lab'])
    const removedSelf = executePracticeCommand(insideLab, 'rm -rf .')
    expect(removedSelf.exitCode).toBe(0)
    expect(removedSelf.cwdAfter).toBe('/home/learner')
    expect(removedSelf.nextState.fs['/home/learner/lab']).toBeUndefined()

    // Protected paths are always refused, even with -rf
    for (const protectedPath of ['/', '/home', '~', '/home/learner']) {
      const refused = executePracticeCommand(initial, `rm -rf ${protectedPath}`)
      expect(refused.exitCode).toBe(1)
      expect(refused.output).toContain('refusing to remove protected practice path')
      expect(refused.nextState.fs['/home/learner']?.type).toBe('dir')
    }
  })

  it('supports cp and mv for files and directory destinations, including self-move and errors', () => {
    const initial = createInitialPracticeShellState()

    const copied = executePracticeCommand(initial, 'cp notes.md notes-copy.md')
    expect(copied.exitCode).toBe(0)
    expect(copied.nextState.fs['/home/learner/notes.md']?.type).toBe('file')
    expect(copied.nextState.fs['/home/learner/notes-copy.md']).toMatchObject({
      type: 'file',
      content: (initial.fs['/home/learner/notes.md'] as { content: string }).content,
    })

    const copiedIntoDir = executePracticeCommand(initial, 'cp notes.md workshop')
    expect(copiedIntoDir.exitCode).toBe(0)
    expect(copiedIntoDir.nextState.fs['/home/learner/workshop/notes.md']?.type).toBe('file')

    const moved = executePracticeCommand(initial, 'mv notes.md renamed.md')
    expect(moved.exitCode).toBe(0)
    expect(moved.nextState.fs['/home/learner/notes.md']).toBeUndefined()
    expect(moved.nextState.fs['/home/learner/renamed.md']?.type).toBe('file')

    const movedIntoDir = executePracticeCommand(initial, 'mv notes.md workshop')
    expect(movedIntoDir.exitCode).toBe(0)
    expect(movedIntoDir.nextState.fs['/home/learner/notes.md']).toBeUndefined()
    expect(movedIntoDir.nextState.fs['/home/learner/workshop/notes.md']?.type).toBe('file')

    const selfMove = executePracticeCommand(initial, 'mv notes.md notes.md')
    expect(selfMove.exitCode).toBe(0)
    expect(selfMove.nextState.fs['/home/learner/notes.md']?.type).toBe('file')

    expect(executePracticeCommand(initial, 'cp notes.md').exitCode).toBe(1)
    expect(executePracticeCommand(initial, 'mv missing.md dest.md').exitCode).toBe(1)
    expect(executePracticeCommand(initial, 'cp workshop workshop-copy').exitCode).toBe(1)
    expect(executePracticeCommand(initial, 'mv notes.md no-dir/notes.md').exitCode).toBe(1)
  })

  it('supports chmod for valid 3-digit octal modes on files and dirs and rejects invalid modes', () => {
    const initial = createInitialPracticeShellState()

    const file600 = executePracticeCommand(initial, 'chmod 600 notes.md')
    expect(file600.exitCode).toBe(0)
    expect(file600.nextState.fs['/home/learner/notes.md']?.mode).toBe('-rw-------')

    const file755 = executePracticeCommand(initial, 'chmod 755 notes.md')
    expect(file755.exitCode).toBe(0)
    expect(file755.nextState.fs['/home/learner/notes.md']?.mode).toBe('-rwxr-xr-x')

    const file421 = executePracticeCommand(initial, 'chmod 421 notes.md')
    expect(file421.exitCode).toBe(0)
    expect(file421.nextState.fs['/home/learner/notes.md']?.mode).toBe('-r---w---x')

    const dir700 = executePracticeCommand(initial, 'chmod 700 workshop')
    expect(dir700.exitCode).toBe(0)
    expect(dir700.nextState.fs['/home/learner/workshop']?.mode).toBe('drwx------')

    expect(executePracticeCommand(initial, 'chmod 600').exitCode).toBe(1)
    expect(executePracticeCommand(initial, 'chmod 600 missing.txt').exitCode).toBe(1)

    for (const badMode of ['999', '+x', '64', '0644']) {
      const bad = executePracticeCommand(initial, `chmod ${badMode} notes.md`)
      expect(bad.exitCode).toBe(1)
      expect(bad.output).toContain(`invalid mode '${badMode}'`)
    }
  })
})

describe('executePracticeCommand — text inspection and ssh-keygen', () => {
  it('supports grep with case sensitivity, -i, -n, no-match exit 1, and error exit 2', () => {
    const state = createInitialPracticeShellState()

    const match = executePracticeCommand(state, 'grep PORT workshop/config.env.example')
    expect(match.exitCode).toBe(0)
    expect(match.output).toBe('PORT=3000')

    const caseMismatch = executePracticeCommand(
      state,
      'grep port workshop/config.env.example',
    )
    expect(caseMismatch.exitCode).toBe(1)
    expect(caseMismatch.output).toBe('')

    const caseInsensitive = executePracticeCommand(
      state,
      'grep -i port workshop/config.env.example',
    )
    expect(caseInsensitive.exitCode).toBe(0)
    expect(caseInsensitive.output).toBe('PORT=3000')

    const lineNumbersOnly = executePracticeCommand(
      state,
      'grep -n REGION workshop/config.env.example',
    )
    expect(lineNumbersOnly.exitCode).toBe(0)
    expect(lineNumbersOnly.output).toBe('2:REGION=us-east-1')

    const caseInsensitiveWithLines = executePracticeCommand(
      state,
      'grep -in port workshop/config.env.example',
    )
    expect(caseInsensitiveWithLines.exitCode).toBe(0)
    expect(caseInsensitiveWithLines.output).toBe('3:PORT=3000')

    expect(executePracticeCommand(state, 'grep onlypattern').exitCode).toBe(2)
    expect(executePracticeCommand(state, 'grep x missing.txt').exitCode).toBe(2)
    expect(executePracticeCommand(state, 'grep x workshop').exitCode).toBe(2)
  })

  it('supports head and tail with default 10 lines, custom -n, and invalid operand handling', () => {
    const twelveLines = Array.from({ length: 12 }, (_, idx) => `line-${idx + 1}`).join('\n')
    const base = createInitialPracticeShellState()
    const state: PracticeShellState = {
      ...base,
      fs: {
        ...base.fs,
        '/home/learner/lines.txt': {
          type: 'file',
          mode: '-rw-r--r--',
          updatedAt: '2027-01-02T00:00:00.000Z',
          content: `${twelveLines}\n`,
        },
      },
    }

    const headDefault = executePracticeCommand(state, 'head lines.txt')
    expect(headDefault.exitCode).toBe(0)
    expect(headDefault.output.split('\n')).toEqual([
      'line-1',
      'line-2',
      'line-3',
      'line-4',
      'line-5',
      'line-6',
      'line-7',
      'line-8',
      'line-9',
      'line-10',
    ])

    const tailDefault = executePracticeCommand(state, 'tail lines.txt')
    expect(tailDefault.exitCode).toBe(0)
    expect(tailDefault.output.split('\n')).toEqual([
      'line-3',
      'line-4',
      'line-5',
      'line-6',
      'line-7',
      'line-8',
      'line-9',
      'line-10',
      'line-11',
      'line-12',
    ])

    const head2 = executePracticeCommand(state, 'head -n 2 lines.txt')
    expect(head2.exitCode).toBe(0)
    expect(head2.output).toBe('line-1\nline-2')

    const tail3 = executePracticeCommand(state, 'tail -n 3 lines.txt')
    expect(tail3.exitCode).toBe(0)
    expect(tail3.output).toBe('line-10\nline-11\nline-12')

    // Invalid -n value falls back to default 10 lines
    const invalidN = executePracticeCommand(state, 'head -n 0 lines.txt')
    expect(invalidN.exitCode).toBe(0)
    expect(invalidN.output.split('\n')).toHaveLength(10)

    expect(executePracticeCommand(state, 'head').exitCode).toBe(1)
    expect(executePracticeCommand(state, 'tail missing.txt').exitCode).toBe(1)
    expect(executePracticeCommand(state, 'head workshop').exitCode).toBe(1)
  })

  it('supports wc with full counts, -l, empty files, and error cases', () => {
    const initial = createInitialPracticeShellState()

    const { state } = runSequence(initial, [
      'echo "one two" > sample.txt',
      'echo "three" >> sample.txt',
      'touch empty.txt',
    ])

    // "one two\nthree\n" => 2 lines, 3 words, 14 bytes
    const full = executePracticeCommand(state, 'wc sample.txt')
    expect(full.exitCode).toBe(0)
    expect(full.output).toBe('2 3 14 sample.txt')

    const linesOnly = executePracticeCommand(state, 'wc -l sample.txt')
    expect(linesOnly.exitCode).toBe(0)
    expect(linesOnly.output).toBe('2 sample.txt')

    const empty = executePracticeCommand(state, 'wc empty.txt')
    expect(empty.exitCode).toBe(0)
    expect(empty.output).toBe('0 0 0 empty.txt')

    expect(executePracticeCommand(state, 'wc').exitCode).toBe(1)
    expect(executePracticeCommand(state, 'wc missing.txt').exitCode).toBe(1)
    expect(executePracticeCommand(state, 'wc workshop').exitCode).toBe(1)
  })

  it('generates clearly labeled, deterministic simulated SSH keypairs and rejects unsupported types', () => {
    const initial = createInitialPracticeShellState()

    const defaultGen = executePracticeCommand(initial, 'ssh-keygen')
    expect(defaultGen.exitCode).toBe(0)
    expect(defaultGen.output).toContain('Generating simulated ed25519 practice key pair')
    expect(defaultGen.output).toContain('~/.ssh/id_ed25519')
    expect(defaultGen.output).toContain('~/.ssh/id_ed25519.pub')
    expect(defaultGen.output).toContain('SHA256:PRACTICE')
    expect(defaultGen.output).toContain('learner@bridgelab-practice')

    expect(defaultGen.nextState.fs['/home/learner/.ssh']).toMatchObject({
      type: 'dir',
      mode: 'drwx------',
    })
    const priv = defaultGen.nextState.fs['/home/learner/.ssh/id_ed25519']
    const pub = defaultGen.nextState.fs['/home/learner/.ssh/id_ed25519.pub']
    expect(priv).toMatchObject({ type: 'file', mode: '-rw-------' })
    expect(pub).toMatchObject({ type: 'file', mode: '-rw-r--r--' })
    if (priv?.type === 'file' && pub?.type === 'file') {
      expect(priv.content).toContain('[SIMULATED PRACTICE PRIVATE KEY')
      expect(priv.content).toContain('Type: ed25519')
      expect(pub.content).toMatch(/^ssh-ed25519 PRACTICE_SIMULATED_PUBLIC_KEY_PRACTICE/)
    }

    // Identical inputs yield identical deterministic output
    const secondGen = executePracticeCommand(initial, 'ssh-keygen')
    expect(secondGen.output).toBe(defaultGen.output)

    // Custom key type, comment, and path
    const customGen = executePracticeCommand(
      initial,
      'ssh-keygen -t rsa -C "ada@bridgelab.dev" -f ~/keys/deploy_key',
    )
    expect(customGen.exitCode).toBe(0)
    expect(customGen.nextState.fs['/home/learner/keys']).toMatchObject({
      type: 'dir',
      mode: 'drwxr-xr-x',
    })
    expect(customGen.nextState.fs['/home/learner/keys/deploy_key']?.type).toBe('file')
    const customPub = customGen.nextState.fs['/home/learner/keys/deploy_key.pub']
    expect(customPub?.type).toBe('file')
    if (customPub?.type === 'file') {
      expect(customPub.content).toMatch(/^ssh-rsa PRACTICE_SIMULATED_PUBLIC_KEY_/)
      expect(customPub.content).toContain('ada@bridgelab.dev')
    }
    expect(customGen.output).not.toBe(defaultGen.output)

    // Unsupported key type fails without creating ~/.ssh or key files
    const unsupported = executePracticeCommand(initial, 'ssh-keygen -t dsa')
    expect(unsupported.exitCode).toBe(1)
    expect(unsupported.output).toContain("unsupported practice key type 'dsa'")
    expect(unsupported.nextState.fs['/home/learner/.ssh']).toBeUndefined()
  })
})

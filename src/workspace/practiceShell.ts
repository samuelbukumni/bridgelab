/**
 * Pure, in-browser simulated Linux practice shell for BridgeLab workshops.
 *
 * IMPORTANT: This is strictly a simulated practice environment (virtual
 * in-memory filesystem and deterministic command outputs). It is NOT a real
 * remote shell, container, or remote desktop connection.
 */

export interface VirtualFileNode {
  type: 'file'
  content: string
  mode: string
  updatedAt: string
}

export interface VirtualDirNode {
  type: 'dir'
  mode: string
  updatedAt: string
}

export type VirtualFsNode = VirtualFileNode | VirtualDirNode

export interface PracticeShellState {
  cwd: string
  prevCwd: string
  home: string
  user: string
  hostname: string
  fs: Record<string, VirtualFsNode>
  history: string[]
}

export interface PracticeCommandResult {
  nextState: PracticeShellState
  cwdBefore: string
  cwdAfter: string
  command: string
  output: string
  exitCode: number
  clearScreen?: boolean
}

export const SUPPORTED_PRACTICE_COMMANDS = [
  'help',
  'pwd',
  'ls',
  'cd',
  'cat',
  'echo',
  'mkdir',
  'touch',
  'rm',
  'cp',
  'mv',
  'chmod',
  'grep',
  'head',
  'tail',
  'wc',
  'ssh-keygen',
  'whoami',
  'hostname',
  'uname',
  'date',
  'env',
  'history',
  'clear',
] as const

export function createInitialPracticeShellState(): PracticeShellState {
  const now = new Date().toISOString()
  return {
    cwd: '/home/learner',
    prevCwd: '/home/learner',
    home: '/home/learner',
    user: 'learner',
    hostname: 'bridgelab-practice',
    history: [],
    fs: {
      '/': { type: 'dir', mode: 'drwxr-xr-x', updatedAt: now },
      '/home': { type: 'dir', mode: 'drwxr-xr-x', updatedAt: now },
      '/home/learner': { type: 'dir', mode: 'drwxr-xr-x', updatedAt: now },
      '/home/learner/.bashrc': {
        type: 'file',
        mode: '-rw-r--r--',
        updatedAt: now,
        content:
          '# BridgeLab simulated practice shell profile\nexport PS1="learner@bridgelab-practice:\\w$ "\n',
      },
      '/home/learner/README.txt': {
        type: 'file',
        mode: '-rw-r--r--',
        updatedAt: now,
        content: [
          'Welcome to the BridgeLab Practice Terminal (Simulated).',
          '',
          'This is a safe, browser-only practice shell — not a real remote server.',
          'Try running commands such as:',
          '  pwd',
          '  ls -la',
          '  cd workshop',
          '  ls',
          '  cat README.txt',
          '  echo "hello" > hello.txt',
          '  ssh-keygen -t ed25519 -C "learner@example.com"',
          '',
          'Type "help" at any time to list all supported practice commands.',
        ].join('\n'),
      },
      '/home/learner/notes.md': {
        type: 'file',
        mode: '-rw-r--r--',
        updatedAt: now,
        content:
          '# Workshop Notes\n- Check your current directory with pwd\n- Inspect files with ls -la and cat\n',
      },
      '/home/learner/workshop': {
        type: 'dir',
        mode: 'drwxr-xr-x',
        updatedAt: now,
      },
      '/home/learner/workshop/config.env.example': {
        type: 'file',
        mode: '-rw-r--r--',
        updatedAt: now,
        content:
          'APP_ENV=practice\nREGION=us-east-1\nPORT=3000\n# Copy or inspect this sample config during practice\n',
      },
      '/home/learner/workshop/setup.sh': {
        type: 'file',
        mode: '-rwxr-xr-x',
        updatedAt: now,
        content:
          '#!/usr/bin/env bash\n# Practice setup script (read with cat workshop/setup.sh)\necho "BridgeLab practice workspace ready"\n',
      },
    },
  }
}

export function resolveVirtualPath(
  inputPath: string,
  cwd: string,
  home: string,
): string {
  let raw = inputPath.trim()
  if (!raw || raw === '~') {
    return home
  }
  if (raw.startsWith('~/')) {
    raw = `${home}/${raw.slice(2)}`
  }

  const combined = raw.startsWith('/') ? raw : `${cwd}/${raw}`
  const segments = combined.split('/')
  const resolved: string[] = []

  for (const seg of segments) {
    if (!seg || seg === '.') continue
    if (seg === '..') {
      resolved.pop()
    } else {
      resolved.push(seg)
    }
  }

  return `/${resolved.join('/')}`
}

export function formatPromptCwd(cwd: string, home = '/home/learner'): string {
  if (cwd === home) return '~'
  if (cwd.startsWith(`${home}/`)) {
    return `~${cwd.slice(home.length)}`
  }
  return cwd
}

function parentPath(absPath: string): string {
  if (absPath === '/') return '/'
  const idx = absPath.lastIndexOf('/')
  return idx <= 0 ? '/' : absPath.slice(0, idx)
}

function baseName(absPath: string): string {
  if (absPath === '/') return '/'
  const idx = absPath.lastIndexOf('/')
  return absPath.slice(idx + 1)
}

function listDirectChildren(
  fs: Record<string, VirtualFsNode>,
  dirPath: string,
): { name: string; path: string; node: VirtualFsNode }[] {
  const prefix = dirPath === '/' ? '/' : `${dirPath}/`
  const items: { name: string; path: string; node: VirtualFsNode }[] = []

  for (const [entryPath, node] of Object.entries(fs)) {
    if (entryPath === dirPath || !entryPath.startsWith(prefix)) continue
    const rest = entryPath.slice(prefix.length)
    if (!rest || rest.includes('/')) continue
    items.push({ name: rest, path: entryPath, node })
  }

  items.sort((a, b) => a.name.localeCompare(b.name))
  return items
}

function tokenizeCommand(raw: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let escaped = false

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]

    if (escaped) {
      current += ch
      escaped = false
      continue
    }

    if (ch === '\\' && quote !== "'") {
      escaped = true
      continue
    }

    if (quote) {
      if (ch === quote) {
        quote = null
      } else {
        current += ch
      }
      continue
    }

    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }

    if (ch === '>') {
      if (current) {
        tokens.push(current)
        current = ''
      }
      if (raw[i + 1] === '>') {
        tokens.push('>>')
        i += 1
      } else {
        tokens.push('>')
      }
      continue
    }

    if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }

    current += ch
  }

  if (current) {
    tokens.push(current)
  }

  return tokens
}

function expandEnvVars(text: string, state: PracticeShellState): string {
  return text
    .replace(/\$HOME\b/g, state.home)
    .replace(/\$USER\b/g, state.user)
    .replace(/\$PWD\b/g, state.cwd)
    .replace(/\$HOSTNAME\b/g, state.hostname)
}

function formatOctalMode(modeOctal: string, isDir: boolean): string | null {
  if (!/^[0-7]{3}$/.test(modeOctal)) return null
  const bits = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx']
  const mapped = modeOctal
    .split('')
    .map((digit) => bits[Number(digit)] ?? '---')
    .join('')
  return `${isDir ? 'd' : '-'}${mapped}`
}

function deterministicPracticeFingerprint(seed: string): string {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0')
  return `PRACTICE${hex.toUpperCase()}SimulatedKeyOnly`
}

export function executePracticeCommand(
  state: PracticeShellState,
  rawInput: string,
): PracticeCommandResult {
  const trimmed = rawInput.trim()
  const cwdBefore = state.cwd

  if (!trimmed) {
    return {
      nextState: state,
      cwdBefore,
      cwdAfter: state.cwd,
      command: '',
      output: '',
      exitCode: 0,
    }
  }

  const nextFs: Record<string, VirtualFsNode> = { ...state.fs }
  const nextHistory = [...state.history, trimmed].slice(-100)
  const now = new Date().toISOString()

  const rawTokens = tokenizeCommand(trimmed)
  if (rawTokens.length === 0) {
    return {
      nextState: { ...state, history: nextHistory },
      cwdBefore,
      cwdAfter: state.cwd,
      command: trimmed,
      output: '',
      exitCode: 0,
    }
  }

  // Extract optional `>` or `>>` redirection at end of command
  let redirectMode: '>' | '>>' | null = null
  let redirectTargetRaw: string | null = null
  const tokens: string[] = []

  for (let i = 0; i < rawTokens.length; i += 1) {
    const tok = rawTokens[i]
    if ((tok === '>' || tok === '>>') && redirectMode === null) {
      redirectMode = tok
      redirectTargetRaw = rawTokens[i + 1] ?? null
      break
    }
    tokens.push(tok)
  }

  const cmd = tokens[0]
  const args = tokens.slice(1)

  const finish = (
    output: string,
    exitCode = 0,
    overrides?: Partial<PracticeShellState>,
    clearScreen = false,
  ): PracticeCommandResult => {
    let finalOutput = output
    let finalExit = exitCode
    const updatedFs = overrides?.fs ?? nextFs

    if (redirectMode && exitCode === 0) {
      if (!redirectTargetRaw) {
        finalOutput = 'syntax error: expected a filename after redirection operator.'
        finalExit = 2
      } else {
        const targetPath = resolveVirtualPath(
          redirectTargetRaw,
          overrides?.cwd ?? state.cwd,
          state.home,
        )
        const parent = parentPath(targetPath)
        const parentNode = updatedFs[parent]
        const existingNode = updatedFs[targetPath]

        if (!parentNode || parentNode.type !== 'dir') {
          finalOutput = `sh: ${redirectTargetRaw}: No such file or directory`
          finalExit = 1
        } else if (existingNode && existingNode.type === 'dir') {
          finalOutput = `sh: ${redirectTargetRaw}: Is a directory`
          finalExit = 1
        } else {
          const prevContent =
            redirectMode === '>>' && existingNode?.type === 'file'
              ? existingNode.content
              : ''
          const payload = finalOutput ? `${finalOutput}\n` : ''
          updatedFs[targetPath] = {
            type: 'file',
            mode: existingNode?.mode ?? '-rw-r--r--',
            updatedAt: now,
            content: `${prevContent}${payload}`,
          }
          finalOutput = ''
        }
      }
    }

    const nextState: PracticeShellState = {
      ...state,
      ...overrides,
      fs: updatedFs,
      history: nextHistory,
    }

    return {
      nextState,
      cwdBefore,
      cwdAfter: nextState.cwd,
      command: trimmed,
      output: finalOutput,
      exitCode: finalExit,
      clearScreen,
    }
  }

  switch (cmd) {
    case 'help': {
      return finish(
        [
          'BridgeLab Practice Terminal (Simulated Linux Shell — not a real remote shell)',
          '',
          'Navigation & files:',
          '  pwd                  Print current working directory',
          '  ls [-a] [-l] [path]  List files and folders',
          '  cd [dir]             Change directory (~, .., -, or path)',
          '  cat <file>           Display file contents',
          '  echo <text> [> file] Print text or write/append (> / >>) to a file',
          '  mkdir [-p] <dir>     Create a directory',
          '  touch <file>         Create an empty file',
          '  cp <src> <dst>       Copy a file',
          '  mv <src> <dst>       Move or rename a file',
          '  rm [-r] <path>       Remove a file or directory',
          '  chmod <mode> <path>  Update simulated permissions (e.g. chmod 600 ~/.ssh/id_ed25519)',
          '',
          'Text & practice tools:',
          '  grep [-i] [-n] <pat> <file>   Search lines in a file',
          '  head [-n N] <file>            Show first lines of a file',
          '  tail [-n N] <file>            Show last lines of a file',
          '  wc [-l] <file>                Count lines, words, and bytes',
          '  ssh-keygen [-t ed25519|rsa] [-C comment] [-f path]',
          '                                Generate a simulated practice SSH keypair',
          '  whoami | hostname | uname [-a] | date | env | history | clear',
        ].join('\n'),
      )
    }

    case 'clear': {
      return finish('', 0, undefined, true)
    }

    case 'pwd': {
      return finish(state.cwd)
    }

    case 'whoami': {
      return finish(state.user)
    }

    case 'hostname': {
      return finish(state.hostname)
    }

    case 'uname': {
      if (args.includes('-a')) {
        return finish(
          'Linux bridgelab-practice 6.8.0-simulated #1 PracticeShell x86_64 GNU/Linux (simulated)',
        )
      }
      return finish('Linux (simulated practice shell)')
    }

    case 'date': {
      return finish(new Date().toUTCString())
    }

    case 'env': {
      return finish(
        [
          `USER=${state.user}`,
          `HOME=${state.home}`,
          `PWD=${state.cwd}`,
          `HOSTNAME=${state.hostname}`,
          'SHELL=/bin/practice-sh (simulated)',
        ].join('\n'),
      )
    }

    case 'history': {
      const lines = nextHistory.map(
        (item, index) => `${String(index + 1).padStart(3, ' ')}  ${item}`,
      )
      return finish(lines.join('\n'))
    }

    case 'echo': {
      const expanded = args.map((arg) => expandEnvVars(arg, state)).join(' ')
      return finish(expanded)
    }

    case 'cd': {
      const targetArg = args[0] ?? '~'
      const targetPath =
        targetArg === '-'
          ? state.prevCwd
          : resolveVirtualPath(targetArg, state.cwd, state.home)
      const targetNode = nextFs[targetPath]

      if (!targetNode) {
        return finish(`cd: ${targetArg}: No such file or directory`, 1)
      }
      if (targetNode.type !== 'dir') {
        return finish(`cd: ${targetArg}: Not a directory`, 1)
      }

      return finish(targetArg === '-' ? targetPath : '', 0, {
        prevCwd: state.cwd,
        cwd: targetPath,
      })
    }

    case 'ls': {
      let showAll = false
      let longFormat = false
      const targets: string[] = []

      for (const arg of args) {
        if (arg.startsWith('-') && arg.length > 1) {
          if (arg.includes('a')) showAll = true
          if (arg.includes('l')) longFormat = true
        } else {
          targets.push(arg)
        }
      }

      const targetRaw = targets[0] ?? '.'
      const targetPath = resolveVirtualPath(targetRaw, state.cwd, state.home)
      const targetNode = nextFs[targetPath]

      if (!targetNode) {
        return finish(
          `ls: cannot access '${targetRaw}': No such file or directory`,
          2,
        )
      }

      if (targetNode.type === 'file') {
        const name = baseName(targetPath)
        if (longFormat) {
          const size = String(targetNode.content.length).padStart(5, ' ')
          return finish(`${targetNode.mode} 1 ${state.user} staff ${size} ${name}`)
        }
        return finish(name)
      }

      const children = listDirectChildren(nextFs, targetPath).filter(
        (entry) => showAll || !entry.name.startsWith('.'),
      )

      if (longFormat) {
        const rows = children.map((entry) => {
          const size =
            entry.node.type === 'file' ? entry.node.content.length : 4096
          const suffix = entry.node.type === 'dir' ? '/' : ''
          return `${entry.node.mode} 1 ${state.user} staff ${String(size).padStart(5, ' ')} ${entry.name}${suffix}`
        })
        if (showAll) {
          rows.unshift(`drwxr-xr-x 2 ${state.user} staff  4096 ..`)
          rows.unshift(`drwxr-xr-x 2 ${state.user} staff  4096 .`)
        }
        return finish(rows.join('\n'))
      }

      const names = children.map((entry) =>
        entry.node.type === 'dir' ? `${entry.name}/` : entry.name,
      )
      if (showAll) {
        names.unshift('.', '..')
      }
      return finish(names.join('  '))
    }

    case 'cat': {
      if (args.length === 0) {
        return finish('cat: missing file operand (example: cat README.txt)', 1)
      }
      const chunks: string[] = []
      for (const fileArg of args) {
        const targetPath = resolveVirtualPath(fileArg, state.cwd, state.home)
        const node = nextFs[targetPath]
        if (!node) {
          return finish(`cat: ${fileArg}: No such file or directory`, 1)
        }
        if (node.type === 'dir') {
          return finish(`cat: ${fileArg}: Is a directory`, 1)
        }
        chunks.push(node.content.replace(/\n$/, ''))
      }
      return finish(chunks.join('\n'))
    }

    case 'mkdir': {
      const recursive = args.includes('-p')
      const dirArgs = args.filter((a) => !a.startsWith('-'))
      if (dirArgs.length === 0) {
        return finish('mkdir: missing directory name (example: mkdir lab)', 1)
      }

      for (const dirArg of dirArgs) {
        const targetPath = resolveVirtualPath(dirArg, state.cwd, state.home)
        if (nextFs[targetPath]) {
          if (recursive && nextFs[targetPath].type === 'dir') continue
          return finish(
            `mkdir: cannot create directory '${dirArg}': File exists`,
            1,
          )
        }

        if (recursive) {
          const parts = targetPath.split('/').filter(Boolean)
          let acc = ''
          for (const part of parts) {
            acc = `${acc}/${part}`
            if (!nextFs[acc]) {
              nextFs[acc] = {
                type: 'dir',
                mode: 'drwxr-xr-x',
                updatedAt: now,
              }
            } else if (nextFs[acc].type !== 'dir') {
              return finish(
                `mkdir: cannot create directory '${dirArg}': Not a directory`,
                1,
              )
            }
          }
        } else {
          const parent = parentPath(targetPath)
          const parentNode = nextFs[parent]
          if (!parentNode || parentNode.type !== 'dir') {
            return finish(
              `mkdir: cannot create directory '${dirArg}': No such file or directory`,
              1,
            )
          }
          nextFs[targetPath] = {
            type: 'dir',
            mode: 'drwxr-xr-x',
            updatedAt: now,
          }
        }
      }

      return finish('', 0, { fs: nextFs })
    }

    case 'touch': {
      const fileArgs = args.filter((a) => !a.startsWith('-'))
      if (fileArgs.length === 0) {
        return finish('touch: missing file operand (example: touch notes.txt)', 1)
      }

      for (const fileArg of fileArgs) {
        const targetPath = resolveVirtualPath(fileArg, state.cwd, state.home)
        const parent = parentPath(targetPath)
        const parentNode = nextFs[parent]
        if (!parentNode || parentNode.type !== 'dir') {
          return finish(
            `touch: cannot touch '${fileArg}': No such file or directory`,
            1,
          )
        }
        const existing = nextFs[targetPath]
        if (existing) {
          nextFs[targetPath] = { ...existing, updatedAt: now }
        } else {
          nextFs[targetPath] = {
            type: 'file',
            mode: '-rw-r--r--',
            content: '',
            updatedAt: now,
          }
        }
      }

      return finish('', 0, { fs: nextFs })
    }

    case 'rm': {
      const recursive = args.some(
        (a) => a.startsWith('-') && (a.includes('r') || a.includes('R')),
      )
      const force = args.some((a) => a.startsWith('-') && a.includes('f'))
      const targets = args.filter((a) => !a.startsWith('-'))
      if (targets.length === 0) {
        return finish('rm: missing file operand', 1)
      }

      for (const targetRaw of targets) {
        const targetPath = resolveVirtualPath(targetRaw, state.cwd, state.home)
        if (
          targetPath === '/' ||
          targetPath === '/home' ||
          targetPath === state.home
        ) {
          return finish(
            `rm: refusing to remove protected practice path '${targetRaw}'`,
            1,
          )
        }
        const node = nextFs[targetPath]
        if (!node) {
          if (force) continue
          return finish(
            `rm: cannot remove '${targetRaw}': No such file or directory`,
            1,
          )
        }
        if (node.type === 'dir' && !recursive) {
          return finish(
            `rm: cannot remove '${targetRaw}': Is a directory (use rm -r)`,
            1,
          )
        }

        const prefix = `${targetPath}/`
        for (const existingPath of Object.keys(nextFs)) {
          if (existingPath === targetPath || existingPath.startsWith(prefix)) {
            delete nextFs[existingPath]
          }
        }
      }

      const nextCwd = nextFs[state.cwd] ? state.cwd : state.home
      return finish('', 0, { fs: nextFs, cwd: nextCwd })
    }

    case 'cp':
    case 'mv': {
      const positional = args.filter((a) => !a.startsWith('-'))
      if (positional.length < 2) {
        return finish(`${cmd}: expected source and destination paths`, 1)
      }
      const [srcRaw, dstRaw] = positional
      const srcPath = resolveVirtualPath(srcRaw, state.cwd, state.home)
      const srcNode = nextFs[srcPath]
      if (!srcNode) {
        return finish(
          `${cmd}: cannot stat '${srcRaw}': No such file or directory`,
          1,
        )
      }
      if (srcNode.type !== 'file') {
        return finish(
          `${cmd}: '${srcRaw}' is a directory (only files are supported in practice ${cmd})`,
          1,
        )
      }

      let dstPath = resolveVirtualPath(dstRaw, state.cwd, state.home)
      if (nextFs[dstPath]?.type === 'dir') {
        dstPath = `${dstPath}/${baseName(srcPath)}`
      }
      const dstParent = parentPath(dstPath)
      if (!nextFs[dstParent] || nextFs[dstParent].type !== 'dir') {
        return finish(
          `${cmd}: cannot create '${dstRaw}': No such file or directory`,
          1,
        )
      }

      nextFs[dstPath] = { ...srcNode, updatedAt: now }
      if (cmd === 'mv' && srcPath !== dstPath) {
        delete nextFs[srcPath]
      }
      return finish('', 0, { fs: nextFs })
    }

    case 'chmod': {
      if (args.length < 2) {
        return finish(
          'chmod: usage: chmod <octal-mode> <file> (example: chmod 600 ~/.ssh/id_ed25519)',
          1,
        )
      }
      const [modeArg, pathArg] = args
      const targetPath = resolveVirtualPath(pathArg, state.cwd, state.home)
      const node = nextFs[targetPath]
      if (!node) {
        return finish(
          `chmod: cannot access '${pathArg}': No such file or directory`,
          1,
        )
      }
      const formattedMode = formatOctalMode(modeArg, node.type === 'dir')
      if (!formattedMode) {
        return finish(
          `chmod: invalid mode '${modeArg}'. Use a 3-digit octal mode like 600, 644, or 755.`,
          1,
        )
      }
      nextFs[targetPath] = {
        ...node,
        mode: formattedMode,
        updatedAt: now,
      }
      return finish('', 0, { fs: nextFs })
    }

    case 'grep': {
      let ignoreCase = false
      let lineNumbers = false
      const positional: string[] = []
      for (const arg of args) {
        if (arg.startsWith('-') && arg.length > 1) {
          if (arg.includes('i')) ignoreCase = true
          if (arg.includes('n')) lineNumbers = true
        } else {
          positional.push(arg)
        }
      }
      if (positional.length < 2) {
        return finish('grep: usage: grep [-i] [-n] <pattern> <file>', 2)
      }
      const [pattern, fileArg] = positional
      const targetPath = resolveVirtualPath(fileArg, state.cwd, state.home)
      const node = nextFs[targetPath]
      if (!node) {
        return finish(`grep: ${fileArg}: No such file or directory`, 2)
      }
      if (node.type === 'dir') {
        return finish(`grep: ${fileArg}: Is a directory`, 2)
      }
      const needle = ignoreCase ? pattern.toLowerCase() : pattern
      const lines = node.content.split('\n')
      const matched: string[] = []
      lines.forEach((line, idx) => {
        const haystack = ignoreCase ? line.toLowerCase() : line
        if (haystack.includes(needle)) {
          matched.push(lineNumbers ? `${idx + 1}:${line}` : line)
        }
      })
      return finish(matched.join('\n'), matched.length > 0 ? 0 : 1)
    }

    case 'head':
    case 'tail': {
      let lineCount = 10
      const positional: string[] = []
      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '-n' && args[i + 1]) {
          const parsed = Number.parseInt(args[i + 1], 10)
          if (Number.isFinite(parsed) && parsed > 0) {
            lineCount = parsed
          }
          i += 1
        } else if (!args[i].startsWith('-')) {
          positional.push(args[i])
        }
      }
      if (positional.length === 0) {
        return finish(`${cmd}: missing file operand`, 1)
      }
      const targetPath = resolveVirtualPath(positional[0], state.cwd, state.home)
      const node = nextFs[targetPath]
      if (!node) {
        return finish(`${cmd}: ${positional[0]}: No such file or directory`, 1)
      }
      if (node.type === 'dir') {
        return finish(`${cmd}: ${positional[0]}: Is a directory`, 1)
      }
      const lines = node.content.replace(/\n$/, '').split('\n')
      const sliced =
        cmd === 'head' ? lines.slice(0, lineCount) : lines.slice(-lineCount)
      return finish(sliced.join('\n'))
    }

    case 'wc': {
      const linesOnly = args.includes('-l')
      const positional = args.filter((a) => !a.startsWith('-'))
      if (positional.length === 0) {
        return finish('wc: missing file operand', 1)
      }
      const targetPath = resolveVirtualPath(positional[0], state.cwd, state.home)
      const node = nextFs[targetPath]
      if (!node) {
        return finish(`wc: ${positional[0]}: No such file or directory`, 1)
      }
      if (node.type === 'dir') {
        return finish(`wc: ${positional[0]}: Is a directory`, 1)
      }
      const lineCount = node.content
        ? node.content.replace(/\n$/, '').split('\n').length
        : 0
      const wordCount = node.content.trim()
        ? node.content.trim().split(/\s+/).length
        : 0
      const byteCount = node.content.length
      if (linesOnly) {
        return finish(`${lineCount} ${positional[0]}`)
      }
      return finish(`${lineCount} ${wordCount} ${byteCount} ${positional[0]}`)
    }

    case 'ssh-keygen': {
      let keyType = 'ed25519'
      let comment = `${state.user}@${state.hostname}`
      let customFilePath: string | null = null

      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '-t' && args[i + 1]) {
          keyType = args[i + 1].toLowerCase()
          i += 1
        } else if (args[i] === '-C' && args[i + 1]) {
          comment = args[i + 1]
          i += 1
        } else if (args[i] === '-f' && args[i + 1]) {
          customFilePath = args[i + 1]
          i += 1
        }
      }

      if (keyType !== 'ed25519' && keyType !== 'rsa') {
        return finish(
          `ssh-keygen: unsupported practice key type '${keyType}'. Try -t ed25519 or -t rsa.`,
          1,
        )
      }

      const defaultFile = `${state.home}/.ssh/id_${keyType}`
      const keyPath = customFilePath
        ? resolveVirtualPath(customFilePath, state.cwd, state.home)
        : defaultFile
      const pubPath = `${keyPath}.pub`
      const keyParent = parentPath(keyPath)

      // Ensure parent directory (such as ~/.ssh) exists
      const parts = keyParent.split('/').filter(Boolean)
      let acc = ''
      for (const part of parts) {
        acc = `${acc}/${part}`
        if (!nextFs[acc]) {
          nextFs[acc] = {
            type: 'dir',
            mode: acc.endsWith('/.ssh') ? 'drwx------' : 'drwxr-xr-x',
            updatedAt: now,
          }
        }
      }

      const fingerprint = deterministicPracticeFingerprint(
        `${keyType}:${keyPath}:${comment}`,
      )

      // Clearly labeled simulated key text so it can never be mistaken for real credentials
      nextFs[keyPath] = {
        type: 'file',
        mode: '-rw-------',
        updatedAt: now,
        content: [
          '[SIMULATED PRACTICE PRIVATE KEY — FOR LEARNING ONLY, NOT FOR REAL SSH]',
          `Type: ${keyType}`,
          `Comment: ${comment}`,
          `Simulated-ID: ${fingerprint}`,
          '[END SIMULATED PRACTICE KEY]',
          '',
        ].join('\n'),
      }

      nextFs[pubPath] = {
        type: 'file',
        mode: '-rw-r--r--',
        updatedAt: now,
        content: `ssh-${keyType} PRACTICE_SIMULATED_PUBLIC_KEY_${fingerprint} ${comment}\n`,
      }

      const displayKey = formatPromptCwd(keyPath, state.home)
      const displayPub = formatPromptCwd(pubPath, state.home)

      return finish(
        [
          `Generating simulated ${keyType} practice key pair (browser-only, not a real SSH key).`,
          `Your simulated identification has been saved in ${displayKey}`,
          `Your simulated public key has been saved in ${displayPub}`,
          `The practice key fingerprint is:`,
          `SHA256:${fingerprint} ${comment}`,
        ].join('\n'),
        0,
        { fs: nextFs },
      )
    }

    default: {
      return finish(
        `Command not supported in practice terminal: "${cmd}". Type "help" to see available simulated Linux commands.`,
        127,
      )
    }
  }
}

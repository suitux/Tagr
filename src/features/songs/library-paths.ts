import fs from 'fs/promises'
import path from 'path'
import { getMusicFolders, isExcludedFolder } from './song-file-helpers'

export interface LibraryPath {
  /** Absolute and normalised: no `..`, no trailing separator. */
  path: string
  /** The `MUSIC_FOLDERS` root it lives under (the deepest one, should roots be nested). */
  root: string
}

export type LibraryFolderResult =
  | ({ ok: true } & LibraryPath)
  | { ok: false; code: 'outsideLibrary' | 'folderNotFound' }

/**
 * Places a client-supplied path inside the library, or returns null: it has to be a music folder
 * or sit below one, and no folder on the way down may be an excluded one (hidden, NAS system
 * folders, the trash, `EXCLUDE_FOLDERS`).
 *
 * The check is lexical on purpose. Symlinks are not resolved, so a library that links to another
 * disk keeps working; only whoever administers the server can create those.
 */
export function resolveLibraryPath(inputPath: string): LibraryPath | null {
  if (!inputPath || inputPath.includes('\0')) return null

  const resolved = path.resolve(inputPath)

  const root = getMusicFolders()
    .map(folder => path.resolve(folder))
    .filter(folder => resolved === folder || resolved.startsWith(folder + path.sep))
    .sort((a, b) => b.length - a.length)[0]

  if (!root) return null

  const segments = path.relative(root, resolved).split(path.sep).filter(Boolean)
  if (segments.some(isExcludedFolder)) return null

  return { path: resolved, root }
}

/** `resolveLibraryPath` for a folder that must already exist on disk. */
export async function resolveLibraryFolder(inputPath: string): Promise<LibraryFolderResult> {
  const libraryPath = resolveLibraryPath(inputPath)
  if (!libraryPath) return { ok: false, code: 'outsideLibrary' }

  try {
    const stats = await fs.stat(libraryPath.path)
    if (!stats.isDirectory()) return { ok: false, code: 'folderNotFound' }
  } catch {
    return { ok: false, code: 'folderNotFound' }
  }

  return { ok: true, ...libraryPath }
}

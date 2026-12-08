import archiver from 'archiver'
import { access, constants } from 'fs/promises'
import path from 'path'
import { Readable } from 'stream'
import { z } from 'zod'
import { NextResponse } from 'next/server'
import { BulkResolveError, resolveBulkTargetIds } from '@/features/metadata/bulk-resolver.service'
import { findSongFiles } from '@/features/songs/songs.repository'
import { requireRole } from '@/lib/api/auth-guard'

const id = z.number().int().positive().safe()
const context = z.discriminatedUnion('type', [
  z.object({ type: z.literal('folder'), folderPath: z.string() }),
  z.object({ type: z.literal('smart-playlist'), playlistId: id }),
  z.object({ type: z.literal('recent-listens') })
])
const targetSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('ids'), songIds: z.array(id) }),
  z.object({
    mode: z.literal('all-in-context'),
    context,
    search: z.string().optional(),
    filters: z.record(z.string(), z.string()).optional(),
    exclusions: z.array(id).optional()
  })
])

export async function POST(request: Request) {
  const guard = await requireRole('listener')
  if (!guard.authorized) return guard.response

  let input: unknown
  try {
    const form = await request.formData()
    const target = form.get('target')
    if (typeof target !== 'string') throw new Error('Missing target')
    input = JSON.parse(target)
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid target' }, { status: 400 })
  }
  const parsed = targetSchema.safeParse(input)
  if (!parsed.success) return NextResponse.json({ success: false, error: 'Invalid target' }, { status: 400 })

  try {
    const ids = await resolveBulkTargetIds(parsed.data, { userId: guard.session.user?.id })
    if (ids.length === 0) return NextResponse.json({ success: false, error: 'No songs selected' }, { status: 400 })
    const files = []
    for (let i = 0; i < ids.length; i += 500) files.push(...(await findSongFiles(ids.slice(i, i + 500))))
    if (files.length !== ids.length) {
      return NextResponse.json({ success: false, error: 'One or more songs were not found' }, { status: 404 })
    }
    for (let i = 0; i < files.length; i += 100) {
      await Promise.all(files.slice(i, i + 100).map(file => access(file.filePath, constants.R_OK)))
    }

    const archive = archiver('zip', { store: true, forceZip64: true })
    archive.on('warning', error => archive.destroy(error))
    for (const file of files) {
      const name = path.basename(file.fileName).replace(/[\\/\x00-\x1f\x7f]/g, '_')
      archive.file(file.filePath, { name: `${file.id}-${name}` })
    }
    void archive.finalize().catch(error => archive.destroy(error))
    return new Response(Readable.toWeb(archive) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="tagr-tracks.zip"',
        'Cache-Control': 'private, no-store'
      }
    })
  } catch (error) {
    if (error instanceof BulkResolveError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status })
    }
    console.error('Error preparing download:', error)
    return NextResponse.json(
      { success: false, error: 'Unable to prepare download; check that all files are readable' },
      { status: 500 }
    )
  }
}

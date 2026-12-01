import { NextResponse } from 'next/server'
import { isBpmRange } from '@/features/metadata/bpm-range'
import { getBpmRange, setBpmRange } from '@/features/metadata/bpm-settings.service'
import { requireRole } from '@/lib/api/auth-guard'

export async function GET() {
  const guard = await requireRole('tagger')
  if (!guard.authorized) return guard.response
  try {
    return NextResponse.json({ success: true, settings: await getBpmRange() })
  } catch (error) {
    console.error('Error fetching BPM settings:', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch BPM settings' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const guard = await requireRole('tagger')
  if (!guard.authorized) return guard.response
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }
  if (!isBpmRange(body)) {
    return NextResponse.json({ success: false, error: 'Invalid BPM range' }, { status: 400 })
  }
  try {
    const settings = { min: body.min, max: body.max }
    await setBpmRange(settings)
    return NextResponse.json({ success: true, settings })
  } catch (error) {
    console.error('Error saving BPM settings:', error)
    return NextResponse.json({ success: false, error: 'Failed to save BPM settings' }, { status: 500 })
  }
}

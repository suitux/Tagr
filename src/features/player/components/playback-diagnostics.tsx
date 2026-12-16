'use client'

import { useEffect, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import { usePlaybackDiagnosticsStore } from '@/features/player/playback-diagnostics'

// Only whoever turns the diagnostics on downloads the panel
const PlaybackDiagnosticsPanel = dynamic(() => import('./playback-diagnostics-panel'), { ssr: false })

const DEBUG_PARAM = 'debugPlayer'

/** The setting lives in localStorage, which the server render knows nothing about: it starts as off. */
function useDiagnosticsEnabled(): boolean {
  return useSyncExternalStore(
    usePlaybackDiagnosticsStore.subscribe,
    () => usePlaybackDiagnosticsStore.getState().enabled,
    () => false
  )
}

/**
 * Mounts the playback diagnostics panel on the devices that asked for it. `?debugPlayer=1` (or `=0`)
 * in any Tagr URL flips it too, for a phone where the Settings dialog is not at hand.
 */
export function PlaybackDiagnostics() {
  const enabled = useDiagnosticsEnabled()

  useEffect(() => {
    const flag = new URLSearchParams(window.location.search).get(DEBUG_PARAM)
    if (flag === '1' || flag === '0') usePlaybackDiagnosticsStore.getState().setEnabled(flag === '1')
  }, [])

  return enabled ? <PlaybackDiagnosticsPanel /> : null
}

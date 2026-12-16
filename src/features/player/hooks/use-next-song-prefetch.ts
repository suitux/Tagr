'use client'

import { useEffect, useRef } from 'react'
import {
  cancelPrefetch,
  hasComfortableBuffer,
  PREFETCH_AFTER_SECONDS,
  prefetchSong
} from '@/features/player/next-song-prefetch'
import { getAudio, usePlayerStore } from '@/stores/player-store'

/**
 * Preloads the song that comes next while the current one plays, so that moving on to it does not
 * wait for the network. It starts once the current song has really been playing for a while and has
 * enough buffered, and is dropped as soon as something else becomes "next".
 *
 * Must be mounted in an always-present component (ResponsiveLayout).
 */
export function useNextSongPrefetch() {
  const currentSongId = usePlayerStore(s => s.currentSong?.id)
  const nextSong = usePlayerStore(s => s._nextSong)
  const isPlaying = usePlayerStore(s => s.isPlaying)
  const repeat = usePlayerStore(s => s.repeat)

  // Real playback seconds of the current song, like the listen tracker: position says nothing about them
  const elapsedRef = useRef(0)

  useEffect(() => {
    elapsedRef.current = 0
  }, [currentSongId])

  const nextSongId = nextSong?.id

  useEffect(() => {
    cancelPrefetch(nextSongId)
  }, [nextSongId])

  useEffect(() => {
    // With repeat on the same song loops and "next" never comes by itself
    if (!isPlaying || !nextSong || repeat || nextSong.id === currentSongId) return

    const interval = setInterval(() => {
      elapsedRef.current += 1
      if (elapsedRef.current < PREFETCH_AFTER_SECONDS) return

      const audio = getAudio()
      if (!audio || !hasComfortableBuffer(audio)) return

      void prefetchSong(nextSong)
    }, 1000)

    return () => clearInterval(interval)
  }, [isPlaying, nextSong, repeat, currentSongId])
}

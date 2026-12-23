import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient, type Client } from '@libsql/client'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    song: { findMany: vi.fn(), findUnique: vi.fn() },
    $queryRawUnsafe: vi.fn()
  }
}))

vi.mock('@/infrastructure/prisma/dbClient', () => ({ prisma: prismaMock }))

const { getAdjacentSongs, getSongsByFolder } = await import('./song-query.repository')

let client: Client

beforeEach(async () => {
  vi.clearAllMocks()
  client = createClient({ url: ':memory:' })
  await client.execute('CREATE TABLE songs (id INTEGER PRIMARY KEY)')
  await client.execute('CREATE TABLE song_metadata (song_id INTEGER, key TEXT, value TEXT)')
  await client.execute('INSERT INTO songs (id) VALUES (1), (2)')
  await client.execute(
    "INSERT INTO song_metadata (song_id, key, value) VALUES (1, 'ID3v2.4:TXXX:MOOD', 'calm'), (2, 'ID3v2.4:TXXX:MOOD', 'angry')"
  )

  prismaMock.$queryRawUnsafe.mockImplementation(async (sql: string, ...params: unknown[]) => {
    const result = await client.execute({ sql, args: params as never[] })
    return result.rows.map(row => ({ id: Number(row.id) }))
  })
  prismaMock.song.findMany.mockImplementation(async (args: { where?: { id?: { in?: number[] } } }) => {
    if (args?.where?.id?.in) {
      return args.where.id.in.map(id => ({ id }))
    }
    return [{ id: 1 }, { id: 2 }]
  })
  prismaMock.song.findUnique.mockImplementation(async ({ where }: { where: { id: number } }) => ({
    id: where.id
  }))
})

afterEach(() => {
  client.close()
})

describe('getSongsByFolder metadata sorting', () => {
  it('sorts songs by custom metadata values', async () => {
    const songs = await getSongsByFolder(null, undefined, 'meta:MOOD', 'asc', 0, 10)

    expect(songs.map(song => song.id)).toEqual([2, 1])
    expect(prismaMock.$queryRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('GROUP_CONCAT(sm.value, ?) ASC'),
      expect.any(String),
      1,
      2,
      ';',
      10,
      0
    )
  })

  it('uses the metadata order without pagination for adjacent songs', async () => {
    const { next } = await getAdjacentSongs({
      songId: 2,
      folderPath: null,
      sortField: 'meta:MOOD',
      sort: 'asc'
    })

    expect(next?.id).toBe(1)
    expect(prismaMock.$queryRawUnsafe).toHaveBeenCalledWith(
      expect.not.stringContaining('LIMIT'),
      expect.any(String),
      1,
      2,
      ';'
    )
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultConfig, groupPhaseMatches, pair, SPORTS, type MatchFormat, type MatchResult, type Side } from '@/core'
import { championRecord, rankingChampion, teamsResult } from './campeon-de-la-fecha'

/**
 * La marca del campeón en la lista de fechas.
 *
 * Vivía adentro de `page.tsx` —un server component `async`— y por eso no tenía
 * un solo test. Se cae en los dos lados apenas la disciplina permite empates:
 * cuenta `ganados` y `perdidos` y **el empate se evapora** (un lado con 2
 * ganados, 1 empatado y 0 perdidos sale `2–0`, como si hubiera jugado dos
 * partidos), y llama `games` a lo que en FIFA son goles.
 */

const PADEL = defaultConfig(8).matchFormat
const FIFA: MatchFormat = { ...PADEL, openScore: true }

const A = pair('a1', 'a2')
const B = pair('b1', 'b2')
const C = pair('c1', 'c2')

function partido(izq: Side, der: Side, golesA: number, golesB: number): MatchResult {
  return { round: 1, fase: 'GRUPO', grupo: 1, sideA: izq, sideB: der, sets: [{ gamesA: golesA, gamesB: golesB }] }
}

describe('championRecord en pádel — no se mueve', () => {
  it('dice ganados–perdidos y cuenta games', () => {
    const matches = [partido(A, B, 4, 1), partido(A, C, 2, 4)]
    expect(championRecord(matches, A, PADEL, false, 'games')).toBe('1–1, +1 games')
  })

  it('el signo + sólo va cuando la diferencia es positiva', () => {
    expect(championRecord([partido(A, B, 0, 4)], A, PADEL, false, 'games')).toBe('0–1, -4 games')
  })

  it('ignora los partidos que el campeón no jugó', () => {
    const matches = [partido(A, B, 4, 0), partido(B, C, 4, 0)]
    expect(championRecord(matches, A, PADEL, false, 'games')).toBe('1–0, +4 games')
  })
})

describe('championRecord habla con la unidad que le pasan', () => {
  it('ping pong: la diferencia se cuenta en puntos', () => {
    expect(championRecord([partido(A, B, 11, 5)], A, SPORTS.PING_PONG.format, false, 'puntos')).toBe('1–0, +6 puntos')
  })
})

describe('championRecord donde el empate es legal', () => {
  it('dice ganados–empatados–perdidos, y el empate no se evapora', () => {
    // 2 ganados, 1 empatado, 0 perdidos. Hoy esto sale `2–0`: la fecha parece
    // de dos partidos cuando fueron tres.
    const matches = [partido(A, B, 3, 1), partido(A, C, 1, 0), partido(C, A, 2, 2)]
    expect(championRecord(matches, A, FIFA, true, 'goles')).toBe('2–1–0, +3 goles')
  })

  it('cuenta GOLES y no games', () => {
    expect(championRecord([partido(A, B, 3, 1)], A, FIFA, true, 'goles')).toContain('goles')
    expect(championRecord([partido(A, B, 3, 1)], A, FIFA, true, 'goles')).not.toContain('games')
  })

  it('sin ningún empate jugado sigue mostrando la columna del medio en cero', () => {
    // La forma la manda la DISCIPLINA, no lo que pasó esa tarde: si cambiara
    // fecha a fecha, dos fechas de la misma liga se leerían distinto.
    const matches = [partido(A, B, 3, 1), partido(A, C, 0, 1)]
    expect(championRecord(matches, A, FIFA, true, 'goles')).toBe('1–0–1, +1 goles')
  })
})

// W85 (verify-report-pre-contract #4026): con una fecha GROUPS_KNOCKOUT
// cerrada, `/fechas` (esta pantalla) le pasaba `detail.matches` ENTERO a
// `championRecord` —grupo + llave— mientras `/fechas/[n]` ya filtraba a
// `fase === 'GRUPO'` (lo mismo que `standingsFromBracket`, quien de verdad
// reparte los puntos). Medido en Chromium: "5–0 · +15 goles" en la lista
// contra "PG 3 DIF +9" en el detalle, para el mismo campeón de la misma
// fecha. `groupPhaseMatches` es el criterio único; este test prueba que
// aplicarlo cambia el resultado sobre un fixture con llave real.
describe('championRecord sobre una fecha con llave — sólo cuenta lo que se juega en GRUPO (W85, verify-report-pre-contract #4026)', () => {
  it('la fecha entera y el filtro de grupo dan récords DISTINTOS para el mismo campeón', () => {
    const bracketMatches: MatchResult[] = [
      { round: 1, fase: 'GRUPO', grupo: 1, sideA: A, sideB: B, sets: [{ gamesA: 4, gamesB: 1 }] },
      { round: 1, fase: 'GRUPO', grupo: 1, sideA: A, sideB: C, sets: [{ gamesA: 3, gamesB: 2 }] },
      { round: 1, fase: 'SEMI', grupo: 1, sideA: A, sideB: B, sets: [{ gamesA: 4, gamesB: 0 }] },
      { round: 1, fase: 'FINAL', grupo: 1, sideA: A, sideB: C, sets: [{ gamesA: 4, gamesB: 0 }] },
    ]

    // El bug de W85: contar la fecha entera suma la llave.
    expect(championRecord(bracketMatches, A, FIFA, false, 'goles')).toBe('4–0, +12 goles')
    // Lo que de verdad decidió los puntos (standingsFromBracket): sólo grupo.
    expect(championRecord(groupPhaseMatches(bracketMatches), A, FIFA, false, 'goles')).toBe('2–0, +4 goles')
  })
})

// ── El punto de unión ────────────────────────────────────────────────────────
//
// Extraer mueve el riesgo acá: el módulo queda con seis tests y el cableado con
// ninguno. `page.tsx` (`fechas/`) es un server component `async` de ~290 líneas
// con seis lectores; montarlo pediría mockearlos todos para pinchar dos
// argumentos, así que va por FUENTE — mismo criterio y mismo techo declarado
// que `fuente-de-puntos.unit.test.ts` en `fechas/[n]/`.
//
// Los dos argumentos fallan CALLADOS, que es lo que los hace merecer un pin:
// un `false` fijo en `allowsDraw` devuelve el bug exacto que este archivo
// arregla —el empate del campeón se evapora— y un `matchFormat` equivocado le
// dice `games` a los goles. Ninguno rompe nada visible salvo que alguien juegue
// al FIFA y cuente.
//
// Se pinchan los ARGUMENTOS y no el nombre: un mis-wire conserva
// `championRecord(` intacto (medido en la ronda 18, otra vez en la 22 y otra
// en PR20-B). Techo, declarado: falso POSITIVO si alguien renombra `detail`,
// `matchFormat` o `championSide` — el lado correcto del que equivocarse.
describe('el cableado de la marca del campeón', () => {
  const source = readFileSync(
    join(process.cwd(), 'app/torneo/[id]/[disciplina]/fechas/page.tsx'),
    'utf8',
  )
  /** El fuente sin comentarios: lo que de verdad se ejecuta. */
  const ejecutable = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')

  // W85 (verify-report-pre-contract #4026): `detail.matches` sin filtrar
  // sumaba la llave al récord del campeón. El primer argumento tiene que ser
  // `groupPhaseMatches(detail.matches)` — el mismo criterio que ya usa
  // `standingsFromBracket` (db/matchday.ts) y `fechas/[n]/page.tsx`.
  it('le pasa SÓLO los partidos de grupo, el formato de la disciplina, el allows_draw CONGELADO de la fecha y la unidad de su deporte', () => {
    expect(ejecutable).toMatch(
      /championRecord\(\s*groupPhaseMatches\(detail\.matches\)\s*,\s*championSide\s*,\s*matchFormat\s*,\s*matchday\.allowsDraw\s*,\s*unitOf\(\s*sportKind\s*,\s*matchFormat\s*\)\s*,?\s*\)/,
    )
  })

  it('y pinchar sólo el nombre no serviría: el mis-wire lo conserva', () => {
    const misWire = 'championRecord(detail.matches, championSide, matchFormat, matchday.allowsDraw)'
    expect(misWire).toMatch(/championRecord\(/)
    expect(misWire).not.toMatch(/championRecord\(\s*groupPhaseMatches\(detail\.matches\)/)
  })
})

// Ajedrez (odd/tasks/mas-deportes.md, S3): ganadas–tablas–perdidas y nada más; la diferencia sería
// contar las partidas otra vez ("+2 partidas").
describe('championRecord en ajedrez', () => {
  it('dice ganadas–tablas–perdidas, sin la diferencia', () => {
    const matches = [partido(A, B, 1, 0), partido(A, C, 0, 0), partido(C, A, 0, 1)]
    expect(championRecord(matches, A, SPORTS.AJEDREZ.format, true, 'partidas')).toBe('2–1–0')
  })
})

describe('rankingChampion: el ganador de una fecha por pinos (bowling, S4)', () => {
  const names = new Map([
    ['a', 'Ana'],
    ['b', 'Beto'],
    ['c', 'Caro'],
  ])
  const award = (entryId: string, position: number) => ({ entryId, position, points: 0, lines: [] })

  it('nombra al 1° con sus pinos', () => {
    expect(rankingChampion([award('a', 1), award('b', 2)], new Map([['a', 201], ['b', 150]]), names, 'pinos')).toEqual({
      names: 'Ana',
      record: '201 pinos',
    })
  })

  it('con el 1° compartido nombra a todos, y los pinos son los mismos', () => {
    expect(
      rankingChampion([award('a', 1), award('c', 1), award('b', 3)], new Map([['a', 180], ['c', 180], ['b', 99]]), names, 'pinos'),
    ).toEqual({ names: 'Ana y Caro', record: '180 pinos' })
  })

  it('sin awards no hay ganador', () => {
    expect(rankingChampion([], new Map(), names, 'pinos')).toBeNull()
  })
})

describe('teamsResult: el resultado de una fecha por equipos (odd/tasks/equipos.md)', () => {
  it('gana A', () => {
    expect(teamsResult({ A: 5, B: 3 })).toEqual({ names: 'Ganó el equipo A', record: 'A 5 – 3 B' })
  })

  it('gana B', () => {
    expect(teamsResult({ A: 0, B: 2 })).toEqual({ names: 'Ganó el equipo B', record: 'A 0 – 2 B' })
  })

  it('empate', () => {
    expect(teamsResult({ A: 1, B: 1 })).toEqual({ names: 'Empate', record: 'A 1 – 1 B' })
  })
})

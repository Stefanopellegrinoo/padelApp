import { describe, it, expect } from 'vitest'
import {
  currentPhase,
  phaseIsComplete,
  faseForCount,
  groupSides,
  knockoutMatchups,
  nextRoundMatchups,
  losingMatchup,
  knockoutPositions,
  suggestFormat,
  resolveFormato,
  formatoOfrecible,
  isUnplayedThirdPlace,
  thirdPlaceByGroupTable,
  drawIsLegal,
  matchCountForFormat,
  offerableFormats,
  groupPhaseMatches,
  KNOCKOUT_GROUP_COUNTS,
} from './knockout'
import { defaultMaxMatches, minSquadFor } from './constants'
import { pair, single } from './side'
import type { MatchdayFormat, MatchdayFormatSetting, MatchResult, Phase, Side, SideSize, SideStanding } from './types'

const A = pair('a1', 'a2')
const B = pair('b1', 'b2')

function match(fase: Phase, played: boolean, grupo = 1): MatchResult {
  return { round: 1, fase, grupo, sideA: A, sideB: B, sets: played ? [{ gamesA: 4, gamesB: 1 }] : [] }
}

/** Un `SideStanding` mínimo: sólo `side`/`position` importan a estos tests. */
function standing(side: Side, position: number): SideStanding {
  return { side, played: 0, won: 0, drawn: 0, dayPoints: 0, setsDiff: 0, gamesDiff: 0, position }
}

/** Un partido de llave ya jugado, con ganador elegido a mano. */
function playedMatch(fase: Phase, grupo: number, sideA: Side, sideB: Side, winner: 'A' | 'B'): MatchResult {
  const sets = winner === 'A' ? [{ gamesA: 4, gamesB: 1 }] : [{ gamesA: 1, gamesB: 4 }]
  return { round: 1, fase, grupo, sideA, sideB, sets }
}

describe('currentPhase', () => {
  it('sin partidos, no hay fase', () => {
    expect(currentPhase([])).toBeNull()
  })

  it('con GRUPO y CUARTOS creados, la fase actual es la más avanzada', () => {
    const matches = [match('GRUPO', true), match('CUARTOS', false)]
    expect(currentPhase(matches)).toBe('CUARTOS')
  })

  it('con una sola fase, esa es la actual', () => {
    expect(currentPhase([match('GRUPO', false)])).toBe('GRUPO')
  })

  it('TERCER_PUESTO no tapa a FINAL: se generan juntas y el máximo da FINAL', () => {
    // Mismo orden que PHASE_ORDER (y que el array de matchday_phase en SQL,
    // 0039_match_phase.sql): TERCER_PUESTO va ANTES de FINAL a propósito.
    const matches = [match('SEMI', true), match('TERCER_PUESTO', false), match('FINAL', false)]
    expect(currentPhase(matches)).toBe('FINAL')
  })
})

describe('phaseIsComplete', () => {
  it('con un partido de la fase sin jugar, no está completa', () => {
    const matches = [match('GRUPO', true), match('GRUPO', false, 2)]
    expect(phaseIsComplete(matches, 'GRUPO')).toBe(false)
  })

  it('con todos los partidos de la fase jugados, está completa', () => {
    const matches = [match('GRUPO', true), match('GRUPO', true, 2)]
    expect(phaseIsComplete(matches, 'GRUPO')).toBe(true)
  })

  it('sin partidos de esa fase, no está completa', () => {
    expect(phaseIsComplete([match('GRUPO', true)], 'CUARTOS')).toBe(false)
  })
})

describe('faseForCount', () => {
  it('mapea la cantidad de partidos de la llave a su fase', () => {
    expect(faseForCount(8)).toBe('OCTAVOS')
    expect(faseForCount(4)).toBe('CUARTOS')
    expect(faseForCount(2)).toBe('SEMI')
    expect(faseForCount(1)).toBe('FINAL')
  })

  it('tira con una cantidad que no es una fase conocida', () => {
    expect(() => faseForCount(3)).toThrow(/3/)
  })
})

describe('knockoutMatchups', () => {
  // Decisión (a) — el design NO dice cómo se cruza la llave. Regla elegida
  // (ver `core/knockout.ts`): cruzar grupos para que los primeros no se
  // encuentren antes de semifinales, y ningún grupo se enfrente a su propio
  // 2º puesto en el primer cruce.
  const A1 = pair('a1', 'a2')
  const A2 = pair('a3', 'a4')
  const B1 = pair('b1', 'b2')
  const B2 = pair('b3', 'b4')
  const C1 = pair('c1', 'c2')
  const C2 = pair('c3', 'c4')
  const D1 = pair('d1', 'd2')
  const D2 = pair('d3', 'd4')

  const groupA = [standing(A1, 1), standing(A2, 2)]
  const groupB = [standing(B1, 1), standing(B2, 2)]
  const groupC = [standing(C1, 1), standing(C2, 2)]
  const groupD = [standing(D1, 1), standing(D2, 2)]

  it('con 1 grupo, el 1º y el 2º arman el único cruce', () => {
    expect(knockoutMatchups([groupA], 2)).toEqual([[A1, A2]])
  })

  it('con 2 grupos, cruza para que los primeros no se enfrenten antes de la final (A1-B2, B1-A2)', () => {
    expect(knockoutMatchups([groupA, groupB], 2)).toEqual([
      [A1, B2],
      [B1, A2],
    ])
  })

  it('con 4 grupos, separa los 4 primeros en mitades distintas del cuadro', () => {
    // NextRoundMatchups empareja de a dos EN ORDEN: [0]+[1] arman una semi,
    // [2]+[3] la otra. Con este orden, A1 y C1 quedan de un lado (sólo se
    // pueden cruzar en semifinal), B1 y D1 del otro — y ningún grupo se
    // enfrenta a su propio 2º puesto en cuartos.
    expect(knockoutMatchups([groupA, groupB, groupC, groupD], 2)).toEqual([
      [A1, B2],
      [C1, D2],
      [B1, A2],
      [D1, C2],
    ])
  })

  it('tira con una cantidad de grupos que no sabe cruzar', () => {
    expect(() => knockoutMatchups([groupA, groupB, groupC], 2)).toThrow(/3/)
  })

  it('tira si los clasificados por grupo no son 2', () => {
    expect(() => knockoutMatchups([groupA, groupB], 1)).toThrow(/1/)
  })
})

describe('nextRoundMatchups', () => {
  it('con una ronda de 4 partidos jugada, arma la siguiente de 2', () => {
    const A1 = pair('a1', 'a2')
    const A2 = pair('a3', 'a4')
    const B1 = pair('b1', 'b2')
    const B2 = pair('b3', 'b4')
    const C1 = pair('c1', 'c2')
    const C2 = pair('c3', 'c4')
    const D1 = pair('d1', 'd2')
    const D2 = pair('d3', 'd4')

    const played = [
      playedMatch('CUARTOS', 1, A1, B2, 'A'), // gana A1
      playedMatch('CUARTOS', 1, C1, D2, 'B'), // gana D2
      playedMatch('CUARTOS', 1, B1, A2, 'A'), // gana B1
      playedMatch('CUARTOS', 1, D1, C2, 'B'), // gana C2
    ]

    expect(nextRoundMatchups(played)).toEqual([
      [A1, D2],
      [B1, C2],
    ])
  })

  it('tira con un set empatado en vez de elegir un ganador arbitrario', () => {
    const tied: MatchResult = { round: 1, fase: 'CUARTOS', grupo: 1, sideA: A, sideB: B, sets: [{ gamesA: 3, gamesB: 3 }] }
    expect(() => nextRoundMatchups([tied, tied])).toThrow('Un partido de llave sin definir no tiene ganador.')
  })

  it('tira con una cantidad de partidos que no arma parejas completas', () => {
    const A1 = pair('a1', 'a2')
    const B1 = pair('b1', 'b2')
    const C1 = pair('c1', 'c2')
    const played = [
      playedMatch('SEMI', 1, A1, B1, 'A'),
      playedMatch('SEMI', 1, B1, C1, 'A'),
      playedMatch('SEMI', 1, C1, A1, 'A'),
    ]
    expect(() => nextRoundMatchups(played)).toThrow(/3/)
  })
})

describe('losingMatchup', () => {
  // Rebanada C2, agujero (1) del design que no estaba en PUNTO 7: SEMI genera
  // FINAL (ganadores, `nextRoundMatchups`) Y TERCER_PUESTO (perdedores) a la
  // vez — decisión #3979 asume que ese partido EXISTE aunque después nadie lo
  // juegue. `nextRoundMatchups` sólo sabe de ganadores; esto es su espejo.
  it('arma el cruce del tercer puesto con los perdedores de las dos semis', () => {
    const A1 = pair('a1', 'a2')
    const A2 = pair('a3', 'a4')
    const B1 = pair('b1', 'b2')
    const B2 = pair('b3', 'b4')
    const played = [
      playedMatch('SEMI', 1, A1, B2, 'A'), // pierde B2
      playedMatch('SEMI', 1, B1, A2, 'A'), // pierde A2
    ]
    expect(losingMatchup(played)).toEqual([B2, A2])
  })

  it('tira si no son exactamente 2 semifinales', () => {
    const A1 = pair('a1', 'a2')
    const B1 = pair('b1', 'b2')
    const played = [playedMatch('SEMI', 1, A1, B1, 'A')]
    expect(() => losingMatchup(played)).toThrow(/2/)
  })
})

describe('knockoutPositions', () => {
  // Decisión (b) — agujero del design: REQ-D7-4 dice a secas "3º/4º
  // semifinalistas perdedores", pero PHASE_ORDER tiene una fase
  // TERCER_PUESTO que el design genera junto con FINAL. Regla elegida (ver
  // JSDoc de `thirdAndFourth` en `core/knockout.ts`): si el partido de
  // tercer puesto se jugó, SU resultado decide 3º/4º; si no, caen al texto
  // literal — "semifinalistas perdedores" desempatados por su posición en
  // la fase de grupos.
  //
  // El ganador de la final acá es B2 —el 2º de su grupo, no el 1º— así el
  // test no puede pasar copiando el orden de `groupTable`: prueba que la
  // función realmente lee el resultado de la llave.
  const A1 = pair('a1', 'a2')
  const A2 = pair('a3', 'a4')
  const A3 = pair('a5', 'a6')
  const B1 = pair('b1', 'b2')
  const B2 = pair('b3', 'b4')
  const B3 = pair('b5', 'b6')

  const groupTable = [
    standing(A1, 1),
    standing(A2, 2),
    standing(A3, 3),
    standing(B1, 1),
    standing(B2, 2),
    standing(B3, 3),
  ]

  const semis = [
    playedMatch('SEMI', 1, A1, B2, 'B'), // gana B2 (el 2º de su grupo, upset)
    playedMatch('SEMI', 1, B1, A2, 'A'), // gana B1
  ]
  const final = playedMatch('FINAL', 1, B2, B1, 'A') // gana B2: campeón es un 2º de grupo

  it('con el partido de tercer puesto jugado, SU resultado decide 3º y 4º', () => {
    const playoff = playedMatch('TERCER_PUESTO', 1, A1, A2, 'B') // gana A2
    const bracket = [...semis, playoff, final]

    const result = knockoutPositions(bracket, groupTable)

    expect(result.map((row) => row.side)).toEqual([B2, B1, A2, A1, A3, B3])
    expect(result.map((row) => row.position)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('sin partido de tercer puesto jugado, 3º/4º se desempatan por la tabla de grupos', () => {
    const bracket = [...semis, final] // ningún TERCER_PUESTO en la llave

    const result = knockoutPositions(bracket, groupTable)

    // A1 tenía mejor posición de grupo (1) que A2 (2) — a falta del partido
    // de tercer puesto, A1 va 3º y A2 4º: ORDEN DISTINTO al caso de arriba,
    // prueba que el fallback es real y no una copia del otro caso.
    expect(result.map((row) => row.side)).toEqual([B2, B1, A1, A2, A3, B3])
  })

  it('tira si la llave no tiene exactamente un partido de FINAL', () => {
    expect(() => knockoutPositions(semis, groupTable)).toThrow(/FINAL/)
  })
})

describe('thirdPlaceByGroupTable', () => {
  const A1 = pair('a1', 'a2')
  const A2 = pair('a3', 'a4')
  const B1 = pair('b1', 'b2')
  const B2 = pair('b3', 'b4')

  const semis = [
    playedMatch('SEMI', 1, A1, B2, 'B'),
    playedMatch('SEMI', 1, B1, A2, 'A'),
  ]
  const final = playedMatch('FINAL', 1, B2, B1, 'A')

  it('true cuando hay semis y el tercer puesto no existe en la llave', () => {
    expect(thirdPlaceByGroupTable([...semis, final])).toBe(true)
  })

  it('true cuando el tercer puesto existe pero nadie cargó el resultado', () => {
    const playoff: MatchResult = { round: 1, fase: 'TERCER_PUESTO', grupo: 1, sideA: A1, sideB: A2, sets: [] }
    expect(thirdPlaceByGroupTable([...semis, playoff, final])).toBe(true)
  })

  it('false cuando el tercer puesto se jugó de verdad', () => {
    const playoff = playedMatch('TERCER_PUESTO', 1, A1, A2, 'B')
    expect(thirdPlaceByGroupTable([...semis, playoff, final])).toBe(false)
  })

  it('false sin semifinales: la llave no tiene 3º/4º que resolver de ninguna forma', () => {
    expect(thirdPlaceByGroupTable([final])).toBe(false)
  })
})

describe('isUnplayedThirdPlace', () => {
  const A1 = pair('a1', 'a2')
  const A2 = pair('a3', 'a4')

  it('true para un TERCER_PUESTO sin sets', () => {
    const match: MatchResult = { round: 1, fase: 'TERCER_PUESTO', grupo: 1, sideA: A1, sideB: A2, sets: [] }
    expect(isUnplayedThirdPlace(match)).toBe(true)
  })

  it('false para un TERCER_PUESTO ya jugado', () => {
    expect(isUnplayedThirdPlace(playedMatch('TERCER_PUESTO', 1, A1, A2, 'A'))).toBe(false)
  })

  it('false para cualquier otra fase sin jugar — la excepción es sólo del tercer puesto', () => {
    const match: MatchResult = { round: 1, fase: 'SEMI', grupo: 1, sideA: A1, sideB: A2, sets: [] }
    expect(isUnplayedThirdPlace(match)).toBe(false)
  })
})

/**
 * W85 (verify-report-pre-contract #4026): el criterio "sólo cuentan los
 * partidos de GRUPO" vivía escrito dos veces —`standingsFromBracket`
 * (db/matchday.ts) y `fechas/[n]/page.tsx`— y NO en `fechas/page.tsx` (la
 * lista), que le pasaba la fecha ENTERA a `championRecord`: el récord del
 * campeón salía distinto en las dos pantallas para la misma fecha. Extraído
 * para que las tres queden atadas a la MISMA función — mismo remedio que
 * `usesSetsDiff`/`isUnplayedThirdPlace`.
 */
describe('groupPhaseMatches', () => {
  const A1 = pair('a1', 'a2')
  const A2 = pair('a3', 'a4')

  it('se queda con los partidos de GRUPO y descarta los de la llave', () => {
    const grupo = match('GRUPO', true)
    const semi = playedMatch('SEMI', 1, A1, A2, 'A')
    const final = playedMatch('FINAL', 1, A1, A2, 'A')
    expect(groupPhaseMatches([grupo, semi, final])).toEqual([grupo])
  })

  it('un round robin, todo GRUPO, pasa entero — no es un no-op accidental', () => {
    const matches = [match('GRUPO', true), match('GRUPO', false, 2)]
    expect(groupPhaseMatches(matches)).toEqual(matches)
  })

  it('sin ningún partido de grupo, devuelve vacío', () => {
    const semi = playedMatch('SEMI', 1, A1, A2, 'A')
    expect(groupPhaseMatches([semi])).toEqual([])
  })
})

/**
 * C30 (verify-report-pr21, #4004) / decisión #4005 expresada en código: el
 * empate es legal SÓLO en GRUPO, sin importar `allowsDraw`. Tabla de verdad
 * completa — las cuatro celdas — porque esta línea es la única función pura
 * de `core/` que contesta la pregunta, y hasta ahora ningún test la nombraba
 * (cobertura sólo indirecta vía `saveResult`/`closeMatchday` en `*.db.test.ts`).
 * La celda que importa es `('SEMI', true)`: si alguien la cambia a un `||` o
 * le agrega `TERCER_PUESTO` "porque casi es un partido de grupo", ésta es la
 * que tiene que caer.
 */
describe('drawIsLegal', () => {
  it('GRUPO + allowsDraw=true → legal', () => {
    expect(drawIsLegal('GRUPO', true)).toBe(true)
  })

  it('GRUPO + allowsDraw=false → ilegal (la disciplina no admite empates)', () => {
    expect(drawIsLegal('GRUPO', false)).toBe(false)
  })

  it('SEMI + allowsDraw=true → ilegal (la celda de la decisión #4005: la fase manda, no la disciplina)', () => {
    expect(drawIsLegal('SEMI', true)).toBe(false)
  })

  it('SEMI + allowsDraw=false → ilegal', () => {
    expect(drawIsLegal('SEMI', false)).toBe(false)
  })
})

describe('groupSides', () => {
  // Hallazgo de diseño (C1.3, el design PUNTO 7 no nombraba este helper):
  // `generatePairs` (`db/matchday.ts`) necesita repartir los lados en grupos
  // ANTES de llamar `buildFixture` una vez por grupo. La regla es snake/
  // serpentina, no un corte secuencial (1,2,3,4 | 5,6,7,8) — con eso el
  // grupo 0 se quedaría con los 4 mejores seeds y el reparto no sería justo.
  it('reparte 8 lados en 2 grupos por seed, en zigzag (snake), no en cortes secuenciales', () => {
    const seeds = Array.from({ length: 8 }, (_unused, index) => single(`s${index + 1}`))

    const groups = groupSides(seeds, 2)

    // seed1→G0, seed2→G1, seed3→G1 (vuelta), seed4→G0, seed5→G0, seed6→G1,
    // seed7→G1 (vuelta), seed8→G0. Un corte secuencial daría [1,2,3,4]/[5,6,7,8]
    // — distinto a esto, así que el test no pasa con esa implementación más simple.
    expect(groups).toEqual([
      [seeds[0], seeds[3], seeds[4], seeds[7]],
      [seeds[1], seeds[2], seeds[5], seeds[6]],
    ])
  })

  it('es genérico: reparte cualquier tipo de item, no sólo Side', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f']
    expect(groupSides(items, 3)).toEqual([
      ['a', 'f'],
      ['b', 'e'],
      ['c', 'd'],
    ])
  })

  it('tira con menos de 1 grupo', () => {
    expect(() => groupSides([single('a')], 0)).toThrow(/0/)
  })
})

describe('suggestFormat', () => {
  it('8 presentes de a dos (4 lados) sugiere round robin', () => {
    expect(suggestFormat(8, 2, defaultMaxMatches(2))).toEqual({ kind: 'ROUND_ROBIN' })
  })

  it('8 presentes de a uno (8 lados) sugiere 2 grupos de 4 + semis + final (REQ-D8-1, GIVEN literal)', () => {
    const format = suggestFormat(8, 1, defaultMaxMatches(1))
    expect(format).toEqual({ kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 })
    if (format.kind !== 'GROUPS_KNOCKOUT') throw new Error('unreachable')
    expect(8 / format.groups).toBe(4) // "2 grupos DE 4"
  })

  /*
   * S91 (verify-report-pre-contract #4026): `suggestFormat` tomaba
   * `groupFormats.at(-1)` para quedarse con "el de más grupos", confiando en
   * que `offerableFormats` itera `KNOCKOUT_GROUP_COUNTS` de menos a más --
   * cierto sólo porque la constante ESTÁ escrita `[1, 2, 4]`, nada la ata a
   * seguir así. Mutarla acá adentro, correr `suggestFormat` con la
   * constante desordenada, y restaurarla en el `finally` -- mismo patrón de
   * "mutar y revertir" que el resto de esta ronda usa contra SQL.
   */
  it('no depende del ORDEN de KNOCKOUT_GROUP_COUNTS: desordenada a [1,4,2], sigue sugiriendo el máximo de grupos', () => {
    const mutable = KNOCKOUT_GROUP_COUNTS as unknown as number[]
    const original = [...mutable]
    mutable.length = 0
    mutable.push(1, 4, 2)
    try {
      expect(suggestFormat(12, 1, defaultMaxMatches(1))).toEqual({ kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 })
    } finally {
      mutable.length = 0
      mutable.push(...original)
    }
  })

  it('12 lados de a uno: grupos + llave completa dan 19 partidos, no 66 (razón de W32, decisión #3863)', () => {
    const format = suggestFormat(12, 1, defaultMaxMatches(1))
    expect(format).toEqual({ kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 })
    if (format.kind !== 'GROUPS_KNOCKOUT') throw new Error('unreachable')

    // 4 grupos de 3 lados, round robin dentro de cada uno: C(3,2)=3 partidos
    // por grupo. `groupSides` (el helper que reparte lados en grupos) es de
    // la Rebanada C1, todavía no existe — acá el reparto es manual, sólo
    // para probar la aritmética.
    const sidesPerGroup = 12 / format.groups
    const groupStageMatches = format.groups * ((sidesPerGroup * (sidesPerGroup - 1)) / 2)
    expect(groupStageMatches).toBe(12)

    const groups = Array.from({ length: format.groups }, (_group, groupIndex) =>
      Array.from({ length: sidesPerGroup }, (_seed, seedIndex) =>
        standing(single(`g${groupIndex}-${seedIndex}`), seedIndex + 1),
      ),
    )

    const cuartos = knockoutMatchups(groups, format.qualifiersPerGroup)
    expect(cuartos).toHaveLength(4) // faseForCount(4) === 'CUARTOS'
    const cuartosPlayed = cuartos.map(([sideA, sideB]) => playedMatch('CUARTOS', 1, sideA, sideB, 'A'))

    const semisNext = nextRoundMatchups(cuartosPlayed)
    expect(semisNext).toHaveLength(2) // faseForCount(2) === 'SEMI'
    const semisPlayed = semisNext.map(([sideA, sideB]) => playedMatch('SEMI', 1, sideA, sideB, 'A'))

    const finalNext = nextRoundMatchups(semisPlayed)
    expect(finalNext).toHaveLength(1) // faseForCount(1) === 'FINAL'

    const knockoutMatches = cuartos.length + semisNext.length + finalNext.length // 4 + 2 + 1 = 7
    const total = groupStageMatches + knockoutMatches

    // 12 (grupos) + 7 (llave, sin contar un eventual partido de tercer
    // puesto opcional) = 19. Con el partido de tercer puesto serían 20 — de
    // cualquier forma, el "~19" de la decisión #3863 se confirma con
    // funciones REALES, lejísimos de los 66 del round robin puro que
    // motivó W32.
    expect(total).toBe(19)
  })
})

/**
 * Vive acá y no en cada guard porque comparar una unión discriminada es
 * precisamente donde una de dos copias se equivoca (ver JSDoc de
 * `formatoOfrecible` en `core/knockout.ts`).
 */
describe('formatoOfrecible', () => {
  it('4 grupos no está ofrecible para 8 lados: el menú real es 2 grupos, no 4', () => {
    expect(
      formatoOfrecible({ kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 }, 8, defaultMaxMatches(1)),
    ).toBe(false)
  })
})

describe('matchCountForFormat', () => {
  /**
   * El número real de partidos, no la fórmula de round robin hardcodeada
   * (W72, verify-report-pr21 #4004): el armado la seguía usando incluso
   * DESPUÉS de elegir grupos. `groups` no siempre reparte los lados en
   * partes iguales —el reparto en zigzag de `groupSides` deja algunos grupos
   * con uno más que otros—, así que la cuenta de grupo no es
   * `groups * C(sides/groups, 2)` a secas: hay que sumar el round robin de
   * CADA grupo con su tamaño real (piso/techo). Y la llave no es "hasta N":
   * con `qualifiersPerGroup` fijo en 2, el tamaño del cuadro
   * (`groups * qualifiersPerGroup`) determina la cuenta exacta —incluido el
   * tercer puesto, que `matchupsAfterKnockout` (db/matchday.ts) genera
   * SIEMPRE junto con la final en cuanto hay semifinal (decisión #3979), la
   * juegue alguien o no.
   */
  it('ROUND_ROBIN: el todos contra todos de siempre, C(sides,2)', () => {
    expect(matchCountForFormat({ kind: 'ROUND_ROBIN' }, 8)).toBe(28)
  })

  it('GROUPS_KNOCKOUT, 8 lados en 2 grupos de 4: 12 de grupo + 4 de llave (semis+final+tercero) = 16, no 28', () => {
    const format: MatchdayFormat = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    expect(matchCountForFormat(format, 8)).toBe(16)
  })

  it('GROUPS_KNOCKOUT, 12 lados en 4 grupos de 3: 12 de grupo + 8 de llave (cuartos+semis+final+tercero) = 20, no 66', () => {
    const format: MatchdayFormat = { kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 }
    expect(matchCountForFormat(format, 12)).toBe(20)
  })

  it('GROUPS_KNOCKOUT con un reparto DESPAREJO (9 lados en 2 grupos: uno de 5 y uno de 4) suma cada grupo con su tamaño real', () => {
    const format: MatchdayFormat = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    // C(5,2) + C(4,2) = 10 + 6 = 16 de grupo, + 4 de llave = 20.
    expect(matchCountForFormat(format, 9)).toBe(20)
  })
})

/**
 * W75 (verify-report-pr21 #4004): el selector ofrecía "aceptar o rechazar
 * la sugerencia" — un solo botón de grupos, el sugerido o el guardado. El
 * spec pide "el admin elige OTRO formato", así que acá se decide de verdad
 * cuáles son "otro formato" válido para ofrecer.
 *
 * Decisión de Stefano (`decisions/formatos-ofrecidos-en-el-armado`): además
 * de "todos contra todos" (siempre), se ofrece cada `GROUPS_KNOCKOUT` de
 * `groups ∈ {2, 4}` donde CADA grupo tenga 3 lados o más
 * (`floor(sides/groups) >= 3`). Dos razones, no una:
 *
 * 1. `groups = 1` queda afuera SIEMPRE, sin excepción: un grupo + llave es
 *    el mismo round robin de siempre más un partido extra
 *    (`matchCountForFormat` de 1 grupo = `combinations(sides) + 1`) — nunca
 *    ahorra nada, y `suggestFormat` tampoco lo propone jamás.
 * 2. Un grupo de 2 lados con `qualifiersPerGroup = 2` tiene tasa de
 *    eliminación CERO: pasan los dos, el grupo no decide nada. No es una
 *    regla estética, es aritmética.
 */
describe('offerableFormats', () => {
  it('4 lados: sólo round robin — 2 grupos daría grupos de 2, eliminación cero', () => {
    expect(offerableFormats(4, defaultMaxMatches(1))).toEqual([{ kind: 'ROUND_ROBIN' }])
  })

  it('6 lados: round robin + 2 grupos (grupos de 3, la aritmética alcanza)', () => {
    expect(offerableFormats(6, defaultMaxMatches(1))).toEqual([
      { kind: 'ROUND_ROBIN' },
      { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 },
    ])
  })

  // Estos dos afirman QUÉ CANTIDADES DE GRUPO son estructuralmente ofrecibles,
  // que es la regla #4014 y no depende del techo de partidos. Antes comparaban
  // la lista ENTERA y por eso los rompía `MAX_MATCHES`: con 8 y 12 lados el
  // round robin son 28 y 66 partidos y ya no se ofrece. Afirmar los grupos
  // deja el test midiendo su propia regla y no la de al lado.
  const gruposDe = (sides: number): number[] =>
    offerableFormats(sides, defaultMaxMatches(1))
      .filter((format) => format.kind === 'GROUPS_KNOCKOUT')
      .map((format) => format.groups)

  it('8 lados: 2 grupos, NUNCA 4 — 4 grupos de 8 lados da grupos de 2, eliminación cero', () => {
    expect(gruposDe(8)).toEqual([2])
  })

  it('12 lados: 2 y 4 grupos (de 3, el mínimo que decide algo)', () => {
    expect(gruposDe(12)).toEqual([2, 4])
  })

  it('9 lados NUNCA ofrece 4 grupos: el grupo más chico da 2, eliminación cero', () => {
    expect(gruposDe(9)).toEqual([2])
  })

  it('nunca ofrece "1 grupo + llave": siempre es el round robin de siempre más un partido', () => {
    for (const sides of [4, 6, 8, 12]) {
      const formats = offerableFormats(sides, defaultMaxMatches(1))
      expect(formats.some((format) => format.kind === 'GROUPS_KNOCKOUT' && format.groups === 1)).toBe(false)
    }
  })
})

/**
 * W77 (verify-report-pr21-cierre, #4016) / decisión #4022: `suggestFormat`
 * proponía 4 grupos con `sides > 8` y `offerableFormats` sólo los ofrece con
 * `sides >= 12` (grupos de 3 o más) — entre 9 y 11 lados la app sugería un
 * formato que el selector no ofrecía, y ningún test las cruzaba para
 * notarlo. Éste las cruza para TODO el rango real: `sides` 4 a 12 (las dos
 * funciones sólo miran `sides`, así que sweepearlo con `sideSize=1` alcanza
 * sin necesitar más de un `sideSize` — `sides === headcount` ahí).
 */
describe('suggestFormat × offerableFormats: lo sugerido nunca contradice lo ofrecido (W77, decisión #4022)', () => {
  it.each([4, 5, 6, 7, 8, 9, 10, 11, 12])('con %i lados, lo sugerido está entre lo ofrecido', (sides) => {
    const suggested = suggestFormat(sides, 1, defaultMaxMatches(1))
    const offered = offerableFormats(sides, defaultMaxMatches(1))
    expect(offered).toContainEqual(suggested)
  })
})

describe('el techo de una fecha se mide en PARTIDOS y es de CADA disciplina', () => {
  // El número lo dio la medición, no la intuición. Round robin, en partidos:
  //   de a dos:  4 lados=6 · 5=10 · 6=15   ← 15 es el PEOR caso de pádel
  //   de a uno:  8 lados=28 · 9=36 · 10=45 · 11=55 · 12=66
  // Un solo número global no puede decir que 15 partidos de pádel y 36 de FIFA
  // son la misma tarde: uno dura media hora y el otro diez minutos. Por eso el
  // techo vive en `config.maxMatches` de cada disciplina, con un default por
  // `sideSize` para las configs que se guardaron antes de que esto existiera.
  const PADEL = defaultMaxMatches(2) // 15
  const SINGLES = defaultMaxMatches(1) // 36

  it('respeta el techo que se le pasa, sea cual sea', () => {
    for (const maxMatches of [PADEL, SINGLES, 20]) {
      for (const sides of [6, 8, 10, 12]) {
        const menu = offerableFormats(sides, maxMatches)
        // Puede devolver UNO por encima del techo cuando ninguno lo cumple
        // (la salida de abajo), pero nunca dos.
        const porEncima = menu.filter((f) => matchCountForFormat(f, sides) > maxMatches)
        expect(porEncima.length, `${sides} lados con techo ${maxMatches}`).toBeLessThanOrEqual(1)
        if (menu.length > 1) expect(porEncima).toEqual([])
      }
    }
  })

  it('de a uno, 12 lados ya no ofrecen todos contra todos: eran 66 partidos', () => {
    expect(offerableFormats(12, SINGLES)).not.toContainEqual({ kind: 'ROUND_ROBIN' })
  })

  it('de a uno, 10 lados tampoco: eran 45', () => {
    expect(offerableFormats(10, SINGLES)).not.toContainEqual({ kind: 'ROUND_ROBIN' })
  })

  it('de a uno, 8 y 9 lados SIGUEN ofreciéndolo (28 y 36) — es lo que la app arma hoy', () => {
    expect(offerableFormats(8, SINGLES)).toContainEqual({ kind: 'ROUND_ROBIN' })
    expect(offerableFormats(9, SINGLES)).toContainEqual({ kind: 'ROUND_ROBIN' })
  })

  it('pádel no cambia: su peor caso (6 lados, 15 partidos) sigue entero', () => {
    expect(offerableFormats(6, PADEL)).toContainEqual({ kind: 'ROUND_ROBIN' })
  })

  it('un techo propio más bajo recorta el menú de ESA disciplina y de ninguna otra', () => {
    expect(offerableFormats(6, 12)).not.toContainEqual({ kind: 'ROUND_ROBIN' }) // 15 > 12
    expect(offerableFormats(6, PADEL)).toContainEqual({ kind: 'ROUND_ROBIN' }) // 15 <= 15
  })

  // La red de este cambio: filtrar puede dejar a alguien SIN ninguna opción, y
  // un menú vacío es una fecha que no se puede armar y nadie sabe por qué.
  //
  // El rango ahora lo pone el DEPORTE, no un techo: arranca en
  // `minSquadFor(sideSize)` (docs/tipos-de-torneo.md §3.3) y llega a 24 —el
  // doble del viejo límite de 12— para seguir barriendo un rango amplio sin
  // depender de un número que docs/plan-piso-y-techo-del-plantel.md Task 3
  // borró.
  it('con los defaults, el menú nunca queda vacío en todo el rango legal', () => {
    for (const sideSize of [1, 2] as const) {
      for (let jugadores = minSquadFor(sideSize); jugadores <= 24; jugadores++) {
        const sides = Math.floor(jugadores / sideSize)
        const menu = offerableFormats(sides, defaultMaxMatches(sideSize))
        expect(menu.length, `${sideSize}v${sideSize} con ${jugadores}`).toBeGreaterThan(0)
      }
    }
  })

  it('y con un techo puesto a mano que nada cumple, devuelve el más barato en vez de nada', () => {
    const menu = offerableFormats(12, 1)
    expect(menu).toHaveLength(1)
    expect(matchCountForFormat(menu[0]!, 12)).toBe(20) // 4 grupos, el más barato de los tres
  })
})

/** `AUTO` (docs/torneos-deportes.md §7): mientras se arma, la fecha se juega a lo que `suggestFormat` diría. */
describe('resolveFormato', () => {
  const AUTO: MatchdayFormatSetting = { kind: 'AUTO' }

  it('AUTO con 8 de a uno es 2 grupos + llave', () => {
    expect(resolveFormato(AUTO, 8, 1, 36)).toEqual({ kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 })
  })

  it('AUTO con 8 en pareja (4 lados) es todos contra todos', () => {
    expect(resolveFormato(AUTO, 8, 2, 15)).toEqual({ kind: 'ROUND_ROBIN' })
  })

  it('un formato concreto vuelve tal cual, la misma referencia', () => {
    const groups: MatchdayFormat = { kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 }
    expect(resolveFormato(groups, 8, 1, 36)).toBe(groups)
  })

  const casos = [1, 2].flatMap((sideSize) =>
    Array.from({ length: 23 }, (_, index) => [index + 2, sideSize as SideSize] as const),
  )
  it.each(casos)('AUTO con %i presentes de a %i siempre resuelve a un formato ofrecible', (headcount, sideSize) => {
    const techo = defaultMaxMatches(sideSize)
    const sides = Math.floor(headcount / sideSize)
    expect(formatoOfrecible(resolveFormato(AUTO, headcount, sideSize, techo), sides, techo)).toBe(true)
  })
})

describe('una fecha por ranking (bowling, S4) no arma partidos', () => {
  it('no promete partidos y no está en el menú del armado', () => {
    expect(matchCountForFormat({ kind: 'RANKING' }, 8)).toBe(0)
    expect(formatoOfrecible({ kind: 'RANKING' }, 8, 66)).toBe(false)
    expect(offerableFormats(8, 66).some((format) => format.kind === 'RANKING')).toBe(false)
  })

  it('resolveFormato la deja tal cual: no es AUTO', () => {
    expect(resolveFormato({ kind: 'RANKING' }, 8, 1, 66)).toEqual({ kind: 'RANKING' })
  })
})

describe('una fecha por equipos (equipos.md) es un solo partido', () => {
  it('promete un partido y no está en el menú del armado', () => {
    expect(matchCountForFormat({ kind: 'TEAMS' }, 10)).toBe(1)
    expect(formatoOfrecible({ kind: 'TEAMS' }, 10, 66)).toBe(false)
    expect(resolveFormato({ kind: 'TEAMS' }, 10, 1, 66)).toEqual({ kind: 'TEAMS' })
  })
})

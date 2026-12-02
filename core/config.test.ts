import { describe, it, expect } from 'vitest'
import { disciplineProfile, validateConfig, defaultConfig, effectiveMatchFormat, fichaSeed } from './config'
import { minSquadFor } from './constants'
import { SPORTS, SPORT_IDS, type Modality } from './sports'
import type { SeasonConfig, SideSize } from './types'

const valid: SeasonConfig = {
  squadSize: 12,
  matchFormat: { setsToWin: 1, gamesPerSet: 4, tieBreak: true, openScore: false },
  points: [10, 7, 5, 3, 2, 1],
  regularMatchdays: 10,
  countBestOf: 8,
  tiebreakSnapshotEvery: 3,
}

describe('validateConfig', () => {
  it('accepts a valid config', () => {
    expect(validateConfig(valid, 2)).toEqual([])
  })

  it('rejects an odd squad size when the side is a pair', () => {
    const errors = validateConfig({ ...valid, squadSize: 11, points: [10, 7, 5, 3, 2] }, 2)
    expect(errors).toContain('El plantel tiene que ser un número par.')
  })

  // REQ-D2-2/REQ-D5-2: la paridad es una regla DE LA PAREJA, no del
  // plantel. Con sideSize=1 cada presente es su propio lado — no hay nada
  // que emparejar, así que un plantel impar es perfectamente jugable.
  //
  // El GIVEN del spec usa "7 presentes" como ejemplo, pero acá se usa 9. Ya
  // no es por el piso: `minSquadFor(1) = 2` (piso-y-techo-del-plantel, tarea
  // 1), así que un 7 con sideSize=1 no tropieza con nada. 9 se mantiene sólo
  // por ser un impar cualquiera por encima del piso, aislando nada más que la
  // paridad.
  it('accepts an odd squad size when the side is a single (REQ-D2-2)', () => {
    const errors = validateConfig({ ...valid, squadSize: 9, points: [10, 7, 5, 3] }, 1)
    expect(errors).not.toContain('El plantel tiene que ser un número par.')
  })

  // El piso dejó de ser el plano de 8 y pasó a ser `minSquadFor(2) = 4`
  // (docs/tipos-de-torneo.md §3.3): el plano de 8 era una regla de 2v2
  // aplicada a todo, y esa misma regla prohibía 6 permitiendo 10 -incoherente
  // consigo misma. Con el piso derivado, 6 pasa; el rechazo ahora lo prueba
  // 2, que sigue por debajo de las 4 personas que hacen falta para que exista
  // un partido de parejas.
  it('rejects a squad below the derived floor', () => {
    const errors = validateConfig({ ...valid, squadSize: 2, points: [10, 6] }, 2)
    expect(errors).toContain('El plantel tiene que ser de 4 jugadores o más.')
  })

  it('accepts a squad that the old flat floor would have rejected', () => {
    const errors = validateConfig({ ...valid, squadSize: 6, points: [10, 6, 3] }, 2)
    expect(errors).not.toContain('El plantel tiene que ser de 8 jugadores o más.')
  })

  // docs/plan-piso-y-techo-del-plantel.md Task 3: el techo plano de 12 se
  // borró porque no cuidaba nada que otra cosa no cuidara mejor. 14 —el
  // primer valor que el techo viejo rechazaba— ahora pasa; si alguien lo
  // revive, esto se pone rojo.
  it('accepts a squad above the old flat ceiling', () => {
    const errors = validateConfig({ ...valid, squadSize: 14, points: [10, 7, 5, 3, 2, 1, 0] }, 2)
    expect(errors).toEqual([])
  })

  it('rejects a points list that does not match the pair count', () => {
    const errors = validateConfig({ ...valid, points: [10, 7, 5, 3] }, 2)
    expect(errors).toContain('Con un plantel de 12 hacen falta 6 valores de puntos, no 4.')
  })

  // ExpectedPoints dividía siempre por 2, así
  // que un 1v1 de 10 pedía la MITAD de los valores que necesita — y
  // rechazaba los 10 que un plantel de 10 lados-de-uno sí necesita.
  it('expects one value per side, not always per pair', () => {
    const cfg = { ...valid, squadSize: 10 }
    const tenValues = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
    expect(validateConfig({ ...cfg, points: tenValues }, 1)).toEqual([])
    const errors = validateConfig({ ...cfg, points: [10, 7, 5, 3, 2] }, 1)
    expect(errors).toContain('Con un plantel de 10 hacen falta 10 valores de puntos, no 5.')
  })

  const ORDER = 'Los puntos tienen que ir de mayor a menor. El único que se puede repetir es el 0.'

  it('rejects a repeated value that pays', () => {
    const errors = validateConfig({ ...valid, points: [10, 7, 7, 3, 2, 1] }, 2)
    expect(errors).toContain(ORDER)
  })

  // El último puede no sumar nada: es una decisión del torneo, no una regla del
  // formato. Lo que no puede es ser negativo.
  it('accepts a zero as the last value', () => {
    expect(validateConfig({ ...valid, points: [10, 7, 5, 3, 1, 0] }, 2)).toEqual([])
  })

  it('rejects a negative in the points list', () => {
    const errors = validateConfig({ ...valid, points: [10, 7, 5, 3, 1, -1] }, 2)
    expect(errors).toContain('Los puntos no pueden ser negativos.')
  })

  // Este test decía lo contrario: prohibía dos ceros por "repetidos". Con un
  // plantel de 12 son 6 valores, así que "sólo puntúan los primeros cuatro" NO
  // se podía escribir — bajar el quinto a 0 obligaba al sexto a ser negativo.
  // Repetir un valor que PAGA sigue prohibido; el 0 no paga.
  it('accepts as many trailing zeros as the tournament wants', () => {
    expect(validateConfig({ ...valid, points: [10, 6, 3, 1, 0, 0] }, 2)).toEqual([])
    expect(validateConfig({ ...valid, points: [10, 0, 0, 0, 0, 0] }, 2)).toEqual([])
  })

  it('rejects a zero with something after it', () => {
    const errors = validateConfig({ ...valid, points: [10, 7, 5, 0, 2, 1] }, 2)
    expect(errors).toContain(ORDER)
  })

  // Sin esto, [0,0,0,0,0,0] pasaría: es de mayor a menor y no tiene negativos.
  // Una temporada donde ganar no suma no produce tabla.
  it('rejects a list where winning pays nothing', () => {
    const errors = validateConfig({ ...valid, points: [0, 0, 0, 0, 0, 0] }, 2)
    expect(errors).toContain('Ganar tiene que sumar: el primer puesto no puede quedar en 0.')
  })

  it('rejects countBestOf above regularMatchdays', () => {
    const errors = validateConfig({ ...valid, countBestOf: 12 }, 2)
    expect(errors).toContain('No pueden contar 12 fechas si el torneo tiene 10.')
  })

  it('rejects a tournament with fewer than one matchday', () => {
    const errors = validateConfig({ ...valid, regularMatchdays: 0 }, 2)
    expect(errors).toContain('El torneo tiene que tener al menos 1 fecha.')
  })

  it('rejects a countBestOf below one', () => {
    const errors = validateConfig({ ...valid, countBestOf: 0 }, 2)
    expect(errors).toContain('Tiene que contar al menos 1 fecha por jugador.')
  })

  it('rejects a match format with zero sets to win', () => {
    const errors = validateConfig(
      {
        ...valid,
        matchFormat: { ...valid.matchFormat, setsToWin: 0 },
      },
      2,
    )
    expect(errors).toContain(
      'Los sets para ganar un partido tienen que ser al menos 1: con 0, ningún partido podría terminar.',
    )
  })

  it('rejects a match format with zero games per set', () => {
    const errors = validateConfig(
      {
        ...valid,
        matchFormat: { ...valid.matchFormat, gamesPerSet: 0 },
      },
      2,
    )
    expect(errors).toContain(
      'Los games por set tienen que ser al menos 1: con 0, la página de reglas describiría un set que no existe.',
    )
  })

  it('rejects a tiebreak interval below one', () => {
    const errors = validateConfig({ ...valid, tiebreakSnapshotEvery: 0 }, 2)
    expect(errors).toContain('El orden de desempate se tiene que refrescar cada 1 fecha o más.')
  })

  // Los cinco pisos de "al menos 1" (maxMatches, gamesPerSet, regularMatchdays,
  // countBestOf, tiebreakSnapshotEvery) sólo se probaban en 0 (inválido) y en
  // un valor mayor (válido) — nunca en el propio 1, el valor límite.
  it('accepts each "at least 1" floor at its boundary value of exactly 1', () => {
    expect(validateConfig({ ...valid, maxMatches: 1 }, 2)).toEqual([])
    expect(validateConfig({ ...valid, matchFormat: { ...valid.matchFormat, gamesPerSet: 1 } }, 2)).toEqual([])
    expect(validateConfig({ ...valid, countBestOf: 1 }, 2)).toEqual([])
    expect(validateConfig({ ...valid, regularMatchdays: 1, countBestOf: 1 }, 2)).toEqual([])
    expect(validateConfig({ ...valid, tiebreakSnapshotEvery: 1 }, 2)).toEqual([])
  })

  // Un torneo donde cuentan TODAS las fechas es una config legítima: el piso
  // es que no puede pedirse más fechas de las que hay, no que sobre alguna.
  it('accepts countBestOf equal to regularMatchdays', () => {
    expect(validateConfig({ ...valid, regularMatchdays: 10, countBestOf: 10 }, 2)).toEqual([])
  })

  it('reports every problem at once, not just the first', () => {
    const errors = validateConfig({ ...valid, squadSize: 7, countBestOf: 99 }, 2)
    expect(errors).toContain('El plantel tiene que ser un número par.')
    expect(errors).toContain('No pueden contar 99 fechas si el torneo tiene 10.')
  })
})

describe('defaultConfig', () => {
  it('builds a valid config for any allowed squad size', () => {
    for (const size of [8, 10, 12]) {
      expect(validateConfig(defaultConfig(size), 2)).toEqual([])
    }
  })

  it('gives the winner ten points regardless of squad size', () => {
    expect(defaultConfig(8).points[0]).toBe(10)
    expect(defaultConfig(12).points[0]).toBe(10)
  })

  // PairCount dividía siempre por 2 — 4 lados
  // de a uno necesitan la misma tabla que 4 parejas (8 jugadores), no la
  // tabla vacía que le tocaba por casualidad.
  it('divides by the real side size, not always by 2', () => {
    expect(defaultConfig(4, 1).points).toEqual(defaultConfig(8, 2).points)
  })
})

// ── PR20 rebanada D1 — `validateConfig` entiende el marcador abierto ─────────
//
// Con `openScore: true` no hay set ni número objetivo, así que `setsToWin` y
// `gamesPerSet` no los lee NADIE (ver `db/validate.ts`). Exigir que sean
// válidos sería rechazar una config de FIFA por dos valores muertos.
//
// OJO: este `describe` NO es lo que habilita el `0-0`. Lo que lo hacía
// imposible era `setError` exigiendo `winner === gamesPerSet`; eso se corta en
// `db/validate.ts`. Acá sólo se deja de pedir coherencia a un número que nadie
// mira.
describe('validateConfig con openScore', () => {
  const dead = { setsToWin: 0, gamesPerSet: 0, tieBreak: false }

  it('ignora setsToWin y gamesPerSet cuando el marcador es abierto', () => {
    expect(
      validateConfig({ ...valid, matchFormat: { ...dead, openScore: true } }, 2),
    ).toEqual([])
  })

  it('y los sigue exigiendo, palabra por palabra, cuando no lo es (REQ-NR-1)', () => {
    const errors = validateConfig({ ...valid, matchFormat: { ...dead, openScore: false } }, 2)
    expect(errors).toContain(
      'Los sets para ganar un partido tienen que ser al menos 1: con 0, ningún partido podría terminar.',
    )
    expect(errors).toContain(
      'Los games por set tienen que ser al menos 1: con 0, la página de reglas describiría un set que no existe.',
    )
  })

  // El default es el pádel de siempre. Si esto se da vuelta, una temporada
  // nueva nace con marcador abierto sin que nadie lo haya pedido.
  it('defaultConfig nace con el marcador cerrado', () => {
    expect(defaultConfig(8).matchFormat.openScore).toBe(false)
  })

  // El resto de la config NO se afloja: `openScore` habla del marcador, no de
  // los puntos ni del plantel.
  it('no afloja nada más de la config', () => {
    const errors = validateConfig(
      { ...valid, points: [], matchFormat: { ...dead, openScore: true } },
      2,
    )
    expect(errors.length).toBeGreaterThan(0)
  })
})

// ── PR20 rebanada D2 — el perfil de una disciplina al NACER ──────────────────
//
// Hasta acá `openScore` existía en el modelo y NADA podía escribirlo: los dos
// caminos que crean una disciplina (el wizard de `/torneos/nuevo` y el
// "+ Agregar disciplina" de Ajustes) armaban su config con `defaultConfig`, que
// nace en pádel. Una liga de FIFA nacía siendo pádel con otro nombre.
//
// Vive en `core/` y no en cada pantalla por lo mismo que `pointsErrors`: dos
// copias de una regla son una regla y media. `allows_draw` además se fija AL
// CREAR y no se puede editar después (`0015_disciplines.sql:70` no lo incluye
// en el grant de UPDATE), así que una disciplina que nace mal nace mal para
// siempre.
describe('disciplineProfile', () => {
  it('una disciplina de FIFA nace con marcador de goles y con empates', () => {
    const profile = disciplineProfile('FIFA', valid)
    expect(profile.config.matchFormat.openScore).toBe(true)
    expect(profile.allowsDraw).toBe(true)
  })

  it('y una de pádel nace exactamente como hoy, sin tocar nada', () => {
    const profile = disciplineProfile('PADEL', valid)
    expect(profile.config).toEqual(valid)
    expect(profile.allowsDraw).toBe(false)
  })

  it('no pisa el resto de la config: sólo cambia la forma del marcador', () => {
    const profile = disciplineProfile('FIFA', valid)
    expect(profile.config.points).toEqual(valid.points)
    expect(profile.config.squadSize).toBe(valid.squadSize)
    expect(profile.config.matchFormat.setsToWin).toBe(valid.matchFormat.setsToWin)
  })

  it('la config que devuelve es válida: una liga de FIFA se puede crear de verdad', () => {
    expect(validateConfig(disciplineProfile('FIFA', valid).config, 2)).toEqual([])
  })
})

// ── El lado de UNO ya tiene tabla de puntos (decisión #3963) ─────────────────
//
// `DEFAULT_POINTS` sólo tenía 4, 5 y 6 lados —pensadas para parejas—, así que
// `defaultConfig(8, 1)` devolvía `points: []` y `validateConfig` lo rechazaba
// con "Con un plantel de 8 hacen falta 8 valores de puntos, no 0.". Era el
// primero de los tres bloqueos del 1v1, y el único que era decisión de
// producto.
//
// Stefano eligió la curva de pádel de 6 lados TAL CUAL, con ceros abajo: sólo
// puntúan los primeros seis puestos. Con 12 en cancha, la mitad de la fecha se
// va sin sumar — aceptado explícitamente.
describe('DEFAULT_POINTS con lados de uno', () => {
  it('un plantel de 8 de a uno son 8 lados y ahora tiene sus 8 valores', () => {
    expect(defaultConfig(8, 1).points).toEqual([10, 7, 5, 3, 2, 1, 0, 0])
  })

  it('los primeros seis son EXACTAMENTE la curva de pádel de 6 lados', () => {
    // No es "parecida": es la misma lista. Si alguien toca una, las dos tienen
    // que moverse juntas o el mismo puesto paga distinto según la disciplina.
    const padel = defaultConfig(12, 2).points
    for (const squadSize of [8, 9, 10, 11, 12]) {
      expect(defaultConfig(squadSize, 1).points.slice(0, 6)).toEqual(padel)
    }
  })

  it('cada plantel de a uno recibe exactamente un valor por lado', () => {
    for (const squadSize of [8, 9, 10, 11, 12]) {
      expect(defaultConfig(squadSize, 1).points).toHaveLength(squadSize)
    }
  })

  it('y `validateConfig` ya no las rechaza', () => {
    for (const squadSize of [8, 9, 10, 11, 12]) {
      expect(validateConfig(defaultConfig(squadSize, 1), 1)).toEqual([])
    }
  })

  it('del 7° puesto para abajo no suma nadie', () => {
    expect(defaultConfig(12, 1).points.slice(6)).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('el pádel no se movió: sigue mirando 4, 5 y 6 lados', () => {
    expect(defaultConfig(8, 2).points).toEqual([10, 6, 3, 1])
    expect(defaultConfig(10, 2).points).toEqual([10, 7, 5, 3, 1])
    expect(defaultConfig(12, 2).points).toEqual([10, 7, 5, 3, 2, 1])
  })
})

// ── El piso derivado hace alcanzables 2 y 3 lados, y ahí faltaba semilla ────
//
// Antes del piso derivado, `sideCount` nunca bajaba de 4 (el plano de 8 con
// parejas), así que `DEFAULT_POINTS` no tenía las claves 2 y 3 y
// `defaultConfig` devolvía `points: []` (core/config.ts:75) — eso hacía
// fallar `pointsCountError` apenas alguien armaba el plantel más chico que el
// piso nuevo permite. Son la cabeza de la curva de 4 puesta a dedo ([10, 6,
// 3, 1]): una semilla, no una regla — el creador la edita puesto por puesto
// en el wizard (wizard.tsx:311-325) y en ajustes (formato.tsx:103-113), y lo
// único que tiene que respetar es `pointsErrors`.
describe('DEFAULT_POINTS cubre el piso nuevo (2 y 3 lados)', () => {
  it('dos lados, de a uno o en pareja, ya no devuelven la curva vacía', () => {
    expect(defaultConfig(2, 1).points).toEqual([10, 6])
    expect(defaultConfig(4, 2).points).toEqual([10, 6])
  })

  it('tres lados, de a uno o en pareja, tampoco', () => {
    expect(defaultConfig(3, 1).points).toEqual([10, 6, 3])
    expect(defaultConfig(6, 2).points).toEqual([10, 6, 3])
  })

  // El caso que motiva todo el plan: dos amigos arman un torneo de FIFA sin
  // inventar seis jugadores de relleno.
  it('un dúo de FIFA (2 jugadores, lados de a uno) produce una config válida', () => {
    expect(validateConfig(defaultConfig(2, 1), 1)).toEqual([])
  })
})

// ── Fix round 1 (Task 3): el techo de plantel tapaba un segundo agujero ────
//
// `DEFAULT_POINTS` no tiene entrada para `sideCount = 7` ni para ninguno por
// encima de 12 — nunca la tuvo, porque antes de este plan un plantel que
// diera esos `sideCount` era irrepresentable (el techo de 12 lo prohibía).
// Sin ese techo, 14 jugadores en pareja (7 lados) y 13 o 14 de a uno (13 o 14
// lados) SÍ son configs legales, y `defaultConfig` devolvía `points: []` para
// las tres — inservible, porque los dos editores de puntos de la pantalla
// (`wizard.tsx`, `ajustes/formato.tsx`) sólo tienen un stepper por valor YA
// existente, ninguno para agregar uno. `defaultConfig` ahora cae a
// `onlyTopSix(sideCount)` para cualquier `sideCount` sin semilla —la MISMA
// fórmula que ya usan las claves 8-12— así que nunca vuelve a devolver `[]`.
describe('DEFAULT_POINTS sin semilla ya no da una curva vacía (fix round 1, Task 3)', () => {
  it('14 jugadores en pareja (7 lados, sin semilla) traen una curva de 7 valores, config válida', () => {
    const config = defaultConfig(14, 2)
    expect(config.points).toHaveLength(7)
    expect(config.points).toEqual([10, 7, 5, 3, 2, 1, 0])
    expect(validateConfig(config, 2)).toEqual([])
  })

  it('13 jugadores de a uno (13 lados, arriba de la última semilla) también', () => {
    const config = defaultConfig(13, 1)
    expect(config.points).toHaveLength(13)
    expect(validateConfig(config, 1)).toEqual([])
  })

  it('14 de a uno (14 lados) también', () => {
    const config = defaultConfig(14, 1)
    expect(config.points).toHaveLength(14)
    expect(validateConfig(config, 1)).toEqual([])
  })
})

describe('maxMatches — el techo de partidos de la disciplina', () => {
  it('sin la clave la config es válida: rige el default de su sideSize', () => {
    expect(validateConfig(defaultConfig(8), 2)).toEqual([])
  })

  it('acepta un techo propio', () => {
    expect(validateConfig({ ...defaultConfig(8), maxMatches: 20 }, 2)).toEqual([])
  })

  it('rechaza 0: dejaría a la disciplina sin ningún formato que lo cumpla', () => {
    expect(validateConfig({ ...defaultConfig(8), maxMatches: 0 }, 2)).toContain(
      'El máximo de partidos por fecha tiene que ser 1 o más.',
    )
  })

  it('rechaza un decimal', () => {
    expect(validateConfig({ ...defaultConfig(8), maxMatches: 6.5 }, 2)).toContain(
      'El máximo de partidos por fecha tiene que ser un número entero.',
    )
  })
})

describe('fichaSeed', () => {
  it('Pádel rotan es la config de hoy con el set real (S6), más la primera fecha por nivel', () => {
    const { firstFecha, ...rest } = fichaSeed('PADEL', 8, 'ROTAN').config
    const hoy = disciplineProfile('PADEL', defaultConfig(8, 2)).config
    expect(rest).toEqual({ ...hoy, matchFormat: { ...hoy.matchFormat, ventaja: true } })
    expect(firstFecha).toBe('NIVEL')
  })

  it('FIFA individual y rotan son la config de hoy; individual se sortea', () => {
    const { firstFecha, ...individual } = fichaSeed('FIFA', 8, 'INDIVIDUAL').config
    expect(individual).toEqual(disciplineProfile('FIFA', defaultConfig(8, 1)).config)
    expect(firstFecha).toBe('SORTEO')

    const { firstFecha: rotanFirst, ...rotan } = fichaSeed('FIFA', 8, 'ROTAN').config
    expect(rotan).toEqual(disciplineProfile('FIFA', defaultConfig(8, 2)).config)
    expect(rotanFirst).toBe('NIVEL')
  })

  it('Ping pong individual juega el formato de ping pong y paga la curva de seis', () => {
    const { matchFormat, points } = fichaSeed('PING_PONG', 6, 'INDIVIDUAL').config
    expect(matchFormat).toEqual(SPORTS.PING_PONG.format)
    expect(points).toEqual([10, 7, 5, 3, 2, 1])
  })

  it('toda modalidad que ofrece una ficha da una config válida con su forma, de plantel mínimo a 24', () => {
    const shapes: Record<Modality, { pairSize: SideSize; fixedTeams: boolean }> = {
      INDIVIDUAL: { pairSize: 1, fixedTeams: false },
      FIJAS: { pairSize: 2, fixedTeams: true },
      ROTAN: { pairSize: 2, fixedTeams: false },
    }
    for (const kind of SPORT_IDS) {
      const ficha = SPORTS[kind].ficha
      if (ficha === null) continue
      for (const { id: modality } of ficha.modalities) {
        const { pairSize } = shapes[modality]
        for (let squad = minSquadFor(pairSize); squad <= 24; squad += 1) {
          if (pairSize === 2 && squad % 2 !== 0) continue
          const seed = fichaSeed(kind, squad, modality)
          expect(validateConfig(seed.config, seed.pairSize)).toEqual([])
          expect(seed.pairSize).toBe(pairSize)
          expect(seed.fixedTeams).toBe(shapes[modality].fixedTeams)
          if (modality === 'INDIVIDUAL') expect(seed.hasMasters).toBe(false)
          // Bowling (S4) nace por ranking: sus fechas no tienen partidos que armar.
          // Fútbol y básquet (equipos.md) nacen por equipos.
          expect(seed.formatoDefault).toEqual(
            kind === 'BOWLING'
              ? { kind: 'RANKING' }
              : kind === 'FUTBOL' || kind === 'BASQUET'
                ? { kind: 'TEAMS' }
                : { kind: 'AUTO' },
          )
          expect(seed.allowsDraw).toBe(SPORTS[kind].allowsDraw)
        }
      }
    }
  })

  it('fútbol y básquet siembran una disciplina por equipos: de a uno, sin Masters, con su empate', () => {
    const futbol = fichaSeed('FUTBOL', 10, 'INDIVIDUAL')
    expect(futbol).toMatchObject({
      pairSize: 1,
      fixedTeams: false,
      allowsDraw: true,
      hasMasters: false,
      formatoDefault: { kind: 'TEAMS' },
    })
    expect(futbol.config).toMatchObject({ squadSize: 10, regularMatchdays: 10, countBestOf: 8, firstFecha: 'SORTEO' })
    expect(futbol.config.matchFormat.openScore).toBe(true)
    expect(validateConfig(futbol.config, 1)).toEqual([])
    expect(fichaSeed('BASQUET', 10, 'INDIVIDUAL')).toMatchObject({ allowsDraw: false, formatoDefault: { kind: 'TEAMS' } })
    expect(() => fichaSeed('FUTBOL', 10, 'ROTAN')).toThrow()
  })

  it('el formato sembrado no comparte el objeto del registro', () => {
    const { matchFormat } = fichaSeed('PING_PONG', 6, 'INDIVIDUAL').config
    expect(matchFormat).not.toBe(SPORTS.PING_PONG.format)
  })

  it('Masters por defecto sólo con parejas y sólo si la ficha los pide', () => {
    expect(fichaSeed('PADEL', 8, 'ROTAN').hasMasters).toBe(true)
    expect(fichaSeed('FIFA', 8, 'ROTAN').hasMasters).toBe(false)
    expect(fichaSeed('PING_PONG', 8, 'INDIVIDUAL').hasMasters).toBe(false)
  })

  it('tira si la ficha no ofrece esa modalidad', () => {
    expect(() => fichaSeed('FUTBOL', 8, 'FIJAS')).toThrow()
    expect(() => fichaSeed('PADEL', 8, 'INDIVIDUAL')).toThrow()
  })
})

describe('validateConfig con la primera fecha', () => {
  const ERROR = 'La primera fecha tiene que ser por nivel o al azar.'

  it('rechaza una primera fecha que no es ni por nivel ni al azar', () => {
    const errors = validateConfig({ ...defaultConfig(8), firstFecha: 'X' as never }, 2)
    expect(errors).toContain(ERROR)
  })

  it('acepta las dos válidas y también que falte', () => {
    expect(validateConfig({ ...defaultConfig(8), firstFecha: 'NIVEL' }, 2)).not.toContain(ERROR)
    expect(validateConfig({ ...defaultConfig(8), firstFecha: 'SORTEO' }, 2)).not.toContain(ERROR)
    expect(validateConfig(defaultConfig(8), 2)).not.toContain(ERROR)
  })
})

// Fecha por equipos (odd/tasks/equipos.md, T1): ganar, empatar y perder viven en la config.
describe('validateConfig con los puntos por equipos', () => {
  const ERROR = 'Ganar tiene que pagar al menos lo que empatar, y empatar al menos lo que perder.'

  it('acepta que falten (rige 3/1/0) y unos válidos', () => {
    expect(validateConfig(defaultConfig(10, 1), 1)).toEqual([])
    expect(validateConfig({ ...defaultConfig(10, 1), teamPoints: { win: 2, draw: 1, loss: 0 } }, 1)).toEqual([])
  })

  it('rechaza un orden al revés o un negativo', () => {
    expect(validateConfig({ ...defaultConfig(10, 1), teamPoints: { win: 1, draw: 3, loss: 0 } }, 1)).toContain(ERROR)
    expect(validateConfig({ ...defaultConfig(10, 1), teamPoints: { win: 3, draw: 1, loss: -1 } }, 1)).toContain(
      'Los puntos por ganar, empatar y perder tienen que ser enteros de 0 para arriba.',
    )
  })
})

/** docs/torneos-deportes.md §7: la ÚNICA regla de "a cuánto se juega esta fecha". */
describe('effectiveMatchFormat', () => {
  const PADEL = SPORTS.PADEL.format

  it('sin formato propio, la fecha se juega al del deporte en el torneo', () => {
    expect(effectiveMatchFormat(PADEL, null)).toBe(PADEL)
  })

  // La base es el formato GUARDADO del torneo, no el del registro: un torneo armado con la regla de
  // antes la conserva aunque pádel ya juegue el set real (odd/tasks/mas-deportes.md, S6).
  it('con formato propio, pisa sets y games y deja el resto del torneo (la ventaja incluida)', () => {
    const deAntes = { setsToWin: 1, gamesPerSet: 4, tieBreak: true, openScore: false }
    expect(effectiveMatchFormat(deAntes, { setsToWin: 2, gamesPerSet: 6 })).toEqual({
      setsToWin: 2,
      gamesPerSet: 6,
      tieBreak: true,
      openScore: false,
    })
    expect(effectiveMatchFormat({ ...deAntes, ventaja: true }, { setsToWin: 2, gamesPerSet: 6 })).toEqual({
      setsToWin: 2,
      gamesPerSet: 6,
      tieBreak: true,
      openScore: false,
      ventaja: true,
    })
  })
})

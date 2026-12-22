import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFixture, defaultConfig, type DisciplineId, type MatchdayFormat, type Side } from '@/core'
import type { DisciplineHeader, MatchdaySummary, MatchWithId } from '@/db/read'
import type { PairingContext } from '@/db/matchday'

/**
 * `FechaDetailPage` entera, RENDERIZADA — no un componente suelto. Es el
 * mismo techo que `cableado-de-formato.unit.test.ts` ya usa para
 * `ReglasPage`/`AjustesPage`: server component `async`, llamado directo,
 * `@/db/read` (y acá también `@/db/season`, `@/db/server`) mockeados con
 * `vi.mock`+`importOriginal`+spread, factoría con `vi.hoisted`.
 *
 * Por qué la página entera y no `Llave`/`SelectorDeFormato` sueltos (#3957,
 * la regla de las seis veces): D2 le da su primer consumidor de producción a
 * tres cosas — `advancePhase`, el grant `update(formato)`, `suggestFormat` —
 * y el cableado de un componente suelto NO ve si `page.tsx` le pasa el
 * argumento equivocado. Acá se pincha ESO: qué llega, no que el componente
 * exista.
 *
 * Lo que NO cubre: la interacción. Esta suite renderiza, no clickea — no hay
 * runner E2E en este repo. Ver el reporte de esta rebanada para el detalle
 * de qué queda sin cubrir por esa razón.
 */

const D1 = 'd1' as DisciplineId

const escena = vi.hoisted(() => ({
  status: 'OPEN' as 'DRAFT' | 'OPEN' | 'CLOSED',
  formato: { kind: 'ROUND_ROBIN' } as MatchdayFormat,
  matches: [] as MatchWithId[],
  sides: [] as Side[],
  isAdmin: true,
  // S93/S94 (verify-report-pre-contract #4026): `discipline.pairSize` nacía
  // hardcodeado en `1` acá abajo -- para el armado de PÁDEL (sideSize=2)
  // hace falta poder tocarlo por test, mismo patrón que `status`/`formato`.
  pairSize: 1 as 1 | 2,
  // El techo de partidos de la disciplina. `undefined` = sin la clave en el
  // jsonb, o sea el default de su `sideSize` — que es como están las dos
  // configs vivas de producción.
  maxMatches: undefined as number | undefined,
  // Vacío salvo en los tests que necesitan `frozenTableRows` reordenando de
  // verdad (W70, verify-report-pr21 #4004): con el Map vacío de siempre
  // ninguna fila tiene puesto congelado, así que `tableRows` es LITERALMENTE
  // `standings` sin tocar y `orderMoved` da `false` siempre — la pie de la
  // llave (`bracketOrderNote`) nunca se podría ejercitar contra eso.
  frozenPoints: new Map<string, { position: number; points: number }>(),
  // S83 (verify-report-pr21 #4004): lo que `pairingContextFor` (`@/db/matchday`)
  // devolvería HOY — page.tsx lo usa para la vista previa del reparto en
  // grupos de una fecha DRAFT. `buildSides`/`groupSides` NO se mockean: corren
  // de verdad sobre este `input`, así que el reparto que el test ve es el
  // mismo algoritmo que `generatePairs` usaría al confirmar.
  pairingContext: {
    input: {
      present: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'],
      points: new Map(),
      snapshot: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'],
      defenders: null,
      defendersAlreadyRepeated: false,
      previousPairs: [],
      guestIds: [],
      fixedPairs: [],
    },
    pairSize: 1,
  } as unknown as PairingContext,
  // Cuántos SQUAD entra el plantel de prueba, y qué invitados sueltos ya
  // tiene la fecha (Important 4 del fix wave piso-y-techo, tooManyToPair/
  // canDraw): por default 8 y ninguno, igual que el fixture de siempre --
  // sólo el test que arma un plantel de 12 con un invitado ya sentado los
  // toca.
  squadCount: 8,
  guestEntries: [] as { id: string; displayName: string; seedPosition: number }[],
  // `disciplines.fixed_teams`: no viaja en `DisciplineHeader`, el armado lo pide con `disciplineConfig`.
  fixedTeams: false,
  // Historia cerrada por número de fecha (`closedHistory`): vacía salvo en los tests de defensores.
  histories: {} as Record<number, unknown>,
  number: 1,
  // Bowling (S4): quién vino y los pinos cargados de una fecha por ranking.
  attendances: new Map<string, 'PLAYING' | 'ABSENT'>(),
  scores: new Map<string, number>(),
  playersCanScore: false,
  // `matchdays.signup_cap` (convocatorias): `null` es a mano, con número es por link.
  signupCap: null as number | null,
  // El asiento de quien mira (`myEntryId`): `null` es nadie del plantel.
  me: null as string | null,
  // Fútbol por equipos (odd/tasks/equipos.md): los equipos armados y los goles.
  teams: { A: [] as string[], B: [] as string[] },
  teamScore: null as { A: number; B: number } | null,
  playerGoals: new Map<string, number>(),
  playerGoalsReads: 0,
}))

vi.mock('@/db/discipline', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/discipline')>()
  return {
    ...real,
    disciplineConfig: async () => ({ fixedTeams: escena.fixedTeams }),
  }
})

vi.mock('@/db/matchday', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/matchday')>()
  return {
    ...real,
    pairingContextFor: async () => escena.pairingContext,
  }
})

// `notFound()` de Next tira un error especial que el router atrapa; acá se
// espía para poder afirmar QUE SE LLAMÓ, que es lo que distingue un 404 propio
// de un error boundary con mensaje.
vi.mock('next/navigation', async (importOriginal) => {
  const real = await importOriginal<typeof import('next/navigation')>()
  return { ...real, notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }
})

vi.mock('@/db/server', () => ({
  serverClient: async () => ({}),
}))

vi.mock('@/db/season', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/season')>()
  return {
    ...real,
    awardsBefore: async () => new Map(),
    closedHistory: async (_supabase: unknown, _disciplineId: unknown, number: number) =>
      escena.histories[number] ?? null,
    frozenPointsOf: async () => escena.frozenPoints,
  }
})

vi.mock('@/db/read', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/read')>()
  // Función y no un const por el mismo motivo que `discipline()` de abajo:
  // `escena.maxMatches` se toca por test y tiene que leerse cuando corre.
  const config = () => ({
    ...defaultConfig(8, 1),
    matchFormat: { ...defaultConfig(8, 1).matchFormat, openScore: true },
    ...(escena.maxMatches === undefined ? {} : { maxMatches: escena.maxMatches }),
  })
  // Función, no un literal fijado al importar el mock: `escena.pairSize` se
  // toca por test (S93/S94, verify-report-pre-contract #4026), así que
  // `sideSize` tiene que leerse en el momento en que `seasonHeader` corre.
  function discipline(): DisciplineHeader {
    return {
      id: D1,
      kind: 'FIFA',
      config: config(),
      weight: 1,
      pairSize: escena.pairSize,
      hasMasters: false,
      allowsDraw: true,
      // §2.5: esta pantalla (Fechas) lee `matchdays.formato`, no
      // `disciplines.formato_default` -- el default de columna alcanza
      // para que el fixture tipe.
      formatoDefault: { kind: 'ROUND_ROBIN' },
    }
  }
  // Función, no un `const`, por lo mismo que `discipline()`/`config()`:
  // `escena.squadCount`/`guestEntries` se tocan por test (Important 4, fix
  // wave piso-y-techo) para armar un plantel de 12 con un invitado suelto ya
  // sentado, y tienen que leerse cuando `entriesOf` corre, no al importar.
  const entries = () => [
    ...Array.from({ length: escena.squadCount }, (_, index) => ({
      id: `e${index + 1}`,
      displayName: `Jugador ${index + 1}`,
      kind: 'SQUAD' as const,
      seedPosition: index,
      playerId: null,
      matchdayId: null,
    })),
    // `matchdayId: 'm1'` fijo: es el único id que `matchdaySummary()` da acá
    // abajo, así que un invitado de OTRA fecha nunca hace falta en este mock.
    ...escena.guestEntries.map((guest) => ({
      ...guest,
      kind: 'GUEST' as const,
      playerId: null,
      matchdayId: 'm1',
    })),
  ]

  function matchdaySummary(): MatchdaySummary {
    return {
      id: 'm1',
      number: escena.number,
      kind: 'REGULAR',
      status: escena.status,
      playedOn: '2026-03-05',
      disciplineId: D1,
      allowsDraw: false,
      formato: escena.formato,
      matchFormat: null,
      signupCap: escena.signupCap,
    }
  }

  return {
    ...real,
    seasonHeader: async () => ({
      id: 's1',
      name: 'Torneo de prueba',
      status: 'ACTIVE',
      regularMatchdays: 10,
      isAdmin: escena.isAdmin,
      playersCanScore: escena.playersCanScore,
      inviteToken: 'token',
      disciplines: [discipline()],
    }),
    seasonMatchdaysOf: async () => [matchdaySummary()],
    entriesOf: async () => entries(),
    attendancesOf: async () => escena.attendances,
    matchdayScoresOf: async () => escena.scores,
    seasonInviteToken: async () => 'tok',
    // Quién mira: por default nadie del plantel, así ninguna fila sale marcada como "vos".
    myEntryId: async () => escena.me,
    pairLocksOf: async () => [],
    matchdayTeamsOf: async () => escena.teams,
    matchdayTeamScoreOf: async () => escena.teamScore,
    matchdayPlayerGoalsOf: async () => {
      escena.playerGoalsReads++
      return escena.playerGoals
    },
    matchdayDetail: async () => ({
      matchday: matchdaySummary(),
      sides: escena.sides,
      matches: escena.matches,
      guestIds: [],
    }),
  }
})

function side(n: number): Side {
  return { size: 1, a: `e${n}` }
}

const ALL_SIDES = [1, 2, 3, 4, 5, 6, 7, 8].map(side)

function playedMatch(fase: MatchWithId['fase'], grupo: number, round: number, a: number, b: number): MatchWithId {
  return { id: `${fase}-${grupo}-${round}-${a}-${b}`, round, fase, grupo, sideA: side(a), sideB: side(b), sets: [{ gamesA: 3, gamesB: 1 }] }
}

function unplayedMatch(fase: MatchWithId['fase'], grupo: number, round: number, a: number, b: number): MatchWithId {
  return { id: `${fase}-${grupo}-${round}-${a}-${b}`, round, fase, grupo, sideA: side(a), sideB: side(b), sets: [] }
}

async function render(n = '1'): Promise<string> {
  const { default: FechaDetailPage } = await import('./page')
  return renderToStaticMarkup(
    await FechaDetailPage({ params: Promise.resolve({ id: 's1', disciplina: 'fifa', n }) }),
  )
}

describe('una fecha que no existe da 404, no un error boundary', () => {
  /**
   * Las DOS rutas de esta pantalla fallaban distinto: un slug de disciplina
   * desconocido llamaba `notFound()` (REQ-NR-5, 404 propio) y un NÚMERO de
   * fecha inexistente tiraba `EdgeError`, que cae en el error boundary. Misma
   * pantalla, misma clase de URL inválida, dos respuestas.
   */
  it('con un número de fecha que no existe llama notFound()', async () => {
    const { notFound } = await import('next/navigation')

    await expect(render('999')).rejects.toThrow('NEXT_NOT_FOUND')
    expect(notFound).toHaveBeenCalled()
  })
})

describe('el techo de partidos de la disciplina llega hasta el menú de formatos', () => {
  /**
   * Ese cableado —`page.tsx` → `Armado` → `matchdayShape` →
   * `SelectorDeFormato`— no lo cubría NADA: los unit probaban
   * `offerableFormats`, los db probaban el guard, y entre las dos puntas el
   * valor no viajaba, así que la pantalla ofrecía el techo por default y
   * `generatePairs` rechazaba después lo que la pantalla había ofrecido.
   * Lo encontró el navegador; vive acá porque acá es más barato.
   *
   * 8 presentes de a uno son 8 lados = 28 partidos de todos contra todos.
   */
  it('con un techo propio de 20, los 28 de todos contra todos no se ofrecen', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.maxMatches = 20

    const html = await render()

    expect(/<button[^>]*>Todos contra todos<\/button>/.test(html)).toBe(false)
    expect(html).toContain('2 grupos + llave') // 16 partidos, ése sí entra
  })

  it('no-regresión: sin techo propio rige el default de a uno (36) y sí se ofrece', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.maxMatches = undefined

    const html = await render()

    expect(/<button[^>]*>Todos contra todos<\/button>/.test(html)).toBe(true)
  })
})

describe('la fecha GROUPS_KNOCKOUT en juego — fase y llave (REQ-D8-1, decisión #3979)', () => {
  it('con la fase de grupos sin terminar: cuenta la fase y los grupos, sin botón de cerrar fase', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [unplayedMatch('GRUPO', 1, 1, 1, 2), unplayedMatch('GRUPO', 2, 1, 5, 6)]

    const html = await render()

    // La fase la dicen los títulos de sus secciones; "Fase actual: …" la repetía (S8d, T17).
    expect(html).not.toContain('Fase actual')
    expect(html).toContain('Grupo 1')
    expect(html).toContain('Grupo 2')
    expect(html).not.toContain('>Cerrar fase<')
  })

  it('con la fase de grupos completa: el botón "Cerrar fase" aparece', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [playedMatch('GRUPO', 1, 1, 1, 2), playedMatch('GRUPO', 2, 1, 5, 6)]

    const html = await render()

    expect(html).toContain('>Cerrar fase<')
  })

  /**
   * `advancePhase` tira "La llave ya llegó a la final" (db/matchday.ts) —
   * el botón se apaga ANTES de que el admin pueda pedir eso. Y el guard de
   * las decisiones #3979/#3988 se ve acá: con el tercer puesto SIN jugar,
   * "Cerrar fecha" tiene que estar HABILITADO igual — el fix de
   * `remainingMatches` es lo que hace que esto no quede roto.
   */
  it('con la final jugada: no ofrece "Cerrar fase", y "Cerrar la fecha" no queda trabado por el tercer puesto sin jugar', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('FINAL', 1, 1, 1, 5),
      unplayedMatch('TERCER_PUESTO', 1, 1, 2, 6),
    ]

    const html = await render()

    expect(html).not.toContain('>Cerrar fase<')
    // El rediseño dice "Cerrar la fecha", como el prototipo, y la razón va arriba del botón.
    const boton = /<button[^>]*>Cerrar la fecha<\/button>/.exec(html)?.[0] ?? ''
    expect(boton).not.toBe('')
    expect(boton).not.toContain('disabled')
    expect(html).not.toContain('Falta 1 partido')
  })
})

describe('la fecha GROUPS_KNOCKOUT abierta — la tabla filtra por fase (W71, design #3801 "Restricción de pureza")', () => {
  /**
   * Dos lados del MISMO grupo (1 y 2), empatados en puntos y diferencia de
   * juegos SOLO si se cuenta la llave — el mano a mano de GRUPO dice 1, el
   * de la FINAL dice 2 (lo contrario). `headToHead` (core/standings.ts)
   * devuelve el PRIMER partido que encuentra que los conecta, así que el
   * partido de la FINAL va PRIMERO en el array a propósito: sin filtrar por
   * fase, `computeStandings` lo encuentra antes que el de grupo y el 2
   * termina arriba del 1 — exactamente el riesgo que el design (#3801,
   * PUNTO 6) advierte: "el headToHead de dos lados del mismo grupo puede
   * quedar decidido por una semifinal [o cualquier partido de la llave]".
   */
  it('el mano a mano del grupo decide, no un partido de la llave entre los mismos dos lados', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = [1, 2, 3, 4].map(side)
    escena.matches = [
      playedMatch('FINAL', 1, 1, 2, 1), // side2 le gana a side1 — CONTRADICE el de grupo
      playedMatch('GRUPO', 1, 1, 1, 2), // side1 le gana a side2 — el resultado real del grupo
      playedMatch('GRUPO', 1, 1, 1, 3),
      playedMatch('GRUPO', 1, 1, 1, 4),
      playedMatch('GRUPO', 1, 1, 2, 3),
      playedMatch('GRUPO', 1, 1, 2, 4),
      playedMatch('GRUPO', 1, 1, 3, 4),
    ]

    const html = await render()

    // `Llave` (arriba) también nombra a los dos lados en la fila del partido
    // de GRUPO, así que buscar en la página entera encontraría "Jugador 1"
    // antes de tiempo sin decir nada del ORDEN de la tabla. Recortar desde
    // el título de la tabla aísla la sección que sí importa acá.
    const tabla = html.slice(html.indexOf('Tabla de la fecha'))
    expect(tabla.indexOf('Jugador 1')).toBeLessThan(tabla.indexOf('Jugador 2'))
  })
})

describe('la fecha GROUPS_KNOCKOUT abierta — la tabla del día separa por grupo (S82, verify-report-pr21 #4004)', () => {
  /**
   * 8 lados en 2 grupos de 4 (1-4 en el grupo 1, 5-8 en el grupo 2, dato de
   * los propios `match.grupo` — no depende de `groupSides`, que es cosa de
   * S83). Antes del fix, "Tabla de la fecha" era UNA tabla con las 8 filas
   * mezcladas: la pregunta del admin ("¿quién clasifica de MI grupo?") no
   * tenía respuesta. El test recorta desde "Tabla de la fecha" para no
   * confundirse con los "Grupo 1"/"Grupo 2" que `Llave` ya dibuja arriba.
   */
  it('dibuja una tabla por grupo, y cada lado aparece SÓLO en la suya', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = [1, 2, 3, 4, 5, 6, 7, 8].map(side)
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 1, 3, 4),
      playedMatch('GRUPO', 1, 2, 1, 3),
      playedMatch('GRUPO', 1, 2, 2, 4),
      playedMatch('GRUPO', 1, 3, 1, 4),
      playedMatch('GRUPO', 1, 3, 2, 3),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 1, 7, 8),
      playedMatch('GRUPO', 2, 2, 5, 7),
      playedMatch('GRUPO', 2, 2, 6, 8),
      playedMatch('GRUPO', 2, 3, 5, 8),
      playedMatch('GRUPO', 2, 3, 6, 7),
    ]

    const html = await render()

    const inicio = html.indexOf('Tabla de la fecha')
    expect(inicio).toBeGreaterThan(-1)
    const tabla = html.slice(inicio)
    const g1 = tabla.indexOf('Grupo 1')
    const g2 = tabla.indexOf('Grupo 2')
    expect(g1).toBeGreaterThan(-1)
    expect(g2).toBeGreaterThan(g1)

    const tablaGrupo1 = tabla.slice(g1, g2)
    const tablaGrupo2 = tabla.slice(g2)
    expect(tablaGrupo1).toContain('Jugador 1')
    expect(tablaGrupo1).toContain('Jugador 4')
    expect(tablaGrupo1).not.toContain('Jugador 5')
    expect(tablaGrupo1).not.toContain('Jugador 8')
    expect(tablaGrupo2).toContain('Jugador 5')
    expect(tablaGrupo2).toContain('Jugador 8')
    expect(tablaGrupo2).not.toContain('Jugador 1')
    expect(tablaGrupo2).not.toContain('Jugador 4')
  })
})

describe('la fecha GROUPS_KNOCKOUT abierta — un lado sin partidos de grupo NO desaparece (W82, verify-report-pr21-cierre #4016)', () => {
  /**
   * `formatoAbierto.groups` (2) promete dos grupos, pero `standingsMatches`
   * sólo tiene partidos del grupo 1 — el fixture real de C32 (cambiar el
   * formato después de sortear sin volver a sortear) deja exactamente esta
   * forma: `matchday.formato` dice una cosa, `matches.grupo` dice otra. Antes
   * del fix, `groupedStandings` armaba igual los 2 bloques que `formatoAbierto`
   * pedía, y el lado 5-8 —sin ninguna fila en `groupOfSide`— no entraba en
   * NINGÚN filtro: "GRUPO 2" salía con el título y cero filas, y esos cuatro
   * lados no aparecían en ningún otro lugar de la pantalla.
   *
   * Decisión (W82): en vez de partir con bloques huérfanos, la pantalla NO
   * separa por grupo cuando hay un lado sin partido de grupo — cae a la
   * MISMA tabla única que ya usa CLOSED/ROUND_ROBIN (así nadie desaparece,
   * los ocho lados que sí tienen resultado se ven ahí) — y agrega una nota
   * explícita diciendo por qué esta fecha no se puede partir todavía. Elegida
   * sobre inventar un grupo "sin asignar": la pantalla no puede saber en qué
   * grupo cae el lado que falta (esa es la pregunta que el propio C32 deja
   * sin responder), así que separarlo iría a adivinar.
   */
  it('con un lado sin partidos de grupo, la tabla NO parte en bloques huérfanos: los ocho siguen visibles y hay una nota', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = [1, 2, 3, 4, 5, 6, 7, 8].map(side)
    // Sólo el grupo 1 tiene partidos -- 5, 6, 7, 8 no aparecen en ningún
    // `match.grupo`, exactamente el fixture roto de C32.
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 1, 3, 4),
      playedMatch('GRUPO', 1, 2, 1, 3),
      playedMatch('GRUPO', 1, 2, 2, 4),
      playedMatch('GRUPO', 1, 3, 1, 4),
      playedMatch('GRUPO', 1, 3, 2, 3),
    ]

    const html = await render()

    const inicio = html.indexOf('Tabla de la fecha')
    expect(inicio).toBeGreaterThan(-1)
    const tabla = html.slice(inicio)

    // Nadie desaparece: los ocho lados siguen en la tabla, no sólo los cuatro
    // del grupo 1 con partidos.
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      expect(tabla).toContain(`Jugador ${n}`)
    }
    // No se dibuja un bloque "Grupo 2" vacío -- ni ningún bloque partido: cae
    // a la tabla única.
    expect(tabla).not.toContain('Grupo 1')
    expect(tabla).not.toContain('Grupo 2')
    // Y dice por qué.
    expect(tabla).toContain(
      'El formato cambió después de sortear: esta tabla no se puede partir por grupo todavía. Volvé al armado y sorteá de nuevo.',
    )
  })
})

describe('la fecha GROUPS_KNOCKOUT abierta — el fixture REAL de C32 tampoco desaparece a nadie (W86, verify-report-pre-contract #4026)', () => {
  /**
   * W82 se declaró cerrado con un fixture SINTÉTICO: cuatro lados sin NINGÚN
   * partido de grupo, un estado que C32 nunca produce (mutar el guard viejo
   * hacía caer ese test, pero el bug seguía vivo en pantalla — lección
   * #4025, "mutar prueba que el test fija el código, NO que el código cubra
   * el escenario real"). El fixture REAL de C32 es sortear ROUND_ROBIN
   * (`buildFixture`, la MISMA función que `db/matchday.ts` corre en
   * `roundRobinMatches`) y DESPUÉS cambiar el formato a grupos sin volver a
   * sortear: los 28 partidos quedan con `fase='GRUPO', grupo=1` (el default
   * de columna que `roundRobinMatches` deja sin tocar, `0039`), así que
   * TODOS los lados SÍ están en `groupOfSide` — el guard viejo
   * (`allSidesGrouped`) daba `true` y partía igual, dibujando "Grupo 2" con
   * encabezado y cero filas (medido en Chromium, verify-report #4026).
   */
  it('con el fixture real de C32 (round robin completo, todo grupo=1), no dibuja un "Grupo 2" vacío', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    // El sorteo REAL: `buildFixture(8)` es exactamente lo que
    // `roundRobinMatches` corre, y cada partido nace fase='GRUPO'/grupo=1
    // (default de columna) porque nadie los re-sorteó tras cambiar el
    // formato — no un fixture inventado a mano.
    escena.matches = buildFixture(8).flatMap((round, roundIndex) =>
      round.map(([a, b]) => playedMatch('GRUPO', 1, roundIndex + 1, a + 1, b + 1)),
    )
    expect(escena.matches).toHaveLength(28)

    const html = await render()

    const inicio = html.indexOf('Tabla de la fecha')
    expect(inicio).toBeGreaterThan(-1)
    const tabla = html.slice(inicio)

    // Nadie desaparece: los ocho lados siguen en la tabla.
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      expect(tabla).toContain(`Jugador ${n}`)
    }
    // No se dibuja "Grupo 2" con encabezado y cero filas -- ni ningún bloque
    // partido: cae a la tabla única.
    expect(tabla).not.toContain('Grupo 1')
    expect(tabla).not.toContain('Grupo 2')
    // Y dice por qué.
    expect(tabla).toContain(
      'El formato cambió después de sortear: esta tabla no se puede partir por grupo todavía. Volvé al armado y sorteá de nuevo.',
    )
  })
})

describe('la fecha GROUPS_KNOCKOUT cerrada — sigue con UNA sola tabla (decisión #3962, no se toca)', () => {
  it('no separa por grupo: el orden cruza los grupos a propósito', async () => {
    escena.status = 'CLOSED'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = [1, 2, 3, 4, 5, 6, 7, 8].map(side)
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 1, 3, 4),
      playedMatch('GRUPO', 1, 2, 1, 3),
      playedMatch('GRUPO', 1, 2, 2, 4),
      playedMatch('GRUPO', 1, 3, 1, 4),
      playedMatch('GRUPO', 1, 3, 2, 3),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 1, 7, 8),
      playedMatch('GRUPO', 2, 2, 5, 7),
      playedMatch('GRUPO', 2, 2, 6, 8),
      playedMatch('GRUPO', 2, 3, 5, 8),
      playedMatch('GRUPO', 2, 3, 6, 7),
      playedMatch('SEMI', 1, 1, 1, 6),
      playedMatch('SEMI', 1, 1, 5, 4),
      playedMatch('FINAL', 1, 1, 1, 5),
      unplayedMatch('TERCER_PUESTO', 1, 1, 6, 4),
    ]

    const html = await render()

    const inicio = html.indexOf('Tabla de la fecha')
    expect(inicio).toBeGreaterThan(-1)
    const tabla = html.slice(inicio)
    // Ni una sección "Grupo N" en la tabla del día CERRADA: el título de arriba
    // ("Tabla de la fecha") no se parte, aunque `Llave` (más arriba en la
    // página, fuera del recorte) siga mostrando "Grupo 1"/"Grupo 2" en su
    // propia sección de partidos.
    expect(tabla).not.toContain('Grupo 1')
    expect(tabla).not.toContain('Grupo 2')
  })
})

describe('la fecha GROUPS_KNOCKOUT cerrada — la línea de relato (decisión #3990)', () => {
  it('cuenta que el tercer puesto se definió por la tabla cuando no se jugó', async () => {
    escena.status = 'CLOSED'
    escena.isAdmin = true
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 2, 3, 4),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 2, 7, 8),
      playedMatch('SEMI', 1, 1, 1, 6),
      playedMatch('SEMI', 1, 1, 5, 2),
      playedMatch('FINAL', 1, 1, 1, 5),
      unplayedMatch('TERCER_PUESTO', 1, 1, 6, 2),
    ]

    const html = await render()

    expect(html).toContain('El tercer puesto se definió por la tabla de grupos: no se jugó el partido.')
  })

  it('no dice nada cuando el tercer puesto se jugó de verdad', async () => {
    escena.status = 'CLOSED'
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('SEMI', 1, 1, 1, 6),
      playedMatch('SEMI', 1, 1, 5, 2),
      playedMatch('FINAL', 1, 1, 1, 5),
      playedMatch('TERCER_PUESTO', 1, 1, 6, 2),
    ]

    const html = await render()

    expect(html).not.toContain('El tercer puesto se definió por la tabla de grupos')
  })
})

describe('la fecha GROUPS_KNOCKOUT cerrada — la llave no se pierde al cerrar (W70, verify-report-pr21 #4004)', () => {
  /**
   * Mismo dataset en los tres tests de esta tanda: 2 grupos de 4, semis
   * cruzadas, side1 campeón (gana grupo, semi y final), side5 finalista,
   * tercer puesto SIN jugar (decisión #3979) entre los dos perdedores de
   * semi (6 y 2).
   */
  function bracketMatches(): MatchWithId[] {
    return [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 2, 3, 4),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 2, 7, 8),
      playedMatch('SEMI', 1, 1, 1, 6),
      playedMatch('SEMI', 1, 1, 5, 2),
      playedMatch('FINAL', 1, 1, 1, 5),
      unplayedMatch('TERCER_PUESTO', 1, 1, 6, 2),
    ]
  }

  /**
   * Los puestos que `knockoutPositions` (core/knockout.ts) arma de verdad para
   * `bracketMatches()`: 1º y 2º de la final (1, 5), 3º/4º de la tabla de
   * grupos porque el tercer puesto no se jugó (6, 2 — perdedores de semi
   * ordenados por su puesto de grupo), y de ahí para abajo la tabla de grupos
   * combinada de los dos grupos (3, 7, 4, 8). Calculado a mano y verificado
   * contra `core/knockout.test.ts`, no inventado para que el test cierre.
   */
  function bracketFrozenPoints(): Map<string, { position: number; points: number }> {
    return new Map([
      ['e1', { position: 1, points: 10 }],
      ['e5', { position: 2, points: 7 }],
      ['e2', { position: 3, points: 5 }],
      ['e6', { position: 4, points: 3 }],
      ['e3', { position: 5, points: 2 }],
      ['e7', { position: 6, points: 1 }],
      ['e4', { position: 7, points: 0 }],
      ['e8', { position: 8, points: 0 }],
    ])
  }

  it('dibuja la llave por fases (Semifinal, Final), no el acordeón de Rondas mezclando todo bajo "Ronda 1"', async () => {
    escena.status = 'CLOSED'
    escena.isAdmin = true
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = bracketMatches()
    escena.frozenPoints = bracketFrozenPoints()

    const html = await render()

    expect(html).toContain('Semifinal')
    expect(html).toContain('Final')
    expect(html).not.toMatch(/>Ronda \d+</)
  })

  it('el PG de la tabla cuenta sólo los partidos de grupo — la misma tabla que decidió los puntos (standingsFromBracket, D1)', async () => {
    escena.status = 'CLOSED'
    escena.isAdmin = true
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = bracketMatches()
    escena.frozenPoints = bracketFrozenPoints()

    const html = await render()

    const tabla = html.slice(html.indexOf('Tabla de la fecha'))
    const fila = /Jugador 1<\/span><span[^>]*>(\d+)<\/span>/.exec(tabla)
    // Side1 ganó 1 partido de GRUPO, 1 de SEMI y la FINAL — 3 en total —, pero
    // `standingsFromBracket` calculó su award con SÓLO el partido de grupo: el
    // PG que se dibuja tiene que decir lo mismo que la tabla que pagó.
    expect(fila?.[1]).toBe('1')
  })

  it('explica el orden cuando el resultado de la llave lo mueve y tiebreakNote se apaga por orderMoved', async () => {
    escena.status = 'CLOSED'
    escena.isAdmin = true
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = bracketMatches()
    escena.frozenPoints = bracketFrozenPoints()

    const html = await render()

    // La disciplina de este archivo es FIFA (`openScore: true`, línea 51): el
    // pie tiene que decir "diferencia de GOL", no "de games" — un `toContain`
    // que sólo mirara el prefijo pasaría igual con "games" hardcodeado.
    expect(html).toContain(
      'El orden sale del resultado de la llave, no sólo de la fase de grupos: por eso puede haber lados con el mismo PG y la misma diferencia de gol en un orden distinto.',
    )
    expect(html).not.toContain('diferencia de games en un orden distinto')
  })
})

describe('no-regresión — una fecha ROUND_ROBIN sigue viendo exactamente lo de siempre (REQ-D7-1)', () => {
  it('sin "Fase actual", con las Rondas de siempre', async () => {
    escena.status = 'OPEN'
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = [1, 2, 3, 4].map(side)
    escena.matches = [
      unplayedMatch('GRUPO', 1, 1, 1, 2),
      unplayedMatch('GRUPO', 1, 1, 3, 4),
      unplayedMatch('GRUPO', 1, 2, 1, 3),
      unplayedMatch('GRUPO', 1, 2, 2, 4),
    ]

    const html = await render()

    expect(html).not.toContain('Fase actual:')
    expect(html).not.toContain('>Cerrar fase<')
    expect(html).toContain('>Ronda 1<')
  })
})

describe('el armado — el selector de formato pasa el `formato` guardado, no un valor fijo', () => {
  /**
   * S84 (verify-report-pr21-cierre #4016): este test seguía decidiendo "cuál
   * botón está marcado" con `bg-accent`, la clase de Tailwind — sin ninguna
   * señal semántica, así que un cambio de estilo (o un lector de pantalla)
   * no tenía forma de confiar en esto. `armado.unit.test.ts` ya había
   * migrado a `aria-checked` (S81) el mismo día que este archivo, gemelo,
   * recibió +305 líneas y se pasó por al lado. `SelectorDeFormato`
   * (`armado.tsx`) ya dibuja `role="radio"` + `aria-checked` por botón desde
   * S81 — acá no cambia una línea de producción, sólo lo que el test mira.
   */
  it('con GROUPS_KNOCKOUT ya elegido, el botón marcado es el de grupos', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = []
    escena.matches = []

    const html = await render()

    const btnGrupos = /<button[^>]*>2 grupos \+ llave<\/button>/.exec(html)?.[0] ?? ''
    const btnTodos = /<button[^>]*>Todos contra todos<\/button>/.exec(html)?.[0] ?? ''
    expect(btnGrupos).toContain('aria-checked="true"')
    expect(btnTodos).toContain('aria-checked="false"')
  })
})

describe('el armado en DRAFT — la nota del reparto coincide con el formato elegido (W80, verify-report-pr21-cierre #4016)', () => {
  /**
   * `drawNote` (`armado.tsx`, dentro de `words(sideSize)`) dependía SÓLO del
   * tamaño del lado y nunca del `formato` — con "4 grupos + llave" elegido,
   * "Cómo quedan los grupos" (S83) dibujaba arriba un reparto en grupos y,
   * dos pantallazos más abajo, la nota seguía prometiendo "todos contra
   * todos": la misma contradicción que W55-W57 (comportamiento y relato
   * dichos por dos caminos que dejaron de estar de acuerdo).
   */
  it('con grupos elegidos, la nota describe grupos + llave, no "todos contra todos"', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    // S94 (verify-report-pre-contract #4026): el fixture tiene que CUBRIR de
    // verdad los 2 grupos que `formato` declara -- `matches = []` (como
    // decía este test antes de S94) ahora es exactamente el estado
    // DIVERGIDO que ese hallazgo agarra, y produciría la nota de drift, no
    // ésta. Grupo 1 = lados 1-4, grupo 2 = lados 5-8: alcanza con cubrir,
    // la partición concreta no importa para esta pregunta.
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 1, 3, 4),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 1, 7, 8),
    ]

    const html = await render()

    expect(html).not.toContain('Juegan todos contra todos, en el orden de la tabla.')
    expect(html).toContain(
      'Juegan por grupos: todos contra todos adentro de cada grupo, y los 2 primeros de cada uno pasan a la llave.',
    )
  })

  it('no-regresión: con "todos contra todos" elegido, la nota sigue siendo la de siempre', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = [1, 2, 3, 4].map(side)
    escena.matches = []

    const html = await render()

    expect(html).toContain('Juegan todos contra todos, en el orden de la tabla.')
  })
})

describe('el armado en DRAFT — la nota no promete grupos sobre un fixture que no se volvió a sortear (S94, verify-report-pre-contract #4026)', () => {
  /**
   * Mismo estado divergido que C32/W86: `changeMatchdayFormat` puede tocar
   * `formato` DESPUÉS de que `generatePairs` ya armó el fixture con el
   * viejo, sin volver a sortear. El fixture REAL (no uno sintético, lección
   * #4025/W86) es sortear ROUND_ROBIN (`buildFixture`, la MISMA función que
   * corre `db/matchday.ts`) y DESPUÉS cambiar el formato a grupos: los 28
   * partidos quedan con `fase='GRUPO', grupo=1` (default de columna, 0039).
   */
  it('con el fixture real de C32 (round robin completo, todo grupo=1), la nota NO promete grupos', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = buildFixture(8).flatMap((round, roundIndex) =>
      round.map(([a, b]) => playedMatch('GRUPO', 1, roundIndex + 1, a + 1, b + 1)),
    )
    expect(escena.matches).toHaveLength(28)

    const html = await render()

    expect(html).not.toContain('Juegan por grupos: todos contra todos adentro de cada grupo')
    expect(html).toContain('El formato cambió después de sortear')
  })

  it('no-regresión: con grupos elegidos y el fixture que sí los cubre, sigue prometiendo grupos', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 1, 3, 4),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 1, 7, 8),
    ]

    const html = await render()

    expect(html).toContain('Juegan por grupos: todos contra todos adentro de cada grupo')
    expect(html).not.toContain('El formato cambió después de sortear')
  })
})

describe('el armado en DRAFT — la nota de pádel no pierde cómo se armaron las parejas al elegir grupos (S93, verify-report-pre-contract #4026)', () => {
  /**
   * W80 REEMPLAZABA `drawNote` entero al elegir grupos: para PÁDEL
   * (sideSize=2) eso se llevaba puesta la única explicación de CÓMO se
   * armaron las parejas de la lista de arriba ("Los defensores quedan
   * fijos..."), que es una pregunta distinta de CÓMO se van a jugar. Las
   * dos tienen que convivir.
   */
  it('con pádel, grupos elegidos y un fixture que los cubre, la nota dice cómo se armaron las parejas Y cómo se juega', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 2
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [
      playedMatch('GRUPO', 1, 1, 1, 2),
      playedMatch('GRUPO', 1, 1, 3, 4),
      playedMatch('GRUPO', 2, 1, 5, 6),
      playedMatch('GRUPO', 2, 1, 7, 8),
    ]

    const html = await render()

    expect(html).toContain(
      'Los defensores quedan fijos. El resto se arma cruzando la tabla: 1° con último, 2° con anteúltimo, y así.',
    )
    expect(html).toContain(
      'Juegan por grupos: todos contra todos adentro de cada grupo, y los 2 primeros de cada uno pasan a la llave.',
    )
  })

  it('con pádel y el fixture real de C32 sin re-sortear, sigue diciendo cómo se armaron las parejas pero no promete grupos', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 2
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = buildFixture(8).flatMap((round, roundIndex) =>
      round.map(([a, b]) => playedMatch('GRUPO', 1, roundIndex + 1, a + 1, b + 1)),
    )

    const html = await render()

    expect(html).toContain(
      'Los defensores quedan fijos. El resto se arma cruzando la tabla: 1° con último, 2° con anteúltimo, y así.',
    )
    expect(html).not.toContain('Juegan por grupos: todos contra todos adentro de cada grupo')
    expect(html).toContain('El formato cambió después de sortear')
  })
})

describe('el armado en DRAFT — vista previa del reparto en grupos (S83, verify-report-pr21 #4004)', () => {
  /**
   * `pairingContextFor` está mockeado (arriba, `escena.pairingContext`) pero
   * `buildSides`/`groupSides` NO — corren de verdad. Con `points` vacío y
   * `snapshot` en el mismo orden que `present` (e1..e8), `orderPool` no
   * reordena nada, así que el reparto de `groupSides` sobre e1..e8 en 2
   * grupos es el de LA SERPENTINA: grupo 1 = e1,e4,e5,e8 · grupo 2 =
   * e2,e3,e6,e7 (calculado a mano trazando `groupSides`, `core/knockout.ts`).
   * Un reparto en TAJADAS (1-4 / 5-8) pondría a e2 y e3 en el grupo 1 — el
   * `not.toContain` de abajo lo distingue.
   */
  it('con "2 grupos + llave" elegido, muestra el reparto en SERPENTINA — no en tajadas', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = []
    escena.matches = []

    const html = await render()

    const inicio = html.indexOf('Cómo quedan los grupos')
    expect(inicio).toBeGreaterThan(-1)
    const preview = html.slice(inicio)
    const g1 = preview.indexOf('Grupo 1')
    const g2 = preview.indexOf('Grupo 2')
    expect(g1).toBeGreaterThan(-1)
    expect(g2).toBeGreaterThan(g1)

    const seccionGrupo1 = preview.slice(g1, g2)
    expect(seccionGrupo1).toContain('Jugador 1')
    expect(seccionGrupo1).toContain('Jugador 4')
    expect(seccionGrupo1).toContain('Jugador 5')
    expect(seccionGrupo1).toContain('Jugador 8')
    expect(seccionGrupo1).not.toContain('Jugador 2')
    expect(seccionGrupo1).not.toContain('Jugador 3')
  })

  it('con "todos contra todos" elegido, no muestra ninguna vista previa de grupos', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = []
    escena.matches = []

    const html = await render()

    expect(html).not.toContain('Cómo quedan los grupos')
  })
})

describe('el armado en DRAFT — el número de asiento no se recorta desde el 10 (S85, verify-report-pr21-cierre #4016)', () => {
  /**
   * `w-4` (16px) más `text-[14px] font-extrabold` mide 18px para "10"/"11" —
   * medido con Chromium real (Archivo 800, ver apply-progress de esta
   * tanda): `scrollWidth 18 > clientWidth 16`. Acá no hay layout real
   * (`renderToStaticMarkup`), así que lo que se pincha es la CLASE — `w-5`
   * (20px) es la que la medición real confirmó sin overflow.
   */
  it('con 10 lados, el décimo asiento usa w-5, no w-4', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = Array.from({ length: 10 }, (_, index) => side(index + 1))
    escena.matches = []

    const html = await render()

    const orden = html.slice(html.indexOf('Orden de la fecha'))
    const decimo = /<span class="[^"]*">10<\/span>/.exec(orden)?.[0] ?? ''
    expect(decimo).toContain('w-5')
    expect(decimo).not.toContain('w-4')
  })
})

describe('el armado en DRAFT — tooManyToPair apaga el botón de sortear (Important 4, fix wave piso-y-techo)', () => {
  /**
   * `armado.unit.test.ts` sólo renderiza `SelectorDeFormato`: `Armado`
   * entero importa `./actions` ('use server') y no se puede montar ahí sin
   * arrastrar `next/headers`. Esta suite sí renderiza `Armado` de verdad,
   * adentro de `FechaDetailPage` — el mismo techo que ya usan los tests de
   * arriba para "10 lados" y el reparto en grupos — así que es acá, y no en
   * `armado.unit.test.ts`, donde el gate de `canDraw` (`armado.tsx:363`)
   * tiene un test que se pone rojo si `!tooManyToPair &&` se borra.
   *
   * 14 confirmados, PARES y sin invitado: `needsLooseGuest` da `false` (ya
   * es par) y `eventualSize` es 14, pasado `MAX_PAIRING_POOL` (12) — el
   * mismo umbral que `armado-state.unit.test.ts` pinea a nivel de
   * `matchdayShape`. Par a propósito y no impar (13, como el ejemplo del
   * finding): con `eventualSize` impar el gate de paridad
   * (`eventualSize % 2 === 0`) YA apaga el botón por su cuenta, y el mutante
   * que borra `!tooManyToPair &&` queda tapado por esa otra razón — el
   * primer intento de este test medía exactamente eso (13, gate de paridad
   * puesto, mutante sobrevivía igual). Con 14 la paridad no interviene:
   * lo único que puede apagar el botón acá es `tooManyToPair`.
   *
   * Lo que `armado-state.unit.test.ts` no puede ver es si el botón real
   * queda deshabilitado: `canDraw` se arma en `Armado` con más señales que
   * sólo `tooManyToPair` (`guestsOutnumberSquad`, `someGuestPartnerAbsent`,
   * `pending`), así que un test que sólo mire `matchdayShape` no prueba que
   * el flag realmente apague el botón.
   */
  it('con 14 confirmados (par, sin invitados), el botón de "Generar parejas" queda disabled', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 2
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = []
    escena.matches = []
    escena.squadCount = 14
    escena.guestEntries = []

    const html = await render()

    const boton = /<button[^>]*>Generar parejas<\/button>/.exec(html)?.[0] ?? ''
    expect(boton).not.toBe('')
    expect(boton).toContain('disabled')
  })
})

describe('el armado en DRAFT — Automático antes de sortear (§7, hallazgo de la Task 4)', () => {
  /**
   * `page.tsx` le pasaba a `Armado` el `AUTO` ya resuelto con los lados
   * SORTEADOS: antes del sorteo son 0 y daba `ROUND_ROBIN`. Con 12 de a uno la
   * pantalla marcaba "Todos contra todos", contaba 66 partidos y no mostraba el
   * reparto, mientras `generatePairs` iba a armar grupos con los presentes.
   * `suggestFormat(12, 1, 36)` es 4 grupos (20 partidos): 2 grupos (34) también
   * entra, y gana el de más grupos.
   */
  it('con 12 de a uno y AUTO guardado: Automático marcado, 4 grupos + llave, 20 partidos y el reparto', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.maxMatches = undefined
    escena.formato = { kind: 'AUTO' } as unknown as MatchdayFormat
    escena.sides = []
    escena.matches = []
    escena.squadCount = 12
    escena.guestEntries = []

    const html = await render()

    const btnAutomatico = /<button[^>]*>Automático/.exec(html)?.[0] ?? ''
    expect(btnAutomatico).toContain('aria-checked="true"')
    expect(html).toContain('4 grupos + llave (vienen 12)')
    expect(html).toContain('20 partidos')
    expect(html).not.toContain('66 partidos')
    expect(html).toContain('Cómo quedan los grupos')
  })
})

describe('la tarjeta del partido: con más de un set cuenta SETS, con uno solo los games (R15)', () => {
  function withSets(round: number, a: number, b: number, sets: [number, number][], fase: MatchWithId['fase'] = 'GRUPO'): MatchWithId {
    return {
      id: `${fase}-${round}-${a}-${b}`,
      round,
      fase,
      grupo: 1,
      sideA: side(a),
      sideB: side(b),
      sets: sets.map(([gamesA, gamesB]) => ({ gamesA, gamesB })),
    }
  }
  /** El puntaje que la tarjeta dibuja al lado del nombre, sólo en la parte de partidos (antes de la tabla). */
  function scoreOf(html: string, name: string): string | undefined {
    return scoresOf(html, name)[0]
  }
  /** Todos los puntajes de un lado, tarjeta por tarjeta, en el orden de la pantalla. */
  function scoresOf(html: string, name: string): string[] {
    const partidos = html.slice(0, html.indexOf('Tabla de la fecha'))
    return [...partidos.matchAll(new RegExp(`${name}</span><span[^>]*>(\\d+|–)</span>`, 'g'))].map((m) => m[1]!)
  }

  it('ping pong 11-0, 9-11, 9-11 dice 1 a 2 (no 29 a 22) y un set de pádel 4-2 sigue diciendo 4 a 2', async () => {
    escena.status = 'OPEN'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = [1, 2, 3, 4].map(side)
    escena.matches = [
      withSets(1, 1, 2, [[11, 0], [9, 11], [9, 11]]),
      withSets(1, 3, 4, [[4, 2]]),
      withSets(2, 1, 3, [[6, 11], [11, 9], [11, 5]]),
      unplayedMatch('GRUPO', 1, 2, 2, 4),
    ]

    const html = (await render()).replaceAll('<!-- -->', '')

    // La ronda 1, completa, ya no se pliega en una fila resumen (S8e: un partido
    // terminado puede hacer falta corregirlo): sus tarjetas se ven como las de la 2.
    expect(scoresOf(html, 'Jugador 1')).toEqual(['1', '2'])
    expect(scoresOf(html, 'Jugador 2')).toEqual(['2'])
    expect(scoresOf(html, 'Jugador 3')).toEqual(['4', '1'])
    expect(scoresOf(html, 'Jugador 4')).toEqual(['2'])
    expect(html).not.toContain('>29<')
  })

  it('en la llave también: sets ganados con más de un set, games con uno', async () => {
    escena.status = 'OPEN'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.matches = [
      withSets(1, 1, 2, [[11, 0], [9, 11], [9, 11]]),
      withSets(1, 3, 4, [[4, 2]]),
    ]

    const html = await render()

    expect(scoreOf(html, 'Jugador 1')).toBe('1')
    expect(scoreOf(html, 'Jugador 2')).toBe('2')
    expect(scoreOf(html, 'Jugador 3')).toBe('4')
    expect(scoreOf(html, 'Jugador 4')).toBe('2')
  })
})

describe('el armado en DRAFT — la paridad sólo apaga el sorteo en parejas (assertMatchdaySize)', () => {
  it('7 confirmados de a uno: "Ordenar jugadores" se puede tocar', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.maxMatches = undefined
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = []
    escena.matches = []
    escena.squadCount = 7
    escena.guestEntries = []

    const html = await render()

    const boton = /<button[^>]*>Ordenar jugadores<\/button>/.exec(html)?.[0] ?? ''
    expect(boton).not.toBe('')
    expect(boton).not.toContain('disabled')
  })

  it('7 en parejas (6 del plantel y un invitado suelto): "Generar parejas" sigue apagado', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 2
    escena.maxMatches = undefined
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = []
    escena.matches = []
    escena.squadCount = 6
    escena.guestEntries = [{ id: 'g1', displayName: 'Invitado 1', seedPosition: 6 }]

    const html = await render()

    const boton = /<button[^>]*>Generar parejas<\/button>/.exec(html)?.[0] ?? ''
    expect(boton).not.toBe('')
    expect(boton).toContain('disabled')
  })
})

describe('el armado en DRAFT — con parejas fijas la nota no promete defensores (I4)', () => {
  it('parejas fijas: "Cada pareja juega junta todo el torneo", no "Los defensores quedan fijos"', async () => {
    escena.status = 'DRAFT'
    escena.isAdmin = true
    escena.pairSize = 2
    escena.maxMatches = undefined
    escena.formato = { kind: 'ROUND_ROBIN' }
    // La nota va debajo de las parejas ya armadas.
    escena.sides = [
      { size: 2, a: 'e1', b: 'e2' },
      { size: 2, a: 'e3', b: 'e4' },
      { size: 2, a: 'e5', b: 'e6' },
      { size: 2, a: 'e7', b: 'e8' },
    ]
    escena.matches = []
    escena.squadCount = 8
    escena.guestEntries = []
    escena.fixedTeams = true

    const html = await render()
    escena.fixedTeams = false

    expect(html).toContain('Cada pareja juega junta todo el torneo: sólo se arman los cruces.')
    expect(html).not.toContain('Los defensores quedan fijos')
  })
})

describe('con parejas fijas no hay pareja "Defensora" (R17)', () => {
  /** La fecha 1 la ganaron e1 y e2; la fecha 2 los vuelve a tener juntos. */
  function fecha2(status: 'DRAFT' | 'OPEN', fixedTeams: boolean) {
    escena.status = status
    escena.isAdmin = true
    escena.pairSize = 2
    escena.maxMatches = undefined
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = [
      { size: 2, a: 'e1', b: 'e2' },
      { size: 2, a: 'e3', b: 'e4' },
      { size: 2, a: 'e5', b: 'e6' },
      { size: 2, a: 'e7', b: 'e8' },
    ]
    escena.matches = []
    escena.squadCount = 8
    escena.guestEntries = []
    escena.fixedTeams = fixedTeams
    escena.number = 2
    escena.histories = {
      1: {
        sides: escena.sides,
        awards: [
          { entryId: 'e1', position: 1, points: 10, lines: [] },
          { entryId: 'e2', position: 1, points: 10, lines: [] },
        ],
      },
    }
  }

  afterEach(() => {
    escena.fixedTeams = false
    escena.number = 1
    escena.histories = {}
  })

  it('control: con parejas que rotan, la campeona de la fecha anterior sale "Defensora" en el armado', async () => {
    fecha2('DRAFT', false)
    expect(await render('2')).toContain('Defensora')
  })

  it('parejas fijas: el armado no marca ninguna "Defensora" (el sorteo no tiene defensores)', async () => {
    fecha2('DRAFT', true)
    expect(await render('2')).not.toContain('Defensora')
  })

  it('control: con parejas que rotan, la fecha abierta marca a la campeona anterior como defensora', async () => {
    fecha2('OPEN', false)
    const html = await render('2')
    // "Defensora" es su propia marca al lado del nombre, sin "·" (el prototipo no lo usa).
    expect(html).toMatch(/>Defensora<\/span>/)
    expect(html).not.toContain('·')
  })

  it('parejas fijas: la fecha abierta tampoco marca a la campeona anterior como defensora', async () => {
    fecha2('OPEN', true)
    expect(await render('2')).not.toContain('Defensora')
  })
})

describe('la fecha GROUPS_KNOCKOUT cerrada — sin pie de desempate de la tabla de grupos (R1)', () => {
  /**
   * Con el orden congelado igual al vivo (`frozenPoints` vacío), `tiebreakNote` explicaba la tabla
   * de GRUPOS: "quedó 2° por …" sobre un lado que pudo perder la final. El puesto de una fecha con
   * llave lo decide la llave, no ese desempate.
   */
  it('no dice "quedó N° por …" aunque la tabla de grupos tenga un empate', async () => {
    escena.status = 'CLOSED'
    escena.isAdmin = true
    escena.pairSize = 1
    escena.formato = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
    escena.sides = ALL_SIDES
    escena.frozenPoints = new Map()
    // Los dos grupos salen calcados: 1 y 5 ganan los tres, empatados en todo.
    const grupo = (g: number, [a, b, c, d]: number[]) => [
      playedMatch('GRUPO', g, 1, a!, b!),
      playedMatch('GRUPO', g, 1, c!, d!),
      playedMatch('GRUPO', g, 2, a!, c!),
      playedMatch('GRUPO', g, 2, b!, d!),
      playedMatch('GRUPO', g, 3, a!, d!),
      playedMatch('GRUPO', g, 3, b!, c!),
    ]
    escena.matches = [
      ...grupo(1, [1, 2, 3, 4]),
      ...grupo(2, [5, 6, 7, 8]),
      playedMatch('SEMI', 1, 1, 1, 6),
      playedMatch('SEMI', 1, 1, 5, 2),
      playedMatch('FINAL', 1, 1, 5, 1),
      unplayedMatch('TERCER_PUESTO', 1, 1, 6, 2),
    ]

    const html = await render()

    expect(html).not.toMatch(/quedó \d+° por/)
  })
})

describe('S8e — quién toca un partido y qué abre', () => {
  function fechaAbierta(isAdmin: boolean) {
    escena.status = 'OPEN'
    escena.isAdmin = isAdmin
    escena.pairSize = 1
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.sides = [1, 2, 3, 4].map(side)
    escena.matches = [playedMatch('GRUPO', 1, 1, 1, 2), unplayedMatch('GRUPO', 1, 1, 3, 4)]
  }

  afterEach(() => {
    escena.isAdmin = true
  })

  it('quien organiza: el partido sin cargar abre la carga y el cargado se corrige, los dos con su nombre', async () => {
    fechaAbierta(true)
    const html = await render()
    expect(html).toContain('aria-label="Cargar Jugador 3 contra Jugador 4"')
    expect(html).toContain('aria-label="Corregir Jugador 1 3, Jugador 2 1"')
    expect(html).not.toContain('Cargar resultado')
  })

  it('un jugador sin permiso de carga ve los partidos, pero no son botones', async () => {
    fechaAbierta(false)
    const html = await render()
    expect(html).not.toContain('aria-label="Cargar')
    expect(html).not.toContain('aria-label="Corregir')
    expect(html).toContain('Jugador 3')
  })

  it('la fecha cerrada no se carga más, ni para quien organiza', async () => {
    fechaAbierta(true)
    escena.status = 'CLOSED'
    escena.matches = [playedMatch('GRUPO', 1, 1, 1, 2), playedMatch('GRUPO', 1, 1, 3, 4)]
    const html = await render()
    expect(html).not.toContain('aria-label="Corregir')
  })

  it('el encabezado vuelve a Fechas y dice cuántos partidos hay cargados', async () => {
    fechaAbierta(true)
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toMatch(/<a[^>]*href="\/torneo\/s1\/fifa\/fechas"[^>]*>.*Fechas<\/a>/)
    expect(html).toContain('1 de 2')
    expect(html).toContain('Falta 1 partido')
  })
})

describe('una fecha por ranking (bowling, S4)', () => {
  // Vinieron los tres primeros; del 4 al 8 avisaron que no.
  const tresPresentes = () =>
    new Map<string, 'PLAYING' | 'ABSENT'>([
      ['e1', 'PLAYING'],
      ['e2', 'PLAYING'],
      ['e3', 'PLAYING'],
      ...[4, 5, 6, 7, 8].map((n) => [`e${n}`, 'ABSENT'] as [string, 'ABSENT']),
    ])

  afterEach(() => {
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.status = 'OPEN'
    escena.isAdmin = true
    escena.playersCanScore = false
    escena.attendances = new Map()
    escena.scores = new Map()
    escena.frozenPoints = new Map()
    escena.sides = []
    escena.matches = []
  })

  it('en armado: quién viene y "Abrir la fecha", sin sorteo ni formato', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.status = 'DRAFT'
    escena.attendances = tresPresentes()
    const html = await render()
    expect(html).toContain('Quién viene')
    expect(html).toMatch(/<button[^>]*>Abrir la fecha<\/button>/)
    expect(html).not.toContain('Formato de la fecha')
    expect(html).not.toContain('Generar')
    expect(html).not.toContain('Confirmar fecha')
    expect(html).toContain('>3<')
  })

  it('en juego: una fila de pinos por presente, el ranking con el puesto compartido y "Falta 1 jugador"', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.attendances = tresPresentes()
    escena.scores = new Map([
      ['e1', 180],
      ['e2', 180],
    ])
    const html = await render()
    for (const n of [1, 2, 3]) expect(html).toContain(`aria-label="Pinos de Jugador ${n}"`)
    expect(html).not.toContain('aria-label="Pinos de Jugador 4"')
    expect(html).toMatch(/value="180"/)
    // Los dos de 180 son 1°, y el que no cargó no tiene puesto.
    expect(html.match(/font-cond text-\[24px\]">1</g)).toHaveLength(2)
    expect(html).toContain('Falta 1 jugador')
    const cerrar = /<button[^>]*>Cerrar la fecha<\/button>/.exec(html)?.[0] ?? ''
    expect(cerrar).toContain('disabled')
    expect(html).toContain('jugadores con pinos')
    expect(html).not.toContain('partidos cargados')
    expect(html).not.toContain('Ronda 1')
  })

  it('con todos cargados se puede cerrar', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.attendances = tresPresentes()
    escena.scores = new Map([
      ['e1', 180],
      ['e2', 150],
      ['e3', 99],
    ])
    const html = await render()
    expect(html).toContain('Todos cargaron sus pinos')
    const cerrar = /<button[^>]*>Cerrar la fecha<\/button>/.exec(html)?.[0] ?? ''
    expect(cerrar).not.toContain('disabled')
  })

  it('quien no organiza ni puede cargar ve el ranking, sin campos', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.isAdmin = false
    escena.attendances = tresPresentes()
    escena.scores = new Map([['e1', 120]])
    const html = await render()
    expect(html).not.toContain('Pinos de Jugador')
    expect(html).toContain('Tabla de la fecha')
    expect(html).not.toContain('Cerrar la fecha')
  })

  it('con "los jugadores cargan" prendido, un jugador ve los campos', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.isAdmin = false
    escena.playersCanScore = true
    escena.attendances = tresPresentes()
    const html = await render()
    expect(html).toContain('aria-label="Pinos de Jugador 1"')
  })

  it('cerrada: los puntos congelados en la tabla, y sin campos', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.status = 'CLOSED'
    escena.attendances = tresPresentes()
    escena.scores = new Map([
      ['e1', 180],
      ['e2', 180],
      ['e3', 99],
    ])
    escena.frozenPoints = new Map([
      ['e1', { position: 1, points: 10 }],
      ['e2', { position: 1, points: 10 }],
      ['e3', { position: 3, points: 5 }],
    ])
    const html = await render()
    expect(html).not.toContain('Pinos de Jugador')
    expect(html.match(/font-cond text-right text-\[26px\]">10</g)).toHaveLength(2)
    expect(html).toContain('font-cond text-right text-[26px]">5<')
    expect(html).toContain('Reabrir fecha')
  })
})

describe('el armado de una fecha por link (convocatorias)', () => {
  // Se anotó el 1, el 2 se bajó, y del 3 al 8 nadie tocó nada.
  const unoAnotado = () =>
    new Map<string, 'PLAYING' | 'ABSENT'>([
      ['e1', 'PLAYING'],
      ['e2', 'ABSENT'],
    ])
  const quienViene = (html: string) => /Quién viene<\/h2><span[^>]*>(\d+)\/(\d+)</.exec(html)?.slice(1, 3)

  afterEach(() => {
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.status = 'OPEN'
    escena.isAdmin = true
    escena.attendances = new Map()
    escena.signupCap = null
  })

  it('partidos: sin fila es "no viene", y la tarjeta "Anotados" va arriba de "Quién viene"', async () => {
    escena.status = 'DRAFT'
    escena.signupCap = 10
    escena.attendances = unoAnotado()
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(quienViene(html)).toEqual(['1', '8'])
    expect(html).toContain('Anotados')
    expect(html).toContain('1 de 10')
    expect(html).toContain('Compartir link para anotarse')
    expect(html.indexOf('Anotados')).toBeLessThan(html.indexOf('Quién viene'))
  })

  it('bowling: la misma tarjeta y la misma cuenta', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.status = 'DRAFT'
    escena.signupCap = 4
    escena.attendances = unoAnotado()
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(quienViene(html)).toEqual(['1', '8'])
    expect(html).toContain('1 de 4')
    expect(html.indexOf('Anotados')).toBeLessThan(html.indexOf('Quién viene'))
  })

  it('no-regresión: a mano, sin fila sigue siendo "viene" y no hay tarjeta', async () => {
    escena.status = 'DRAFT'
    escena.attendances = unoAnotado()
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(quienViene(html)).toEqual(['7', '8'])
    expect(html).not.toContain('Anotados')
    expect(html).not.toContain('Compartir link para anotarse')
  })

  it('no-regresión: bowling a mano tampoco tiene tarjeta', async () => {
    escena.formato = { kind: 'RANKING' }
    escena.status = 'DRAFT'
    escena.attendances = unoAnotado()
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(quienViene(html)).toEqual(['7', '8'])
    expect(html).not.toContain('Anotados')
  })
})

describe('el jugador en una fecha por link (convocatorias)', () => {
  const anotados = () =>
    new Map<string, 'PLAYING' | 'ABSENT'>([
      ['e1', 'PLAYING'],
      ['e2', 'ABSENT'],
      ['e3', 'PLAYING'],
    ])

  afterEach(() => {
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.status = 'OPEN'
    escena.isAdmin = true
    escena.attendances = new Map()
    escena.signupCap = null
    escena.me = null
  })

  function jugador(me: string | null) {
    escena.isAdmin = false
    escena.status = 'DRAFT'
    escena.signupCap = 10
    escena.attendances = anotados()
    escena.me = me
  }

  it('sin anotarse: "Anotándose", los anotados con el cupo, sus nombres y "Me anoto"', async () => {
    jugador('e2')
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toContain('Anotándose')
    expect(html).not.toContain('Armando, sólo vos la ves')
    expect(html).not.toContain('Se está armando')
    expect(html).toContain('2 de 10')
    expect(html).toContain('Jugador 1')
    expect(html).toContain('Jugador 3')
    expect(html).not.toContain('Jugador 2')
    expect(html).toMatch(/<button[^>]*>Me anoto<\/button>/)
  })

  it('anotado: "Me bajo"', async () => {
    jugador('e1')
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toMatch(/<button[^>]*>Me bajo<\/button>/)
    expect(html).not.toContain('Me anoto')
  })

  it('con un asiento que no juega este deporte: la línea y sin botón', async () => {
    jugador('e-otro')
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toContain('No jugás este deporte en este torneo.')
    expect(html).not.toContain('<button')
  })

  it('bowling: la misma tarjeta', async () => {
    jugador('e2')
    escena.formato = { kind: 'RANKING' }
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toContain('2 de 10')
    expect(html).toMatch(/<button[^>]*>Me anoto<\/button>/)
  })

  it('el admin también ve "Anotándose" en una fecha por link', async () => {
    escena.status = 'DRAFT'
    escena.signupCap = 10
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toContain('Anotándose')
    expect(html).not.toContain('Armando, sólo vos la ves')
  })

  it('no-regresión: a mano, el jugador ve lo de siempre y el kicker de siempre', async () => {
    jugador('e2')
    escena.signupCap = null
    const html = (await render()).replaceAll('<!-- -->', '')
    expect(html).toContain('Armando, sólo vos la ves')
    expect(html).toContain('Se está armando. Todavía no hay')
    expect(html).not.toContain('Anotados')
    expect(html).not.toContain('Me anoto')
  })
})

describe('una fecha por equipos (odd/tasks/equipos.md)', () => {
  // Vienen del 1 al 4; del 5 al 8 avisaron que no.
  const cuatro = () =>
    new Map<string, 'PLAYING' | 'ABSENT'>([
      ...[1, 2, 3, 4].map((n) => [`e${n}`, 'PLAYING'] as [string, 'PLAYING']),
      ...[5, 6, 7, 8].map((n) => [`e${n}`, 'ABSENT'] as [string, 'ABSENT']),
    ])
  const armados = () => ({ A: ['e1', 'e4', 'g1'], B: ['e2', 'e3'] })
  const columna = (html: string, team: 'A' | 'B') => {
    const start = html.indexOf(`aria-label="Equipo ${team}"`)
    return html.slice(start, html.indexOf('</section>', start))
  }

  function fecha(status: 'DRAFT' | 'OPEN' | 'CLOSED') {
    escena.formato = { kind: 'TEAMS' }
    escena.status = status
    escena.attendances = cuatro()
  }

  afterEach(() => {
    escena.formato = { kind: 'ROUND_ROBIN' }
    escena.status = 'OPEN'
    escena.isAdmin = true
    escena.playersCanScore = false
    escena.attendances = new Map()
    escena.frozenPoints = new Map()
    escena.signupCap = null
    escena.me = null
    escena.guestEntries = []
    escena.teams = { A: [], B: [] }
    escena.teamScore = null
    escena.playerGoals = new Map()
  })

  describe('en armado, quien organiza', () => {
    it('sin equipos: quién viene y "Armar equipos", sin sorteo ni formato', async () => {
      fecha('DRAFT')
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toContain('Quién viene')
      expect(html).toMatch(/<button[^>]*>Armar equipos<\/button>/)
      expect(html).not.toContain('Volver a armar')
      expect(html).not.toContain('Formato de la fecha')
      expect(html).not.toContain('Generar')
      expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Abrir la fecha<\/button>/)
    })

    it('con equipos: "Volver a armar" y las dos columnas, el invitado marcado', async () => {
      fecha('DRAFT')
      escena.teams = armados()
      escena.guestEntries = [{ id: 'g1', displayName: 'Tío', seedPosition: 0 }]
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toMatch(/<button[^>]*>Volver a armar<\/button>/)
      expect(columna(html, 'A')).toContain('Jugador 1')
      expect(columna(html, 'A')).toContain('Jugador 4')
      expect(columna(html, 'A')).toContain('Tío')
      expect(columna(html, 'A')).toContain('invitado')
      expect(columna(html, 'B')).toContain('Jugador 2')
      expect(columna(html, 'B')).toContain('aria-label="Pasar a Jugador 3 al equipo A"')
      expect(html).not.toContain('Cambió quién viene')
    })

    it('si alguien que viene quedó sin equipo, pide volver a armar', async () => {
      fecha('DRAFT')
      escena.teams = { A: ['e1', 'e4'], B: ['e2'] }
      const html = await render()
      expect(html).toContain('Cambió quién viene: volvé a armar los equipos.')
    })

    it('por link: la tarjeta "Anotados" arriba de "Quién viene"', async () => {
      fecha('DRAFT')
      escena.signupCap = 10
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toContain('4 de 10')
      expect(html.indexOf('Anotados')).toBeLessThan(html.indexOf('Quién viene'))
    })

    it('por link: "Avisó que no va" es sólo de quien se bajó; el resto todavía no se anotó', async () => {
      fecha('DRAFT')
      escena.signupCap = 10
      const quien = [...cuatro().keys()][0]!
      escena.attendances = new Map([[quien, 'ABSENT']])
      const html = await render()
      expect(html.split('Avisó que no va')).toHaveLength(2)
      expect(html).toContain('Todavía no se anotó')
    })

    it('a mano, quien no viene sigue diciendo "Avisó que no va"', async () => {
      fecha('DRAFT')
      const quien = [...cuatro().keys()][0]!
      escena.attendances = new Map([[quien, 'ABSENT']])
      const html = await render()
      expect(html).toContain('Avisó que no va')
      expect(html).not.toContain('Todavía no se anotó')
    })
  })

  describe('en armado, un jugador', () => {
    it('a mano: "Se está armando", sin los equipos ni sus botones', async () => {
      fecha('DRAFT')
      escena.isAdmin = false
      escena.teams = armados()
      const html = await render()
      expect(html).toContain('Se está armando')
      expect(html).not.toContain('Armar equipos')
      expect(html).not.toContain('Volver a armar')
    })

    it('por link: la tarjeta para anotarse', async () => {
      fecha('DRAFT')
      escena.isAdmin = false
      escena.signupCap = 10
      escena.me = 'e5'
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toMatch(/<button[^>]*>Me anoto<\/button>/)
    })
  })

  describe('en juego', () => {
    it('quien organiza: los equipos, los goles y "Cerrar la fecha" apagado hasta el resultado', async () => {
      fecha('OPEN')
      escena.teams = armados()
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(columna(html, 'A')).toContain('Jugador 1')
      expect(columna(html, 'B')).toContain('Jugador 3')
      expect(html).not.toContain('Pasar a')
      expect(html).toContain('aria-label="Goles del equipo A"')
      expect(html).toContain('aria-label="Goles del equipo B"')
      expect(html).toContain('Falta el resultado')
      expect(/<button[^>]*>Cerrar la fecha<\/button>/.exec(html)?.[0]).toContain('disabled')
      expect(html).not.toContain('cargados')
      expect(html).not.toContain('Ronda 1')
    })

    it('con el resultado cargado se puede cerrar, y los campos lo muestran', async () => {
      fecha('OPEN')
      escena.teams = armados()
      escena.teamScore = { A: 5, B: 3 }
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toContain('Resultado cargado')
      expect(/<button[^>]*>Cerrar la fecha<\/button>/.exec(html)?.[0]).not.toContain('disabled')
      expect(html).toMatch(/aria-label="Goles del equipo A"[^>]*value="5"|value="5"[^>]*aria-label="Goles del equipo A"/)
    })

    it('un jugador sin "los jugadores cargan": ve los equipos, sin campos ni cerrar', async () => {
      fecha('OPEN')
      escena.isAdmin = false
      escena.teams = armados()
      const html = await render()
      expect(columna(html, 'A')).toContain('Jugador 1')
      expect(html).not.toContain('Goles del equipo')
      expect(html).not.toContain('Cerrar la fecha')
    })

    it('con "los jugadores cargan" prendido, un jugador carga los goles', async () => {
      fecha('OPEN')
      escena.isAdmin = false
      escena.playersCanScore = true
      escena.teams = armados()
      const html = await render()
      expect(html).toContain('aria-label="Goles del equipo A"')
      expect(html).not.toContain('Cerrar la fecha')
    })
  })

  describe('goles por jugador (odd/tasks/goles-por-jugador.md)', () => {
    function conGoles(status: 'OPEN' | 'CLOSED' = 'OPEN') {
      fecha(status)
      escena.teams = armados()
      escena.guestEntries = [{ id: 'g1', displayName: 'Tío', seedPosition: 0 }]
      escena.teamScore = { A: 5, B: 3 }
      escena.playerGoals = new Map([['e1', 2], ['g1', 1]])
    }
    const plano = async () => (await render()).replaceAll('<!-- -->', '')

    it('en juego con resultado: la tarjeta, y los goles al lado del nombre', async () => {
      conGoles()
      const html = await plano()
      expect(html).toContain('¿Quién hizo los goles?')
      expect(html).toContain('Guardar goles')
      expect(html.indexOf('Guardar resultado')).toBeLessThan(html.indexOf('¿Quién hizo los goles?'))
      expect(html).toContain('2 goles')
      expect(html).toContain('invitado, 1 gol')
    })

    it('sin resultado guardado no hay tarjeta', async () => {
      conGoles()
      escena.teamScore = null
      escena.playerGoals = new Map()
      expect(await plano()).not.toContain('¿Quién hizo')
    })

    it('0 a 0: no hay goles que repartir, no hay tarjeta', async () => {
      conGoles()
      escena.teamScore = { A: 0, B: 0 }
      escena.playerGoals = new Map()
      const html = await plano()
      expect(html).toContain('Guardar resultado')
      expect(html).not.toContain('¿Quién hizo')
    })

    it('quien no puede cargar ve los goles, sin campos', async () => {
      conGoles()
      escena.isAdmin = false
      const html = await plano()
      expect(html).toContain('2 goles')
      expect(html).not.toContain('¿Quién hizo')
      expect(html).not.toContain('Guardar goles')
    })

    it('cerrada: los goles al lado del nombre, sin tarjeta', async () => {
      conGoles('CLOSED')
      const html = await plano()
      expect(html).toContain('2 goles')
      expect(html).not.toContain('¿Quién hizo')
    })

    it('una fecha de otro formato no lee goles', async () => {
      escena.playerGoalsReads = 0
      await render()
      expect(escena.playerGoalsReads).toBe(0)
    })
  })

  describe('cerrada', () => {
    function cerrada(score: { A: number; B: number }, winners: string[], points: number) {
      fecha('CLOSED')
      escena.teams = armados()
      escena.guestEntries = [{ id: 'g1', displayName: 'Tío', seedPosition: 0 }]
      escena.teamScore = score
      escena.frozenPoints = new Map(winners.map((entryId) => [entryId, { position: 1, points }]))
    }

    it('gana A: el resultado, "Ganó el equipo A" y los puntos de cada uno; el invitado sin puntos', async () => {
      cerrada({ A: 5, B: 3 }, ['e1', 'e4'], 3)
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toContain('A 5 – 3 B')
      expect(html).toContain('Ganó el equipo A')
      expect(columna(html, 'A').match(/>3 pts</g)).toHaveLength(2)
      expect(columna(html, 'B').match(/>0 pts</g)).toHaveLength(2)
      expect(columna(html, 'A')).toContain('invitado')
      expect(html).not.toContain('Goles del equipo')
      expect(html).toContain('Reabrir fecha')
    })

    it('gana B', async () => {
      cerrada({ A: 0, B: 2 }, ['e2', 'e3'], 3)
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toContain('A 0 – 2 B')
      expect(html).toContain('Ganó el equipo B')
      expect(columna(html, 'B').match(/>3 pts</g)).toHaveLength(2)
    })

    it('empate', async () => {
      cerrada({ A: 1, B: 1 }, ['e1', 'e2', 'e3', 'e4'], 1)
      const html = (await render()).replaceAll('<!-- -->', '')
      expect(html).toContain('A 1 – 1 B')
      expect(html).toContain('Empate')
      expect(html).not.toContain('Ganó el equipo')
      expect(html.match(/>1 pts</g)).toHaveLength(4)
    })
  })
})

import { createElement } from 'react'
import { defaultMaxMatches } from '@/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { MatchdayFormat, MatchdayFormatSetting, MatchFormat } from '@/core'
import { Asiento, EstaFechaSeJuegaA, ParejasAMano, SelectorDeFormato, type HandPairVM, type SeatVM } from './armado'

/**
 * El selector de formato de la fecha (REQ-D8-1), RENDERIZADO — no la lógica
 * que lo alimenta (`offerableFormats`, `core/knockout.ts`, con su propio
 * test).
 *
 * `Armado` (el componente entero) importa `./actions`, que es `'use server'`
 * y arrastra `next/headers`/`@supabase/ssr` — no se renderiza acá, mismo
 * precedente que `PasoFormato` (`app/torneos/nuevo/wizard.unit.test.ts`) y
 * `PanelGoles` (`./carga.unit.test.ts`): un subcomponente exportado que recibe
 * `onChange` como prop en vez de importar la action.
 *
 * Lo que NO cubre: la interacción. Este repo no tiene runner E2E — acá no se
 * clickea, se mira qué botón sale marcado como el elegido para un `formato`
 * dado. Que tocar ESE botón dispare `changeMatchdayFormat` con el argumento
 * correcto queda sin cubrir por esa misma razón (ver el reporte de esta
 * rebanada).
 */
// El techo por default de una disciplina de a uno (36). Los tamaños que estos
// tests usan —8, 10, 12 lados— se leen como de a uno (esa cantidad de
// jugadores) por simplicidad: el componente sólo recibe `sides` y no le
// importa si salieron de un plantel de a uno o del doble en parejas.
const TECHO_DE_A_UNO = defaultMaxMatches(1)

/** `resolved` es lo que elegiría "Automático"; sin pasarlo, lo mismo que el `formato` guardado. */
function html(
  formato: MatchdayFormatSetting,
  sides: number,
  resolved?: MatchdayFormat,
  maxMatches: number = TECHO_DE_A_UNO,
  headcount: number | null = sides,
): string {
  return renderToStaticMarkup(
    createElement(SelectorDeFormato, {
      formato,
      sides,
      maxMatches,
      resolved: resolved ?? (formato as MatchdayFormat),
      headcount,
      pending: false,
      onChange: () => {},
    }),
  )
}

const ROUND_ROBIN: MatchdayFormat = { kind: 'ROUND_ROBIN' }
const GROUPS_2: MatchdayFormat = { kind: 'GROUPS_KNOCKOUT', groups: 2, qualifiersPerGroup: 2 }
const GROUPS_4: MatchdayFormat = { kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 }

describe('SelectorDeFormato', () => {
  /**
   * W75 (verify-report-pr21 #4004): el selector ofrecía "aceptar o rechazar
   * la sugerencia" — un solo botón de grupos. Decisión de Stefano
   * (`decisions/formatos-ofrecidos-en-el-armado`): "todos contra todos"
   * siempre, más cada tamaño de grupo (`offerableFormats`, `core/knockout.ts`)
   * donde CADA grupo tenga 3 lados o más. Los cuatro escalones que importan.
   */
  it('4 lados: sólo ofrece "todos contra todos" — 2 grupos daría grupos de 2, eliminación cero', () => {
    const markup = html(ROUND_ROBIN, 4)
    expect(markup).toContain('Todos contra todos')
    expect(markup).not.toContain('grupos + llave')
  })

  it('6 lados: ofrece también "2 grupos + llave" (grupos de 3)', () => {
    const markup = html(ROUND_ROBIN, 6)
    expect(markup).toContain('2 grupos + llave')
    expect(markup).not.toContain('4 grupos + llave')
  })

  it('8 lados: ofrece "2 grupos + llave" pero NUNCA "4 grupos + llave" — ahí los grupos serían de 2', () => {
    const markup = html(ROUND_ROBIN, 8)
    expect(markup).toContain('2 grupos + llave')
    expect(markup).not.toContain('4 grupos + llave')
  })

  // Antes este test pedía 2 Y 4 grupos con 12 lados. Con el techo de partidos
  // (`maxMatches`) ya no conviven: 12 lados en 2 grupos son 34 partidos y en 4
  // son 20, y el techo de a uno (36) sólo entra uno de los dos. Los dos
  // escalones que SÍ conviven hoy son 6 lados.
  it('6 lados: ofrece "Todos contra todos" (15) Y "2 grupos + llave" (10)', () => {
    const markup = html(ROUND_ROBIN, 6)
    expect(markup).toContain('Todos contra todos')
    expect(markup).toContain('2 grupos + llave')
  })

  it('12 lados de a uno: los dos tamaños de grupo, pero NO todos contra todos (66 partidos)', () => {
    const markup = html(GROUPS_4, 12)
    expect(markup).toContain('4 grupos + llave')
    expect(markup).toContain('2 grupos + llave') // 34 partidos, entra en el techo de a uno (36)
    expect(markup).not.toContain('Todos contra todos')
  })

  it('y con el techo de pádel (15) no entra ninguno de los tres: queda el más barato', () => {
    const markup = html(GROUPS_4, 12, GROUPS_4, defaultMaxMatches(2))
    expect(markup).toContain('4 grupos + llave') // 20, el más barato de los tres
    expect(markup).not.toContain('2 grupos + llave')
    expect(markup).not.toContain('Todos contra todos')
  })

  /**
   * El elegido hoy es el que se dibuja marcado — no cuál se ofreció primero.
   * Con 12 lados (2 Y 4 grupos ofrecibles a la vez) y `formato` en "2
   * grupos", el marcado tiene que ser ESE, no "4 grupos" aunque también esté
   * ofrecido. Se pincha el ARGUMENTO `formato`, no sólo que el botón exista
   * (#3957).
   *
   * S81 (verify-report-pr21 #4004): esto se decidía con `toContain('bg-accent')`
   * — acoplaba el test a una clase de Tailwind, no al comportamiento. El
   * hallazgo real era que el control no tenía NINGUNA señal de accesibilidad
   * (sin `role`/`aria-checked`, un lector de pantalla no podía saber cuál
   * está elegido). Fix en el componente (patrón "radio group" de la ARIA
   * APG); el test ahora lee `aria-checked`.
   */
  it('marca como elegido el `formato` que llega, no el primero ofrecido', () => {
    const eligioGrupos2 = html(GROUPS_2, 6)
    const btnGrupos2 = /<button[^>]*>2 grupos \+ llave<\/button>/.exec(eligioGrupos2)?.[0] ?? ''
    const btnTodos = /<button[^>]*>Todos contra todos<\/button>/.exec(eligioGrupos2)?.[0] ?? ''
    expect(btnGrupos2).toContain('aria-checked="true"')
    expect(btnTodos).toContain('aria-checked="false"')
  })

  it('y al revés: con formato ROUND_ROBIN elegido, el marcado es "Todos contra todos"', () => {
    const eligioTodos = html(ROUND_ROBIN, 6)
    const btnGrupos2 = /<button[^>]*>2 grupos \+ llave<\/button>/.exec(eligioTodos)?.[0] ?? ''
    const btnTodos = /<button[^>]*>Todos contra todos<\/button>/.exec(eligioTodos)?.[0] ?? ''
    expect(btnTodos).toContain('aria-checked="true"')
    expect(btnGrupos2).toContain('aria-checked="false"')
  })

  /**
   * W73 (verify-report-pr21 #4004), reverificado con la regla nueva de W75:
   * un `formato` de GRUPOS guardado puede quedar fuera de lo OFRECIBLE si
   * baja la asistencia — 12 presentes eligen "4 grupos + llave", bajan a 10 y
   * `offerableFormats(10)` ya no lo incluye (`floor(10/4) = 2 < 3`; en cambio
   * `floor(10/2) = 5 >= 3`, así que "2 grupos" SÍ sigue ofrecible). El botón
   * de "4 grupos" tiene que seguir ahí y marcado — la base sigue armando con
   * ese formato — sin que eso oculte que "2 grupos" también es una opción
   * real hoy.
   */
  it('con un `formato` de grupos GUARDADO pero ya no ofrecible, el botón sigue ahí y marcado', () => {
    const huerfano = html(GROUPS_4, 10)
    expect(huerfano).toContain('4 grupos + llave')
    expect(huerfano).toContain('2 grupos + llave')
    // Y el botón de todos contra todos NO está: con 10 lados son 45 partidos.
    // Un `formato` guardado se sigue dibujando aunque ya no se ofrezca —esa es
    // la regla de este test—, pero un formato que NUNCA se eligió y encima
    // pasa el techo no tiene por qué aparecer.
    expect(huerfano).not.toContain('Todos contra todos')
    const btnGrupos4 = /<button[^>]*>4 grupos \+ llave<\/button>/.exec(huerfano)?.[0] ?? ''
    const btnGrupos2 = /<button[^>]*>2 grupos \+ llave<\/button>/.exec(huerfano)?.[0] ?? ''

    expect(btnGrupos4).toContain('aria-checked="true"')
    expect(btnGrupos2).toContain('aria-checked="false"')
  })

  /**
   * W77 (verify-report-pr21-cierre, #4016) / decisión #4022: el selector
   * dice qué formato elegiría la app — `suggestFormat` (`core/knockout.ts`).
   * Desde §7 eso es la segunda línea del botón "Automático" (antes, la
   * leyenda "Sugerido: …"). Acá se pincha el TEXTO, no sólo que `resolved`
   * exista como prop (#3957).
   */
  describe('lo que elegiría "Automático" (W77, decisión #4022, §7)', () => {
    it('nombra el formato que elegiría en la línea de Automático, separada de los botones', () => {
      const markup = html(ROUND_ROBIN, 6, GROUPS_2)
      // Texto llano, sin flecha (S8d, T17).
      expect(markup).toContain('2 grupos + llave (vienen')
      expect(markup).not.toContain('→')
    })

    it('también nombra "todos contra todos" cuando es lo que elegiría', () => {
      const markup = html(GROUPS_2, 4, ROUND_ROBIN)
      expect(markup).toContain('Todos contra todos (vienen')
    })

    /**
     * S81 (verify-report-pr21 #4004) no puede volver por la puerta de atrás:
     * lo que elegiría Automático es texto, nunca una clase ni un
     * `aria-checked` sobre el botón de ese formato — así que un botón puede
     * ser lo AUTOMÁTICO sin estar SELECCIONADO (y viceversa) sin que las dos
     * señales se confundan. Acá `formato` (seleccionado) es "todos contra
     * todos" y `resolved` es "2 grupos": el botón de 2 grupos queda con
     * `aria-checked="false"` igual, y la línea de Automático lo nombra aparte.
     */
    it('automático y seleccionado son señales independientes: uno no pisa al otro', () => {
      const markup = html(ROUND_ROBIN, 6, GROUPS_2)
      const btnGrupos2 = /<button[^>]*>2 grupos \+ llave<\/button>/.exec(markup)?.[0] ?? ''
      expect(btnGrupos2).toContain('aria-checked="false"') // lo automático, no lo elegido
      expect(markup).toContain('2 grupos + llave (vienen')
    })

    /**
     * El caso que expuso la contradicción original (W77): `resolved` sale de
     * `eventualSize` (cuenta al invitado suelto que todavía no está sentado),
     * `sides` acá no. En vez de nombrar un botón que no está, la línea calla.
     */
    it('si lo que elegiría no está entre lo ofrecido ni es el guardado, la línea calla', () => {
      const markup = html(ROUND_ROBIN, 4, GROUPS_4)
      expect(markup).not.toContain('→')
    })
  })
})

/**
 * "Automático" (§7): arriba de la fila de hoy, con lo que elegiría con los que
 * vienen. Es una opción más del radiogroup: marcada cuando el guardado es `AUTO`.
 */
describe('SelectorDeFormato — Automático (§7)', () => {
  const AUTO: MatchdayFormatSetting = { kind: 'AUTO' }
  const botonAutomatico = (markup: string) => /<button[^>]*>Automático/.exec(markup)?.[0] ?? ''

  it('con AUTO guardado, Automático está marcado y dice qué elegiría con los que vienen', () => {
    const markup = html(AUTO, 8, GROUPS_2, TECHO_DE_A_UNO, 8)

    expect(markup).toContain('Automático')
    expect(markup).toContain('2 grupos + llave (vienen 8)')
    expect(botonAutomatico(markup)).toContain('aria-checked="true"')
    // La fila de hoy sigue, sin marcar: Automático no es ninguno de los dos.
    const btnGrupos2 = /<button[^>]*>2 grupos \+ llave<\/button>/.exec(markup)?.[0] ?? ''
    expect(btnGrupos2).toContain('aria-checked="false"')
  })

  /**
   * Mientras el tilde vuela, `eventualSize` mezcla el `confirmed` optimista con
   * los invitados viejos: 7 confirmados + el invitado de paridad, se tilda al 8°
   * y por un instante daría "vienen 9". `Armado` manda `headcount: null` hasta
   * que el servidor confirme, y la línea no dice ningún número.
   */
  it('sin la cuenta asentada (headcount null), la línea no dice cuántos vienen', () => {
    const markup = html(AUTO, 0, ROUND_ROBIN, TECHO_DE_A_UNO, null)

    expect(markup).not.toContain('vienen')
    expect(markup).not.toContain('→')
    expect(botonAutomatico(markup)).toContain('aria-checked="true"')
  })

  it('con ROUND_ROBIN guardado, Automático no está marcado', () => {
    const markup = html(ROUND_ROBIN, 8, GROUPS_2, TECHO_DE_A_UNO, 8)

    expect(botonAutomatico(markup)).toContain('aria-checked="false"')
  })
})

describe('EstaFechaSeJuegaA (§7)', () => {
  const aCuatro: MatchFormat = { setsToWin: 1, gamesPerSet: 4, tieBreak: false, openScore: false }
  const render = (kind: string, effective: MatchFormat) =>
    renderToStaticMarkup(
      createElement(EstaFechaSeJuegaA, { kind, effective, own: null, unit: 'games', pending: false, onSave: () => {} }),
    )

  it('dice a cuánto se juega la fecha y ofrece cambiarlo', () => {
    const markup = render('PADEL', aCuatro)

    expect(markup).toContain('Esta fecha se juega a: 1 set a 4 games')
    expect(markup).toContain('Cambiar')
  })

  it('en un deporte de goles no se dibuja: no hay a cuánto jugar', () => {
    expect(render('FIFA', { ...aCuatro, openScore: true })).toBe('')
  })
})

describe('ParejasAMano', () => {
  const seats: SeatVM[] = [
    { entryId: 'a', name: 'Ana', playing: true },
    { entryId: 'b', name: 'Beto', playing: true },
    { entryId: 'c', name: 'Cami', playing: true },
    { entryId: 'd', name: 'Dani', playing: true },
  ]
  const anaYBeto: HandPairVM = {
    lockId: 'l1',
    a: { entryId: 'a', name: 'Ana' },
    b: { entryId: 'b', name: 'Beto' },
    repeated: false,
  }
  const render = (handPairs: HandPairVM[], options: SeatVM[], drawn = seats) =>
    renderToStaticMarkup(
      createElement(ParejasAMano, {
        handPairs,
        seats: drawn,
        options,
        pending: false,
        onLock: () => {},
        onUnlock: () => {},
      }),
    )

  it('muestra la pareja armada y ofrece armar otra con los que quedan', () => {
    const markup = render([anaYBeto], seats.slice(2))

    // Una línea que dice lo que importa, sin narrar (S8d, T17).
    expect(markup).toContain('Las que no armes salen del sorteo.')
    expect(markup).not.toContain('Armá las parejas que quieras')

    expect(markup).toContain('Ana y Beto')
    expect(markup).toContain('Deshacer')
    expect(markup).toContain('Armar pareja')
    expect(markup).toContain('Cami')
  })

  it('avisa que repiten, sin impedirlo', () => {
    expect(render([{ ...anaYBeto, repeated: true }], [])).toContain('Ya jugaron juntos hace poco')
  })

  it('dice que la fecha quedó entera a mano cuando no queda nadie', () => {
    const markup = render([anaYBeto, { ...anaYBeto, lockId: 'l2', a: seats[2]!, b: seats[3]! }], [])

    expect(markup).toContain('las armaste a mano')
    expect(markup).not.toContain('Armar pareja')
  })

  it('avisa cuando uno de la pareja no viene', () => {
    const absent = seats.map((seat) => (seat.entryId === 'b' ? { ...seat, playing: false } : seat))

    expect(render([anaYBeto], [], absent)).toContain('Uno de los dos no viene')
  })
})

describe('Asiento: tu fila de "Quién viene"', () => {
  const asiento = (seat: SeatVM) =>
    renderToStaticMarkup(createElement(Asiento, { seat, onTick: () => {} }))

  it('tu asiento lleva la marca de "vos" (amarilla, como en el Plantel de Ajustes); el de otro, no', () => {
    const tuyo = asiento({ entryId: 'e1', name: 'Ana', playing: true, vos: true })
    const ajeno = asiento({ entryId: 'e2', name: 'Beto', playing: true })

    expect(tuyo).toContain('bg-vos-fila')
    expect(tuyo).toMatch(/>vos<\/span>/)
    expect(ajeno).not.toContain('bg-vos-fila')
    expect(ajeno).not.toMatch(/>vos<\/span>/)
  })

  it('sigue diciendo si viene o no, también en tu fila', () => {
    expect(asiento({ entryId: 'e1', name: 'Ana', playing: true, vos: true })).toContain('Viene')
    const noViene = asiento({ entryId: 'e1', name: 'Ana', playing: false, vos: true })
    expect(noViene).toContain('No viene')
    expect(noViene).toContain('Avisó que no va')
  })

  it('por link, quien no contestó no "avisó" nada', () => {
    const html = asiento({ entryId: 'e1', name: 'Ana', playing: false, unanswered: true })
    expect(html).toContain('Todavía no se anotó')
    expect(html).not.toContain('Avisó que no va')
  })
})

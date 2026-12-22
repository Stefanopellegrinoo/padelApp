// @vitest-environment jsdom
//
// El armado y la carga de una fecha por equipos (odd/tasks/equipos.md): armar y volver a armar,
// tocar a alguien para pasarlo al otro equipo, sumar y sacar invitados, el aviso cuando cambió
// quién viene, abrir con el error a la vista, y los goles de cada equipo. jsdom porque todo esto
// pasa al tocar.
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WriteResult } from './actions'
import type { SeatVM } from './armado-state'
import { CierreFecha } from './carga'
import { ArmadoEquipos, Equipos, GolesPorJugador, ResultadoEquipos } from './equipos'
import type { EquiposVM } from './equipos-state'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ok = async (..._args: unknown[]): Promise<WriteResult> => ({ ok: true })
const acciones = vi.hoisted(() => ({
  proposeTheTeams: vi.fn(),
  moveToTheOtherTeam: vi.fn(),
  addGuestToTeam: vi.fn(),
  removeTheTeamGuest: vi.fn(),
  confirmMatchday: vi.fn(),
  toggleAttendance: vi.fn(),
  saveTheTeamScore: vi.fn(),
  saveThePlayerGoals: vi.fn(),
  cancelTheMatchday: vi.fn(),
  closeTheMatchday: vi.fn(),
  redraftTheMatchday: vi.fn(),
  reopenTheMatchday: vi.fn(),
}))
vi.mock('./actions', () => acciones)

const miembro = (entryId: string, guest = false) => ({ entryId, name: guest ? 'Tío' : `Jugador ${entryId}`, guest, vos: false })
const SEATS: SeatVM[] = ['a', 'b', 'c'].map((entryId) => ({ entryId, name: `Jugador ${entryId}`, playing: true }))
const ARMADOS: EquiposVM = { A: [miembro('a'), miembro('g', true)], B: [miembro('b'), miembro('c')] }

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  for (const accion of Object.values(acciones)) accion.mockReset().mockImplementation(ok)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function armado(equipos: EquiposVM = ARMADOS, seats: SeatVM[] = SEATS): Promise<void> {
  await act(async () => {
    root.render(
      createElement(ArmadoEquipos, {
        seasonId: 's1',
        matchdayId: 'm1',
        disciplina: 'futbol',
        matchdayNumber: 3,
        seats,
        equipos,
      }),
    )
  })
}

/** El botón por su texto, o por su nombre accesible cuando lo tiene (`aria-label`). */
const boton = (texto: string) =>
  [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === texto) as
    | HTMLButtonElement
    | undefined
const columna = (equipo: 'A' | 'B') => host.querySelector(`[aria-label="Equipo ${equipo}"]`) as HTMLElement

async function tocar(element: Element | undefined | null): Promise<void> {
  await act(async () => {
    ;(element as HTMLElement).click()
  })
}

async function tipear(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('armar los equipos', () => {
  it('sin equipos: "Armar equipos" los propone', async () => {
    await armado({ A: [], B: [] })
    expect(boton('Volver a armar')).toBeUndefined()
    await tocar(boton('Armar equipos'))
    expect(acciones.proposeTheTeams).toHaveBeenCalledWith('s1', 'm1', 3)
  })

  it('con equipos: "Volver a armar", y las dos columnas con sus nombres', async () => {
    await armado()
    expect(boton('Armar equipos')).toBeUndefined()
    await tocar(boton('Volver a armar'))
    expect(acciones.proposeTheTeams).toHaveBeenCalledWith('s1', 'm1', 3)
    expect(columna('A').textContent).toContain('Equipo A')
    expect(columna('A').textContent).toContain('Jugador a')
    expect(columna('B').textContent).toContain('Jugador b')
    expect(columna('B').textContent).toContain('Jugador c')
  })

  it('tocar a alguien lo pasa al otro equipo, sin esperar a la base', async () => {
    // En vuelo: lo que se ve es el cambio optimista. Al volver, manda lo que revalida el servidor.
    // Se suelta al final: React enreda las transiciones en vuelo, y una colgada trabaría los tests siguientes.
    let soltar: (result: WriteResult) => void = () => {}
    acciones.moveToTheOtherTeam.mockReturnValueOnce(new Promise<WriteResult>((resolve) => (soltar = resolve)))
    await armado()
    await tocar(boton('Pasar a Jugador a al equipo B'))
    expect(acciones.moveToTheOtherTeam).toHaveBeenCalledWith('s1', 'm1', 3, 'a')
    expect(columna('B').textContent).toContain('Jugador a')
    expect(columna('A').textContent).not.toContain('Jugador a')
    await act(async () => soltar({ ok: true }))
  })

  it('cada jugador es un blanco de 44 px o más', async () => {
    await armado()
    expect(boton('Pasar a Jugador b al equipo A')?.className).toMatch(/min-h-\[(4[4-9]|[5-9]\d)px\]/)
  })

  it('el error de mover queda a la vista', async () => {
    acciones.moveToTheOtherTeam.mockResolvedValueOnce({ ok: false, error: 'No se pudo mover al jugador.' })
    await armado()
    await tocar(boton('Pasar a Jugador a al equipo B'))
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('No se pudo mover al jugador.')
  })
})

describe('invitados', () => {
  it('el invitado va marcado y se saca', async () => {
    await armado()
    expect(columna('A').textContent).toContain('invitado')
    await tocar(boton('Sacar a Tío'))
    expect(acciones.removeTheTeamGuest).toHaveBeenCalledWith('s1', 'm1', 3, 'g')
  })

  it('se suma con un nombre a un equipo; sin nombre no', async () => {
    await armado()
    expect(boton('Sumar al B')?.disabled).toBe(true)
    await tipear(host.querySelector('input[aria-label="Nombre del invitado"]') as HTMLInputElement, ' Primo ')
    await tocar(boton('Sumar al B'))
    expect(acciones.addGuestToTeam).toHaveBeenCalledWith('s1', 'm1', 3, 'B', 'Primo')
  })
})

describe('cambió quién viene', () => {
  it('alguien que viene y no tiene equipo: la línea para volver a armar', async () => {
    await armado(ARMADOS, [...SEATS, { entryId: 'd', name: 'Jugador d', playing: true }])
    expect(host.textContent).toContain('Cambió quién viene: volvé a armar los equipos.')
  })

  it('alguien de un equipo que ya no viene: la misma línea', async () => {
    await armado(ARMADOS, SEATS.map((seat) => (seat.entryId === 'c' ? { ...seat, playing: false } : seat)))
    expect(host.textContent).toContain('Cambió quién viene: volvé a armar los equipos.')
  })

  it('al día: sin la línea', async () => {
    await armado()
    expect(host.textContent).not.toContain('Cambió quién viene')
  })
})

describe('abrir la fecha', () => {
  it('abre con los dos equipos, y el error de la base queda a la vista', async () => {
    acciones.confirmMatchday.mockResolvedValueOnce({ ok: false, error: 'Volvé a armar los equipos: Jugador d viene y no está en ninguno.' })
    await armado()
    await tocar(boton('Abrir la fecha'))
    expect(acciones.confirmMatchday).toHaveBeenCalledWith('s1', 'm1', 3)
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Volvé a armar los equipos: Jugador d viene y no está en ninguno.',
    )
  })

  it('sin equipos no se puede abrir', async () => {
    await armado({ A: [], B: [] })
    expect(boton('Abrir la fecha')?.disabled).toBe(true)
  })
})

describe('el resultado', () => {
  async function resultado(score: { A: number; B: number } | null = null, unit = 'goles'): Promise<void> {
    await act(async () => {
      root.render(createElement(ResultadoEquipos, { seasonId: 's1', matchdayId: 'm1', matchdayNumber: 3, score, unit }))
    })
  }
  const goles = (equipo: 'A' | 'B') => host.querySelector(`input[aria-label="Goles del equipo ${equipo}"]`) as HTMLInputElement

  it('los goles de cada equipo, en campos numéricos de 16 px o más, con lo ya cargado', async () => {
    await resultado({ A: 4, B: 2 })
    expect(goles('A').value).toBe('4')
    expect(goles('B').value).toBe('2')
    expect(goles('A').getAttribute('inputmode')).toBe('numeric')
    expect(goles('A').className).toMatch(/text-\[(1[6-9]|[2-9]\d)px\]/)
  })

  it('en básquet los campos dicen puntos, no goles', async () => {
    await resultado(null, 'puntos')
    expect(host.querySelector('input[aria-label="Puntos del equipo A"]')).not.toBeNull()
    expect(host.querySelector('input[aria-label="Puntos del equipo B"]')).not.toBeNull()
    expect(goles('A')).toBeNull()
  })

  it('guardar manda los dos', async () => {
    await resultado()
    await tipear(goles('A'), '5')
    await tipear(goles('B'), '3')
    await tocar(boton('Guardar resultado'))
    expect(acciones.saveTheTeamScore).toHaveBeenCalledWith('s1', 3, 'm1', { A: 5, B: 3 })
    expect(host.textContent).toContain('Guardado')
  })

  it('con un equipo vacío o algo que no son goles no se guarda', async () => {
    await resultado()
    await tipear(goles('A'), '5')
    expect(boton('Guardar resultado')?.disabled).toBe(true)
    await tipear(goles('B'), 'x')
    expect(boton('Guardar resultado')?.disabled).toBe(true)
    expect(host.textContent).toContain('Sólo números.')
  })

  it('el rechazo de la base queda a la vista', async () => {
    acciones.saveTheTeamScore.mockResolvedValueOnce({ ok: false, error: 'Esta fecha no admite empate.' })
    await resultado()
    await tipear(goles('A'), '2')
    await tipear(goles('B'), '2')
    await tocar(boton('Guardar resultado'))
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Esta fecha no admite empate.')
  })
})

describe('cerrar la fecha', () => {
  async function cierre(remaining: number): Promise<void> {
    await act(async () => {
      root.render(
        createElement(CierreFecha, {
          context: { seasonId: 's1', matchdayId: 'm1', disciplina: 'futbol', matchdayNumber: 3, format: {} as never, unit: 'goles' },
          status: 'OPEN',
          remaining,
          total: 1,
          canReopen: false,
          loadedResults: 1 - remaining,
          equipos: true,
        }),
      )
    })
  }

  it('sin el resultado: "Falta el resultado" y apagado', async () => {
    await cierre(1)
    expect(host.textContent).toContain('Falta el resultado')
    expect(boton('Cerrar la fecha')?.disabled).toBe(true)
  })

  it('con el resultado cierra, y el error de la base queda a la vista', async () => {
    acciones.closeTheMatchday.mockResolvedValueOnce({ ok: false, error: 'Falta cargar el resultado de los equipos.' })
    await cierre(0)
    expect(host.textContent).toContain('Resultado cargado')
    await tocar(boton('Cerrar la fecha'))
    expect(acciones.closeTheMatchday).toHaveBeenCalledWith('s1', 'm1', 3)
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Falta cargar el resultado de los equipos.')
  })

  it('volver al armado avisa que el resultado se guarda', async () => {
    await cierre(0)
    await tocar(boton('Volver al armado'))
    expect(host.textContent).toContain('El resultado cargado se guarda.')
  })
})

describe('quién hizo los goles', () => {
  async function tarjeta({
    score = { A: 3, B: 1 },
    saved = {} as Record<string, number>,
    unit = 'goles',
    equipos = ARMADOS,
  } = {}): Promise<void> {
    await act(async () => {
      root.render(
        createElement(GolesPorJugador, { seasonId: 's1', matchdayId: 'm1', matchdayNumber: 3, equipos, score, unit, saved }),
      )
    })
  }
  const grupo = (nombre: string, unit = 'Goles') => host.querySelector(`[aria-label="${unit} de ${nombre}"]`) as HTMLElement
  const paso = (nombre: string, signo: '+' | '−') =>
    [...grupo(nombre).querySelectorAll('button')].find((b) => b.textContent === signo) as HTMLButtonElement
  const valor = (nombre: string) => [...grupo(nombre).querySelectorAll('span')].at(-1)?.textContent
  const campo = (nombre: string) => host.querySelector(`input[aria-label="Puntos de ${nombre}"]`) as HTMLInputElement
  const alerta = () => host.querySelector('[role="alert"]')?.textContent

  it('en fútbol: título, "Opcional", los dos equipos (invitado incluido) con lo ya anotado', async () => {
    await tarjeta({ saved: { a: 2 } })
    expect(host.querySelector('h2')?.textContent).toBe('¿Quién hizo los goles?')
    expect(host.textContent).toContain('Opcional')
    expect([...host.querySelectorAll('h3')].map((h3) => h3.textContent)).toEqual(['Equipo A', 'Equipo B'])
    expect(valor('Jugador a')).toBe('2')
    expect(valor('Tío')).toBe('0')
    expect(valor('Jugador c')).toBe('0')
  })

  it('avisa lo que falta y deja guardar; manda sólo los que hicieron', async () => {
    await tarjeta({ saved: { a: 1 } })
    await tocar(paso('Tío', '+'))
    expect(host.textContent).toContain('Falta anotar 1 gol del equipo A.')
    expect(host.textContent).toContain('Falta anotar 1 gol del equipo B.')
    expect(boton('Guardar goles')?.disabled).toBe(false)
    await tocar(boton('Guardar goles'))
    expect(acciones.saveThePlayerGoals).toHaveBeenCalledWith('s1', 3, 'm1', { a: 1, g: 1 })
    expect(host.textContent).toContain('Guardado')
  })

  it('sin nada anotado no avisa: es opcional', async () => {
    await tarjeta()
    expect(host.textContent).not.toMatch(/Faltan? anotar/)
    await tocar(paso('Jugador a', '+'))
    expect(host.textContent).toContain('Faltan anotar 2 goles del equipo A.')
  })

  it('− y + dicen de quién son, y el número nuevo se anuncia', async () => {
    await tarjeta()
    expect(paso('Jugador a', '+').getAttribute('aria-label')).toBe('Más Goles de Jugador a')
    expect(paso('Jugador a', '−').getAttribute('aria-label')).toBe('Menos Goles de Jugador a')
    expect(grupo('Jugador a').querySelector('[aria-live="polite"]')?.textContent).toBe('0')
  })

  it('si se pasa del resultado, lo dice y no guarda', async () => {
    await tarjeta({ saved: { b: 1 } })
    await tocar(paso('Jugador c', '+'))
    expect(alerta()).toBe('El equipo B hizo 1 gol: no puede haber más.')
    expect(boton('Guardar goles')?.disabled).toBe(true)
    await tocar(boton('Guardar goles'))
    expect(acciones.saveThePlayerGoals).not.toHaveBeenCalled()
  })

  it('con otro resultado, el tope y los avisos son los nuevos', async () => {
    await tarjeta({ saved: { a: 3 } })
    expect(host.textContent).not.toContain('del equipo A.')
    await tarjeta({ saved: { a: 3 }, score: { A: 5, B: 1 } })
    expect(host.textContent).toContain('Faltan anotar 2 goles del equipo A.')
    await tarjeta({ saved: { a: 3 }, score: { A: 2, B: 1 } })
    expect(alerta()).toBe('El equipo A hizo 2 goles: no puede haber más.')
  })

  it('un refresco no pisa lo que se está cargando, y sí actualiza lo demás', async () => {
    await tarjeta()
    await tocar(paso('Jugador a', '+'))
    await tarjeta({ saved: { b: 1 } })
    expect(valor('Jugador a')).toBe('1')
    expect(valor('Jugador b')).toBe('1')
  })

  it('después de guardar, manda lo que llegue de la base', async () => {
    await tarjeta()
    await tocar(paso('Jugador a', '+'))
    await tocar(boton('Guardar goles'))
    await tarjeta({ saved: { a: 2 } })
    expect(valor('Jugador a')).toBe('2')
  })

  it('lo tocado mientras se guarda queda sin guardar, y no dice "Guardado"', async () => {
    let terminar = (_: WriteResult) => {}
    acciones.saveThePlayerGoals.mockReturnValueOnce(new Promise<WriteResult>((resolve) => { terminar = resolve }))
    await tarjeta()
    await tocar(paso('Jugador a', '+'))
    await tocar(boton('Guardar goles'))
    await tocar(paso('Jugador b', '+'))
    await act(async () => terminar({ ok: true }))
    await tarjeta({ saved: { a: 1 } })
    expect(valor('Jugador b')).toBe('1')
    expect(host.textContent).not.toContain('Guardado')
    await tocar(boton('Guardar goles'))
    expect(acciones.saveThePlayerGoals).toHaveBeenLastCalledWith('s1', 3, 'm1', { a: 1, b: 1 })
    expect(host.textContent).toContain('Guardado')
  })

  it('el rechazo de la base queda a la vista, tal cual, y no sobrevive a otro resultado', async () => {
    acciones.saveThePlayerGoals.mockResolvedValueOnce({ ok: false, error: 'Sólo se anota con una fecha por equipos en juego.' })
    await tarjeta()
    await tocar(boton('Guardar goles'))
    expect(alerta()).toBe('Sólo se anota con una fecha por equipos en juego.')
    expect(host.textContent).not.toContain('Guardado')
    await tarjeta({ score: { A: 4, B: 1 } })
    expect(alerta()).toBeUndefined()
  })

  it('sin red, el aviso de siempre y lo cargado queda', async () => {
    acciones.saveThePlayerGoals.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await tarjeta()
    await tocar(paso('Jugador a', '+'))
    await tocar(boton('Guardar goles'))
    expect(alerta()).toBe('Sin conexión. Probá de nuevo.')
    expect(valor('Jugador a')).toBe('1')
  })

  it('en básquet: campos numéricos de 16 px o más y 44 px de alto, "Guardar puntos"', async () => {
    await tarjeta({ unit: 'puntos', score: { A: 40, B: 30 }, saved: { a: 12 } })
    expect(host.querySelector('h2')?.textContent).toBe('¿Quién hizo los puntos?')
    expect(campo('Jugador a').value).toBe('12')
    expect(campo('Jugador b').value).toBe('')
    expect(campo('Jugador a').getAttribute('inputmode')).toBe('numeric')
    expect(campo('Jugador a').className).toMatch(/h-\[(4[4-9]|[5-9]\d)px\]/)
    expect(campo('Jugador a').className).toMatch(/text-\[(1[6-9]|[2-9]\d)px\]/)
    await tipear(campo('Jugador b'), '30')
    await tocar(boton('Guardar puntos'))
    expect(acciones.saveThePlayerGoals).toHaveBeenCalledWith('s1', 3, 'm1', { a: 12, b: 30 })
  })

  it('en básquet, algo que no es un número no se guarda', async () => {
    await tarjeta({ unit: 'puntos' })
    await tipear(campo('Jugador a'), 'x')
    expect(alerta()).toBe('Sólo números.')
    expect(boton('Guardar puntos')?.disabled).toBe(true)
  })
})

describe('los goles junto al nombre', () => {
  it('cada quien los dice debajo del nombre; el invitado, junto a "invitado"; sin goles, como antes', async () => {
    await act(async () => {
      root.render(
        createElement(Equipos, {
          equipos: {
            A: [{ ...miembro('a'), goles: '2 goles' }, { ...miembro('g', true), goles: '1 gol' }],
            B: [miembro('b')],
          },
        }),
      )
    })
    expect(columna('A').textContent).toContain('Jugador a2 goles')
    expect(columna('A').textContent).toContain('invitado, 1 gol')
    expect(columna('B').textContent).toBe('Equipo B1Jugador b')
  })
})

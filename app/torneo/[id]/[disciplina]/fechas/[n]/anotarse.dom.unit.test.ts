// @vitest-environment jsdom
//
// La tarjeta del jugador en una fecha por link, en armado: quiénes se anotaron, cuántos van del
// cupo, y "Me anoto" o "Me bajo". Completa y sin lugar, no hay botón; si la base rechaza, el
// motivo sale en línea.
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Anotarse, type AnotarseProps } from './anotarse'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const setMySignup = vi.fn(async (..._args: unknown[]) => ({ ok: true }) as { ok: true } | { ok: false; error: string })
vi.mock('./actions', () => ({ setMySignup: (...args: unknown[]) => setMySignup(...args) }))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setMySignup.mockClear()
})

const nombres = (n: number, vos = false) =>
  Array.from({ length: n }, (_, i) => ({ name: `Jugador ${i + 1}`, vos: vos && i === 0 }))

function render(props: Partial<AnotarseProps>) {
  act(() =>
    root.render(
      createElement(Anotarse, {
        seasonId: 's1',
        matchdayId: 'm5',
        cap: 10,
        players: nombres(7),
        seat: 'free',
        ...props,
      }),
    ),
  )
}
const botones = () => [...host.querySelectorAll('button')]

describe('Anotarse', () => {
  it('con lugar y sin anotarme: "Anotados", "7 de 10", los nombres y "Me anoto"', async () => {
    render({})
    expect(host.textContent).toContain('Anotados')
    expect(host.textContent).toContain('7 de 10')
    expect(host.textContent).toContain('Jugador 7')
    expect(host.textContent).not.toContain('Completa')
    expect(botones().map((b) => b.textContent)).toEqual(['Me anoto'])

    await act(async () => botones()[0]!.click())
    expect(setMySignup).toHaveBeenCalledWith('s1', 'm5', true)
  })

  it('anotado: "Me bajo", aunque esté completa', async () => {
    render({ players: nombres(10, true), seat: 'playing' })
    expect(host.textContent).toContain('Completa')
    expect(host.querySelector('.marca-vos')?.textContent).toBe('Jugador 1')
    expect(botones().map((b) => b.textContent)).toEqual(['Me bajo'])

    await act(async () => botones()[0]!.click())
    expect(setMySignup).toHaveBeenCalledWith('s1', 'm5', false)
  })

  it('completa y sin anotarme: "Completa", "Ya no quedan lugares." y ningún botón', () => {
    render({ players: nombres(10) })
    expect(host.textContent).toContain('10 de 10')
    expect(host.textContent).toContain('Completa')
    expect(host.textContent).toContain('Ya no quedan lugares.')
    expect(botones()).toHaveLength(0)
  })

  it('si no juego este deporte: la lista, la línea y ningún botón', () => {
    render({ seat: 'otherSport' })
    expect(host.textContent).toContain('7 de 10')
    expect(host.textContent).toContain('No jugás este deporte en este torneo.')
    expect(botones()).toHaveLength(0)
  })

  it('sin asiento: sólo la lista', () => {
    render({ seat: null })
    expect(host.textContent).toContain('Jugador 1')
    expect(host.textContent).not.toContain('No jugás este deporte')
    expect(host.textContent).not.toContain('Ya no quedan lugares.')
    expect(botones()).toHaveLength(0)
  })

  it('si la base rechaza, el motivo sale en línea', async () => {
    setMySignup.mockResolvedValueOnce({ ok: false, error: 'La fecha está completa.' })
    render({})
    await act(async () => botones()[0]!.click())
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('La fecha está completa.')
  })
})

// @vitest-environment jsdom
//
// "Abrir fecha" con "Quién viene": a mano (como siempre, sin cupo) o por link, con un cupo que
// arranca en el plantel y, si se juega de a dos, se mueve de a dos.
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DisciplineId } from '@/core'
import { AbrirFecha } from './abrir'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const openNextMatchday = vi.fn(async (..._args: unknown[]) => ({ ok: true as const }))
vi.mock('../../actions', () => ({ openNextMatchday: (...args: unknown[]) => openNextMatchday(...args) }))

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
  openNextMatchday.mockClear()
})

function render(sideSize: 1 | 2, squadSize: number, teams?: boolean) {
  act(() =>
    root.render(
      createElement(AbrirFecha, { seasonId: 's1', disciplineId: 'd1' as DisciplineId, number: 3, sideSize, squadSize, teams }),
    ),
  )
}
const boton = (texto: RegExp) => [...host.querySelectorAll('button')].find((b) => texto.test(b.textContent ?? ''))!
const cupo = () => host.querySelector('[aria-label="Cupo"] span')?.textContent

describe('AbrirFecha — quién viene', () => {
  it('por defecto es "A mano" y abre sin cupo', async () => {
    render(2, 8)
    expect(boton(/^A mano$/).getAttribute('aria-checked')).toBe('true')
    expect(host.textContent).toContain('Quién viene')
    expect(host.querySelector('[aria-label="Cupo"]')).toBeNull()

    await act(async () => boton(/Abrir fecha 3/).click())

    expect(openNextMatchday).toHaveBeenCalledOnce()
    expect(openNextMatchday.mock.calls[0]).toHaveLength(3)
  })

  it('"Por link" muestra el cupo con el plantel y abre con lo que diga el stepper', async () => {
    render(1, 7)
    act(() => boton(/^Por link$/).click())
    expect(boton(/^Por link$/).getAttribute('aria-checked')).toBe('true')
    expect(cupo()).toBe('7')

    act(() => boton(/^\+$/).click())
    await act(async () => boton(/Abrir fecha 3/).click())

    expect(openNextMatchday.mock.calls[0]?.[3]).toBe(8)
  })

  it('de a dos, el cupo arranca par y se mueve de a dos', async () => {
    render(2, 9)
    act(() => boton(/^Por link$/).click())
    expect(cupo()).toBe('10')

    act(() => boton(/^\+$/).click())
    expect(cupo()).toBe('12')
    await act(async () => boton(/Abrir fecha 3/).click())

    expect(openNextMatchday.mock.calls[0]?.[3]).toBe(12)
  })

  it('por equipos (fútbol, básquet) el cupo arranca en 10 y se mueve de a uno', async () => {
    render(1, 14, true)
    act(() => boton(/^Por link$/).click())
    expect(cupo()).toBe('10')

    act(() => boton(/^\+$/).click())
    expect(cupo()).toBe('11')
    await act(async () => boton(/Abrir fecha 3/).click())

    expect(openNextMatchday.mock.calls[0]?.[3]).toBe(11)
  })

  it('el error de la base sale en línea', async () => {
    openNextMatchday.mockResolvedValueOnce({ ok: false, error: 'El cupo tiene que ser un número par.' } as never)
    render(2, 8)
    act(() => boton(/^Por link$/).click())
    await act(async () => boton(/Abrir fecha 3/).click())

    expect(host.querySelector('[role="alert"]')?.textContent).toBe('El cupo tiene que ser un número par.')
  })
})

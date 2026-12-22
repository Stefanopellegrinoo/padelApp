// @vitest-environment jsdom
//
// La tarjeta "Anotados" del armado de una fecha por link: cuántos van del cupo, "Completa" al
// llenarse, el link para anotarse (menú del sistema o copiar) y el cupo editable.
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Convocatoria } from './convocatoria'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const changeSignupCap = vi.fn(async (..._args: unknown[]) => ({ ok: true }) as { ok: true } | { ok: false; error: string })
vi.mock('./actions', () => ({ changeSignupCap: (...args: unknown[]) => changeSignupCap(...args) }))
// "Avisame cuando se llene" tiene su propio test (`avisame.dom.unit.test.ts`); acá sólo que está.
vi.mock('./avisame', () => ({ Avisame: () => createElement('i', { 'data-avisame': '' }) }))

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
  changeSignupCap.mockClear()
  delete (navigator as { share?: unknown }).share
})

function render(signed: number, cap = 10) {
  act(() =>
    root.render(
      createElement(Convocatoria, {
        seasonId: 's1',
        matchdayId: 'm5',
        matchdayNumber: 5,
        sport: 'Fútbol',
        sideSize: 1,
        token: 'abc',
        cap,
        signed,
      }),
    ),
  )
}
const boton = (texto: RegExp) => [...host.querySelectorAll('button')].find((b) => texto.test(b.textContent ?? ''))!
const URL_ESPERADA = () => `${location.origin}/unirse/abc?fecha=m5`

describe('Convocatoria', () => {
  it('dice "Anotados", "7 de 10" y un cuadradito por lugar, sin "Completa"', () => {
    render(7)
    expect(host.textContent).toContain('Anotados')
    expect(host.textContent).toContain('7 de 10')
    expect(host.querySelectorAll('[aria-hidden="true"] i')).toHaveLength(10)
    expect(host.textContent).not.toContain('Completa')
  })

  it('trae el botón del aviso al celular', () => {
    render(7)
    expect(host.querySelector('[data-avisame]')).not.toBeNull()
  })

  it('al llegar al cupo dice "Completa"', () => {
    render(10)
    expect(host.textContent).toContain('10 de 10')
    expect(host.textContent).toContain('Completa')
  })

  it('con menú de compartir manda el texto y el link a la fecha', () => {
    const share = vi.fn(async () => {})
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    render(7)

    act(() => boton(/Compartir link para anotarse/).click())

    expect(share).toHaveBeenCalledWith({ text: 'Anotate para la fecha 5 de Fútbol', url: URL_ESPERADA() })
  })

  it('sin menú de compartir copia el link y lo confirma', () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(7)

    act(() => boton(/Compartir link para anotarse/).click())

    expect(writeText).toHaveBeenCalledWith(URL_ESPERADA())
    expect(host.textContent).toContain('Copiado ✓')
  })

  it('cambiar el cupo llama a la acción con el valor nuevo', async () => {
    render(7)
    await act(async () => boton(/^\+$/).click())
    expect(changeSignupCap).toHaveBeenCalledWith('s1', 'm5', 5, 11)
  })

  it('si la base no deja bajar el cupo, el error sale en línea y el número vuelve', async () => {
    changeSignupCap.mockResolvedValueOnce({ ok: false, error: 'Ya hay 9 anotados.' })
    render(9, 9)
    await act(async () => boton(/^−$/).click())

    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Ya hay 9 anotados.')
    expect(host.textContent).toContain('9 de 9')
  })
})

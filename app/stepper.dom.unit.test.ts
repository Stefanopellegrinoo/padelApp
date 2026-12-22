// @vitest-environment jsdom
//
// El stepper suma y resta de a uno, salvo que pida otro paso (el cupo de una fecha de a dos va de a 2).
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Stepper } from './stepper'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
})

function Probe({ start, step }: { start: number; step?: number }) {
  const [value, setValue] = useState(start)
  return createElement(Stepper, { value, min: 4, max: 10, step, onChange: setValue })
}

const boton = (texto: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === texto)!
const valor = () => host.querySelector('span')?.textContent

describe('Stepper', () => {
  it('sin `step` sigue yendo de a uno', () => {
    act(() => root.render(createElement(Probe, { start: 6 })))
    act(() => boton('+').click())
    expect(valor()).toBe('7')
    act(() => boton('−').click())
    act(() => boton('−').click())
    expect(valor()).toBe('5')
  })

  it('con `step` 2 va de a dos y no pasa los topes', () => {
    act(() => root.render(createElement(Probe, { start: 6, step: 2 })))
    act(() => boton('+').click())
    expect(valor()).toBe('8')
    act(() => boton('+').click())
    expect(valor()).toBe('10')
    expect(boton('+').disabled).toBe(true)
    act(() => boton('−').click())
    act(() => boton('−').click())
    act(() => boton('−').click())
    expect(valor()).toBe('4')
    expect(boton('−').disabled).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import type { SeatVM } from './armado-state'
import { equiposDesactualizados, leerGoles, pasarDeEquipo, type EquiposVM } from './equipos-state'

const miembro = (entryId: string, guest = false) => ({ entryId, name: `Jugador ${entryId}`, guest, vos: false })
const asiento = (entryId: string, playing: boolean): SeatVM => ({ entryId, name: `Jugador ${entryId}`, playing })

const EQUIPOS: EquiposVM = { A: [miembro('a'), miembro('g', true)], B: [miembro('b')] }

describe('pasarDeEquipo: tocar a alguien lo pasa al otro equipo', () => {
  it('de A a B y de B a A, al final de la lista', () => {
    expect(pasarDeEquipo(EQUIPOS, { entryId: 'a', to: 'B' })).toEqual({ A: [miembro('g', true)], B: [miembro('b'), miembro('a')] })
    expect(pasarDeEquipo(EQUIPOS, { entryId: 'b', to: 'A' })).toEqual({ A: [miembro('a'), miembro('g', true), miembro('b')], B: [] })
  })

  it('dice a qué equipo va, no "dalo vuelta": reaplicado sobre una base que ya lo trae, no lo devuelve', () => {
    const movido = pasarDeEquipo(EQUIPOS, { entryId: 'a', to: 'B' })
    expect(pasarDeEquipo(movido, { entryId: 'a', to: 'B' })).toEqual(movido)
  })

  it('alguien que no está en ningún equipo no cambia nada', () => {
    expect(pasarDeEquipo(EQUIPOS, { entryId: 'x', to: 'A' })).toEqual(EQUIPOS)
  })
})

describe('equiposDesactualizados: cambió quién viene después de armar', () => {
  it('con los equipos al día, no', () => {
    expect(equiposDesactualizados([asiento('a', true), asiento('b', true), asiento('c', false)], EQUIPOS)).toBe(false)
  })

  it('alguien que viene y no tiene equipo', () => {
    expect(equiposDesactualizados([asiento('a', true), asiento('b', true), asiento('c', true)], EQUIPOS)).toBe(true)
  })

  it('alguien de un equipo que ya no viene', () => {
    expect(equiposDesactualizados([asiento('a', true), asiento('b', false)], EQUIPOS)).toBe(true)
  })

  it('sin equipos armados todavía no hay nada que volver a armar', () => {
    expect(equiposDesactualizados([asiento('a', true)], { A: [], B: [] })).toBe(false)
  })
})

describe('leerGoles: lo que se tipeó en un equipo', () => {
  it('vacío no es nada todavía', () => {
    expect(leerGoles('')).toBeNull()
    expect(leerGoles('  ')).toBeNull()
  })

  it('de 0 a 999', () => {
    expect(leerGoles('0')).toEqual({ goals: 0 })
    expect(leerGoles(' 12 ')).toEqual({ goals: 12 })
    expect(leerGoles('999')).toEqual({ goals: 999 })
  })

  it('lo que no son goles dice por qué', () => {
    expect(leerGoles('1000')).toEqual({ error: 'Los goles van de 0 a 999, sin decimales.' })
    expect(leerGoles('-1')).toEqual({ error: 'Sólo números.' })
    expect(leerGoles('2a')).toEqual({ error: 'Sólo números.' })
  })
})

import { describe, expect, it, vi, afterEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DisciplineId } from '@/core'
import { AbrirFecha, today } from './abrir'

/**
 * `today()` arma el `YYYY-MM-DD` que pide `<input type="date">` con los
 * componentes LOCALES. Lo que este test defiende es que no vuelva a
 * `toISOString()`: con huso negativo —Argentina es UTC-3— eso devuelve AYER
 * durante las últimas tres horas de cada día.
 *
 * El otro lado del mismo problema (que el default lo calculara el SERVIDOR, en
 * UTC, y diera MAÑANA) se cierra con el `useEffect` de `AbrirFecha`, que corre
 * sólo en el navegador. Eso no se puede pinchar acá: `renderToStaticMarkup` no
 * ejecuta efectos, que es justamente por qué el bug existía.
 */
describe('today', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('devuelve el día LOCAL, no el de UTC', () => {
    // 2026-08-24 22:30 en Argentina (UTC-3) ya es el 25 en UTC.
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-25T01:30:00.000Z'))
    const local = new Date()
    const esperado = `${local.getFullYear()}-${`${local.getMonth() + 1}`.padStart(2, '0')}-${`${local.getDate()}`.padStart(2, '0')}`

    expect(today()).toBe(esperado)
    // Y la red que importa: NO es el día de UTC salvo que la máquina esté en UTC.
    if (local.getTimezoneOffset() !== 0) {
      expect(today()).not.toBe(new Date().toISOString().slice(0, 10))
    }
  })

  it('rellena mes y día con cero a la izquierda', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 5, 12, 0, 0)) // 5 de enero, hora local
    expect(today()).toBe('2026-01-05')
  })
})

/**
 * Con 2+ deportes en la temporada, "Abrir fecha 3" a secas no dice de cuál: el
 * botón nombra el deporte. Con uno solo no hay nada que aclarar.
 */
describe('AbrirFecha — el texto del botón', () => {
  const botonDe = (sportName?: string) =>
    renderToStaticMarkup(
      createElement(AbrirFecha, { seasonId: 's1', disciplineId: 'd1' as DisciplineId, number: 3, sportName, sideSize: 2, squadSize: 8 }),
    )

  it('con deporte lo nombra, en un renglón propio y más chico', () => {
    // Al lado del selector de fecha no entra en uno: partido a propósito, no
    // cortado donde caiga. El texto (y el nombre accesible) sigue entero.
    const markup = botonDe('Ping pong')
    expect(markup.replace(/<[^>]+>/g, '')).toContain('Abrir fecha 3 de Ping pong')
    expect(markup).toMatch(/<span class="block[^"]*"> de Ping pong<\/span>/)
  })

  it('sin deporte queda como estaba', () => {
    expect(botonDe()).toContain('Abrir fecha 3<')
  })
})

/**
 * T18: el día se elige con el control de fecha de la app (`CampoFecha`), arriba y a lo ancho, y
 * no con el `<input type="date">` pelado al lado del botón, que en 320 px no entraba. El campo
 * nativo sigue ahí (transparente), con el mismo nombre accesible y 16 px.
 */
describe('Abrir fecha y armar el Masters — el día', () => {
  it('Abrir fecha: "Se juega el" con el día escrito, y el botón a lo ancho abajo', async () => {
    const markup = renderToStaticMarkup(
      createElement(AbrirFecha, { seasonId: 's1', disciplineId: 'd1' as DisciplineId, number: 3, sideSize: 2, squadSize: 8 }),
    )
    expect(markup).toMatch(/<input[^>]*type="date"[^>]*aria-label="Día de la fecha"/)
    expect(markup).toContain('Se juega el')
    expect(markup).toContain('Cambiar')
    expect(markup.indexOf('type="date"')).toBeLessThan(markup.indexOf('Abrir fecha 3'))
    expect(markup).toMatch(/<button[^>]*class="[^"]*w-full[^"]*"[^>]*>Abrir fecha 3/)
  })

  it('Armar el Masters: el mismo control, con su nombre', async () => {
    const { ArmarMasters } = await import('./[n]/masters')
    const markup = renderToStaticMarkup(createElement(ArmarMasters, { seasonId: 's1', disciplineId: 'd1' as DisciplineId }))
    expect(markup).toMatch(/<input[^>]*type="date"[^>]*aria-label="Día del Masters"/)
    expect(markup).toContain('Se juega el')
    expect(markup).toMatch(/<button[^>]*class="[^"]*w-full[^"]*"[^>]*>Armar el Masters/)
  })
})

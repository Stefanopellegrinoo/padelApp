import { describe, expect, it } from 'vitest'
import { defaultConfig, fichaSeed } from './config'
import { desempateLine, fichaLine, reglamento, type ReglamentoInput } from './reglamento'
import type { Modality, SportId } from './sports'

const seeded = (kind: SportId, squadSize: number, modality: Modality): ReglamentoInput => {
  const { config, pairSize, fixedTeams, allowsDraw, hasMasters, formatoDefault } = fichaSeed(kind, squadSize, modality)
  return { kind, pairSize, fixedTeams, allowsDraw, hasMasters, formatoDefault, config }
}
const byKey = (input: ReglamentoInput) => Object.fromEntries(reglamento(input).map((line) => [line.key, line.text]))

describe('reglamento', () => {
  it('Pádel de hoy: el párrafo de §6 de la spec, en presente, línea por línea', () => {
    expect(reglamento(seeded('PADEL', 8, 'ROTAN'))).toEqual([
      { key: 'modalidad', text: 'Parejas que rotan. La primera fecha se arma por nivel; después, por la tabla.' },
      { key: 'partido', text: 'Partidos a 1 set de 4 games, con ventaja de 2 y tie-break en 4-4.' },
      { key: 'fecha', text: 'Cada fecha se arma sola, según cuántos vengan.' },
      { key: 'puntos', text: 'Gana 10, segundo 6, tercero 3, cuarto 1.' },
      { key: 'temporada', text: '10 fechas, cuentan las 8 mejores.' },
      { key: 'desempate', text: 'Si empatan en puntos, gana el que iba mejor hace 3 fechas.' },
      { key: 'masters', text: 'Masters al final con los 4 mejores.' },
    ])
  })

  it('Ping pong individual: sets que se ganan por 2, primera fecha al azar y sin Masters', () => {
    expect(reglamento(seeded('PING_PONG', 6, 'INDIVIDUAL'))).toEqual([
      { key: 'modalidad', text: 'Individual. La primera fecha se arma al azar; después, por la tabla.' },
      { key: 'partido', text: 'Partidos al mejor de 3 sets de 11 puntos, se gana por 2.' },
      { key: 'fecha', text: 'Cada fecha se arma sola, según cuántos vengan.' },
      { key: 'puntos', text: 'Gana 10, segundo 7, tercero 5, cuarto 3, quinto 2, sexto 1.' },
      { key: 'temporada', text: '10 fechas, cuentan las 8 mejores.' },
      { key: 'desempate', text: 'Si empatan en puntos, gana el que iba mejor hace 3 fechas.' },
    ])
  })

  it('el set real se dice con su número (S6): tenis a 6', () => {
    expect(byKey(seeded('TENIS', 8, 'INDIVIDUAL')).partido).toBe(
      'Partidos a 1 set de 6 games, con ventaja de 2 y tie-break en 6-6.',
    )
  })

  it('los deportes nuevos dicen su unidad y su regla', () => {
    expect(byKey(seeded('FUTBOL_TENIS', 8, 'INDIVIDUAL')).partido).toBe('Partidos a 1 set de 15 puntos, se gana por 2.')
    expect(byKey(seeded('POOL', 8, 'INDIVIDUAL')).partido).toBe('Partidos a 1 set de 3 bolas.')
    expect(byKey(seeded('BEER_PONG', 8, 'FIJAS')).partido).toBe('Partidos a 1 set de 10 vasos.')
  })

  it('FIFA individual de 8: goles con empate y la cola de ceros que no suma', () => {
    const lines = byKey(seeded('FIFA', 8, 'INDIVIDUAL'))
    expect(lines.partido).toBe('Partidos a goles; se puede empatar.')
    expect(lines.puntos).toBe('Gana 10, segundo 7, tercero 5, cuarto 3, quinto 2, sexto 1; del séptimo para abajo no suman.')
    expect(lines).not.toHaveProperty('masters')
  })

  it('goles sin empate dice que siempre hay un ganador', () => {
    const input = { ...seeded('FIFA', 8, 'INDIVIDUAL'), allowsDraw: false }
    expect(byKey(input).partido).toBe('Partidos a goles, siempre con un ganador.')
  })

  it('torneo existente: sin firstFecha no inventa cómo se armó la primera fecha y respeta su formato de fecha', () => {
    const lines = byKey({
      kind: 'PADEL',
      pairSize: 2,
      fixedTeams: false,
      hasMasters: true,
      allowsDraw: false,
      formatoDefault: { kind: 'ROUND_ROBIN' },
      config: defaultConfig(8),
    })
    expect(lines.modalidad).toBe('Parejas que rotan.')
    expect(lines.fecha).toBe('Cada fecha, todos contra todos.')
    // Su formato no tiene `ventaja`: sigue siendo la regla con la que se armó.
    expect(lines.partido).toBe('Partidos a 1 set de 4 games.')
  })

  it('un deporte fuera del registro nunca tira: etiqueta genérica y games', () => {
    const lines = byKey({
      kind: 'TEJO',
      pairSize: 2,
      fixedTeams: true,
      hasMasters: false,
      allowsDraw: false,
      formatoDefault: { kind: 'AUTO' },
      config: defaultConfig(8),
    })
    expect(lines.modalidad).toBe('Parejas fijas.')
    expect(lines.partido).toBe('Partidos a 1 set de 4 games.')
  })

  it('la modalidad sale de la ficha del deporte: Ping pong fijas es "Dobles fijos"', () => {
    expect(byKey(seeded('PING_PONG', 8, 'FIJAS')).modalidad).toBe(
      'Dobles fijos. La primera fecha se arma al azar; después, por la tabla.',
    )
  })

  it('bordes de la temporada: cuentan todas y una sola fecha', () => {
    const base = seeded('PADEL', 8, 'ROTAN')
    const withSeason = (regularMatchdays: number, countBestOf: number) =>
      byKey({ ...base, config: { ...base.config, regularMatchdays, countBestOf } }).temporada
    expect(withSeason(10, 10)).toBe('10 fechas, cuentan todas.')
    expect(withSeason(1, 1)).toBe('1 fecha.')
  })

  it('el desempate de cada fecha se dice en singular y la fecha en grupos nombra los grupos', () => {
    const base = seeded('PADEL', 8, 'ROTAN')
    const lines = byKey({
      ...base,
      formatoDefault: { kind: 'GROUPS_KNOCKOUT', groups: 4, qualifiersPerGroup: 2 },
      config: { ...base.config, tiebreakSnapshotEvery: 1 },
    })
    expect(lines.fecha).toBe('Cada fecha, 4 grupos + llave.')
    expect(lines.desempate).toBe('Si empatan en puntos, gana el que iba mejor la fecha anterior.')
  })

  it('puntos: un solo puesto que suma, y ordinales más allá del décimo', () => {
    const base = seeded('PADEL', 8, 'ROTAN')
    const withPoints = (points: number[]) => byKey({ ...base, config: { ...base.config, points } }).puntos
    expect(withPoints([10, 0, 0])).toBe('Gana 10; del segundo para abajo no suman.')
    expect(withPoints([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])).toBe(
      'Gana 12, segundo 11, tercero 10, cuarto 9, quinto 8, sexto 7, séptimo 6, octavo 5, noveno 4, décimo 3, 11° 2, 12° 1.',
    )
  })
})

describe('desempateLine', () => {
  it('cada 1 es la fecha anterior; cada N, hace N fechas', () => {
    expect(desempateLine(1)).toBe('Si empatan en puntos, gana el que iba mejor la fecha anterior.')
    expect(desempateLine(3)).toBe('Si empatan en puntos, gana el que iba mejor hace 3 fechas.')
  })
})

describe('fichaLine', () => {
  it('la ficha en una línea: Pádel, Ping pong y FIFA', () => {
    expect(fichaLine(seeded('PADEL', 8, 'ROTAN'))).toBe(
      '1 set a 4 games · 10 fechas · cuentan las 8 mejores · Masters al final',
    )
    expect(fichaLine(seeded('PING_PONG', 6, 'INDIVIDUAL'))).toBe(
      'Mejor de 3 sets a 11 puntos · 10 fechas · cuentan las 8 mejores',
    )
    expect(fichaLine(seeded('FIFA', 8, 'INDIVIDUAL'))).toBe('A goles · 10 fechas · cuentan las 8 mejores')
  })

  it('bordes: cuentan todas, y una sola fecha no dice "1 fechas" ni cuáles cuentan', () => {
    const base = seeded('PADEL', 8, 'ROTAN')
    const withSeason = (regularMatchdays: number, countBestOf: number) =>
      fichaLine({ ...base, config: { ...base.config, regularMatchdays, countBestOf } })
    expect(withSeason(10, 10)).toBe('1 set a 4 games · 10 fechas · cuentan todas · Masters al final')
    expect(withSeason(1, 1)).toBe('1 set a 4 games · 1 fecha · Masters al final')
  })
})

describe('reglamento de bowling (S4)', () => {
  it('cada uno carga su total, gana el que más hizo y los empatados comparten', () => {
    expect(reglamento(seeded('BOWLING', 6, 'INDIVIDUAL'))).toEqual([
      { key: 'modalidad', text: 'Individual.' },
      { key: 'partido', text: 'Cada uno carga su total de pinos.' },
      { key: 'fecha', text: 'Cada fecha gana el que más hizo; los empatados comparten el puesto y los puntos.' },
      { key: 'puntos', text: 'Gana 10, segundo 7, tercero 5, cuarto 3, quinto 2, sexto 1.' },
      { key: 'temporada', text: '10 fechas, cuentan las 8 mejores.' },
      { key: 'desempate', text: 'Si empatan en puntos, gana el que iba mejor hace 3 fechas.' },
    ])
  })

  it('la ficha en una línea dice por pinos, no a goles', () => {
    expect(fichaLine(seeded('BOWLING', 6, 'INDIVIDUAL'))).toBe('Por pinos · 10 fechas · cuentan las 8 mejores')
  })
})

describe('reglamento por equipos (equipos.md, S3)', () => {
  it('fútbol: dos equipos que se arman ese día, ganar 3 y empatar 1 a cada jugador, los invitados no suman', () => {
    expect(reglamento(seeded('FUTBOL', 10, 'INDIVIDUAL'))).toEqual([
      { key: 'modalidad', text: 'Equipos que cambian cada fecha. La primera fecha se arma al azar; después, por la tabla.' },
      { key: 'partido', text: 'Un partido a goles; se puede empatar.' },
      { key: 'fecha', text: 'Cada fecha la juegan dos equipos que se arman ese día.' },
      { key: 'puntosEquipo', text: 'Ganar da 3 puntos a cada jugador; empatar, 1. Los invitados juegan pero no suman.' },
      { key: 'temporada', text: '10 fechas, cuentan las 8 mejores.' },
      { key: 'desempate', text: 'Si empatan en puntos, gana el que iba mejor hace 3 fechas.' },
    ])
  })

  it('básquet: sin empate, así que ni partido empatado ni línea de empatar', () => {
    const lines = byKey(seeded('BASQUET', 10, 'INDIVIDUAL'))
    expect(lines.partido).toBe('Un partido a puntos, siempre con un ganador.')
    expect(lines.puntosEquipo).toBe('Ganar da 3 puntos a cada jugador. Los invitados juegan pero no suman.')
    expect(lines.puntos).toBeUndefined()
  })

  it('perder se dice sólo si paga, y un punto va en singular', () => {
    const base = seeded('FUTBOL', 10, 'INDIVIDUAL')
    const withPoints = (win: number, draw: number, loss: number) =>
      byKey({ ...base, config: { ...base.config, teamPoints: { win, draw, loss } } }).puntosEquipo
    expect(withPoints(3, 2, 1)).toBe('Ganar da 3 puntos a cada jugador; empatar, 2; perder, 1. Los invitados juegan pero no suman.')
    expect(withPoints(1, 0, 0)).toBe('Ganar da 1 punto a cada jugador; empatar, 0. Los invitados juegan pero no suman.')
  })

  it('la ficha en una línea dice dos equipos por fecha', () => {
    expect(fichaLine(seeded('FUTBOL', 10, 'INDIVIDUAL'))).toBe('Dos equipos por fecha · 10 fechas · cuentan las 8 mejores')
  })
})

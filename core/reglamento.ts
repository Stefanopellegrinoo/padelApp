/**
 * El reglamento de UNA disciplina, en criollo (docs/torneos-deportes.md §6).
 *
 * Una sola función para las tres pantallas que lo cuentan —el paso 4 del
 * wizard, el "Así queda" de "Personalizar reglas" y la página Reglas—: así
 * nunca dicen cosas distintas. Todo sale de la config y de las palabras de la
 * ficha; nada se pregunta por el nombre del deporte.
 *
 * Puro y sin `app/`: los nombres del formato de la fecha se escriben acá en vez
 * de reusar `matchdayFormatLabel` (`app/format.ts`).
 */
import { MASTERS_SIZE } from './constants'
import { modalityLabel, modalityOf, unitOf } from './sports'
import { dayScoring } from './standings'
import { teamPointsOf } from './teams'
import type { MatchdayFormatSetting, SeasonConfig, SideSize } from './types'

export interface ReglamentoInput {
  kind: string
  pairSize: SideSize
  fixedTeams: boolean
  hasMasters: boolean
  allowsDraw: boolean
  formatoDefault: MatchdayFormatSetting
  config: SeasonConfig
}
/** `puntosEquipo` va en lugar de `puntos` en una fecha por equipos: no hay puestos, hay ganar, empatar y perder. */
export type ReglamentoKey =
  | 'modalidad'
  | 'partido'
  | 'fecha'
  | 'puntos'
  | 'puntosEquipo'
  | 'temporada'
  | 'desempate'
  | 'masters'
export interface ReglamentoLine {
  key: ReglamentoKey
  text: string
}

/** El reglamento de UNA disciplina. Las líneas van siempre en este orden; `masters` sólo con `hasMasters`. */
export function reglamento(input: ReglamentoInput): ReglamentoLine[] {
  const { config } = input
  const lines: ReglamentoLine[] = [
    { key: 'modalidad', text: modalidadText(input) },
    { key: 'partido', text: partidoText(input) },
    { key: 'fecha', text: fechaText(input.formatoDefault) },
    input.formatoDefault.kind === 'TEAMS'
      ? { key: 'puntosEquipo', text: puntosEquipoText(input) }
      : { key: 'puntos', text: puntosText(config.points) },
    { key: 'temporada', text: temporadaText(config) },
    { key: 'desempate', text: desempateLine(config.tiebreakSnapshotEvery) },
  ]
  if (input.hasMasters) lines.push({ key: 'masters', text: `Masters al final con los ${MASTERS_SIZE} mejores.` })
  return lines
}

/** La frase de desempate, compartida con la ayuda del stepper "Desempate" de la hoja. */
export function desempateLine(every: number): string {
  const when = every === 1 ? 'la fecha anterior' : `hace ${every} fechas`
  return `Si empatan en puntos, gana el que iba mejor ${when}.`
}

/** La ficha en una línea, para la tarjeta del paso 3: "1 set a 4 games · 10 fechas · cuentan las 8 mejores · Masters al final". */
export function fichaLine(input: ReglamentoInput): string {
  const { config, kind } = input
  const format = config.matchFormat
  const sets = format.setsToWin === 1 ? '1 set' : `Mejor de ${2 * format.setsToWin - 1} sets`
  const parts = [
    input.formatoDefault.kind === 'RANKING'
      ? `Por ${unitOf(kind, format)}`
      : input.formatoDefault.kind === 'TEAMS'
        ? 'Dos equipos por fecha'
        : format.openScore
        ? 'A goles'
        : format.resultado === true
          ? 'Gana, pierde o tablas'
          : `${sets} a ${format.gamesPerSet} ${unitOf(kind, format)}`,
    fechasText(config.regularMatchdays),
    config.regularMatchdays === 1 ? null : cuentanText(config),
    input.hasMasters ? 'Masters al final' : null,
  ]
  return parts.filter((part) => part !== null).join(' · ')
}

function modalidadText({ kind, pairSize, fixedTeams, config, formatoDefault }: ReglamentoInput): string {
  const label = `${modalityLabel(kind, modalityOf(pairSize, fixedTeams))}.`
  // Sin `firstFecha` (torneo anterior a la ficha) no se inventa cómo se armó la primera fecha.
  // Por ranking (bowling) no hay nada que armar: cada uno juega su línea.
  if (config.firstFecha === undefined || formatoDefault.kind === 'RANKING') return label
  const how = config.firstFecha === 'NIVEL' ? 'por nivel' : 'al azar'
  return `${label} La primera fecha se arma ${how}; después, por la tabla.`
}

function partidoText({ kind, allowsDraw, config, formatoDefault }: ReglamentoInput): string {
  const format = config.matchFormat
  if (formatoDefault.kind === 'RANKING') return `Cada uno carga su total de ${unitOf(kind, format)}.`
  if (formatoDefault.kind === 'TEAMS') {
    const unit = unitOf(kind, format)
    return allowsDraw ? `Un partido a ${unit}; se puede empatar.` : `Un partido a ${unit}, siempre con un ganador.`
  }
  if (format.openScore) {
    return allowsDraw ? 'Partidos a goles; se puede empatar.' : 'Partidos a goles, siempre con un ganador.'
  }
  if (format.resultado === true) {
    if (!allowsDraw) return 'Cada partida, siempre con un ganador.'
    const { win, draw } = dayScoring(true)
    return `Cada partida: gana, pierde o tablas. En la tabla de la fecha, victoria ${win} puntos y tablas ${draw}.`
  }
  const sets = format.setsToWin === 1 ? 'a 1 set' : `al mejor de ${2 * format.setsToWin - 1} sets`
  const n = format.gamesPerSet
  const byTwo = format.ventaja === true
    ? `, con ventaja de 2 y tie-break en ${n}-${n}`
    : format.tieBreak ? '' : ', se gana por 2'
  return `Partidos ${sets} de ${format.gamesPerSet} ${unitOf(kind, format)}${byTwo}.`
}

function fechaText(formato: MatchdayFormatSetting): string {
  if (formato.kind === 'AUTO') return 'Cada fecha se arma sola, según cuántos vengan.'
  if (formato.kind === 'ROUND_ROBIN') return 'Cada fecha, todos contra todos.'
  if (formato.kind === 'RANKING') return 'Cada fecha gana el que más hizo; los empatados comparten el puesto y los puntos.'
  if (formato.kind === 'TEAMS') return 'Cada fecha la juegan dos equipos que se arman ese día.'
  return `Cada fecha, ${formato.groups} grupos + llave.`
}

const ORDINALS = ['primero', 'segundo', 'tercero', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno', 'décimo']
/** Del índice 0 del primer puesto; pasado el décimo, "11°". */
const ordinalOf = (index: number): string => ORDINALS[index] ?? `${index + 1}°`

function puntosText(points: number[]): string {
  const firstZero = points.findIndex((value) => value <= 0)
  const paying = firstZero === -1 ? points.length : firstZero
  const winners = points.slice(1, paying).map((value, i) => `, ${ordinalOf(i + 1)} ${value}`)
  const tail = firstZero === -1 ? '' : `; del ${ordinalOf(firstZero)} para abajo no suman`
  return `Gana ${points[0] ?? 0}${winners.join('')}${tail}.`
}

const puntosDe = (value: number): string => (value === 1 ? '1 punto' : `${value} puntos`)

/** Ganar siempre; empatar sólo si el deporte empata; perder sólo si paga. */
function puntosEquipoText({ allowsDraw, config }: ReglamentoInput): string {
  const { win, draw, loss } = teamPointsOf(config)
  const parts = [
    `Ganar da ${puntosDe(win)} a cada jugador`,
    allowsDraw ? `empatar, ${draw}` : null,
    loss > 0 ? `perder, ${loss}` : null,
  ]
  return `${parts.filter((part) => part !== null).join('; ')}. Los invitados juegan pero no suman.`
}

const fechasText = (count: number): string => (count === 1 ? '1 fecha' : `${count} fechas`)
const cuentanText = ({ regularMatchdays, countBestOf }: SeasonConfig): string =>
  countBestOf === regularMatchdays ? 'cuentan todas' : `cuentan las ${countBestOf} mejores`

function temporadaText(config: SeasonConfig): string {
  if (config.regularMatchdays === 1) return '1 fecha.'
  return `${fechasText(config.regularMatchdays)}, ${cuentanText(config)}.`
}

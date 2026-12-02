import { describe, it, expect } from 'vitest'
import { MAX_SIGNUP_CAP, defaultSignupCap, signupCapError } from './signup'

describe('signupCapError', () => {
  it('accepts a cap that reaches the floor and is even, in pairs', () => {
    expect(signupCapError(4, 2)).toBeNull()
    expect(signupCapError(10, 2)).toBeNull()
  })

  it('accepts an odd cap when sides are of one', () => {
    expect(signupCapError(2, 1)).toBeNull()
    expect(signupCapError(7, 1)).toBeNull()
  })

  it('rejects a cap below the floor of the discipline', () => {
    expect(signupCapError(2, 2)).toBe('El cupo tiene que ser de 4 jugadores o más.')
    expect(signupCapError(1, 1)).toBe('El cupo tiene que ser de 2 jugadores o más.')
  })

  it('rejects an odd cap when sides are pairs', () => {
    expect(signupCapError(5, 2)).toBe('El cupo tiene que ser un número par.')
  })

  it('rejects a cap that is not a whole number', () => {
    expect(signupCapError(4.5, 1)).toBe('El cupo tiene que ser un número entero.')
    expect(signupCapError(Number.NaN, 2)).toBe('El cupo tiene que ser un número entero.')
  })

  it('accepts the ceiling and rejects anything above it', () => {
    expect(MAX_SIGNUP_CAP).toBe(64)
    expect(signupCapError(64, 2)).toBeNull()
    expect(signupCapError(65, 1)).toBe('El cupo puede ser de 64 jugadores como mucho.')
    expect(signupCapError(66, 2)).toBe('El cupo puede ser de 64 jugadores como mucho.')
  })
})

describe('defaultSignupCap', () => {
  it('uses the squad size when it is already a valid cap', () => {
    expect(defaultSignupCap(10, 2)).toBe(10)
    expect(defaultSignupCap(7, 1)).toBe(7)
  })

  it('rounds an odd squad up to the next even cap when sides are pairs', () => {
    expect(defaultSignupCap(9, 2)).toBe(10)
  })

  it('lifts a squad below the floor up to the floor', () => {
    expect(defaultSignupCap(2, 2)).toBe(4)
    expect(defaultSignupCap(3, 2)).toBe(4)
    expect(defaultSignupCap(1, 1)).toBe(2)
  })

  it('never goes above the ceiling', () => {
    expect(defaultSignupCap(80, 2)).toBe(MAX_SIGNUP_CAP)
    expect(defaultSignupCap(65, 1)).toBe(MAX_SIGNUP_CAP)
  })
})

describe('defaultSignupCap por equipos (equipos.md, S3)', () => {
  it('sugiere 10, sea cual sea el plantel, y sin la regla del par', () => {
    expect(defaultSignupCap(6, 1, true)).toBe(10)
    expect(defaultSignupCap(15, 1, true)).toBe(10)
    expect(signupCapError(11, 1)).toBeNull()
  })

  it('sin equipos sigue siendo el plantel', () => {
    expect(defaultSignupCap(7, 1)).toBe(7)
    expect(defaultSignupCap(7, 1, false)).toBe(7)
  })
})

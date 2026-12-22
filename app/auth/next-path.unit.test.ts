import { describe, expect, it } from 'vitest'
import { afterLogin, safeNextPath } from './next-path'

// Este módulo no tenía tests, y es el que decide a dónde va alguien con una
// sesión recién creada. Se equivoca de dos maneras: mandándolo afuera de la app
// (redirector abierto) o dejándolo en la pantalla del que no tiene cuenta.

describe('safeNextPath', () => {
  it('deja pasar una ruta de la propia app', () => {
    expect(safeNextPath('/torneo/abc')).toBe('/torneo/abc')
    expect(safeNextPath('/unirse/token123')).toBe('/unirse/token123')
  })

  it('rechaza una URL absoluta a otro sitio', () => {
    expect(safeNextPath('https://el-atacante.com/robo')).toBe('/')
  })

  // El caso que parece una ruta y no lo es: el navegador resuelve `//host` como
  // `https://host`, así que sin esta guarda el login es un redirector abierto.
  it('rechaza el protocol-relative, que parece una ruta', () => {
    expect(safeNextPath('//el-atacante.com/robo')).toBe('/')
  })

  // El mismo truco con barra invertida: el navegador normaliza `\` a `/`, así
  // que `/\host` termina siendo `//host`. Pasaba la guarda vieja, que sólo
  // miraba que no empezara con `//`.
  it('rechaza la barra invertida, que el navegador lee como `//`', () => {
    expect(safeNextPath('/\\el-atacante.com/robo')).toBe('/')
    expect(safeNextPath('/\\/el-atacante.com')).toBe('/')
    expect(safeNextPath('\\\\el-atacante.com')).toBe('/')
  })

  // `..` no cambia de sitio, pero resuelto deja un path `//host`: el router de
  // Next lo reusa como URL y ahí sí es otro sitio.
  it('rechaza los .. que, resueltos, dejan un path //host', () => {
    expect(safeNextPath('/..//el-atacante.com')).toBe('/')
    expect(safeNextPath('/%2e%2e//el-atacante.com')).toBe('/')
    expect(safeNextPath('/torneos/../..//el-atacante.com')).toBe('/')
  })

  it('no rompe el login con algo que ni siquiera es una URL', () => {
    expect(safeNextPath('//%%')).toBe('/')
    expect(safeNextPath('/\\%%')).toBe('/')
  })

  it('deja pasar query y hash de una ruta propia', () => {
    expect(safeNextPath('/torneo/abc?x=1#y')).toBe('/torneo/abc?x=1#y')
  })

  // El backslash abre la misma puerta: el navegador normaliza `\` a `/`, así que
  // `/\evil.com` se resuelve como `//evil.com` (protocol-relative) y el login
  // vuelve a ser un redirector abierto.
  it('rechaza el backslash, que el browser normaliza a slash', () => {
    expect(safeNextPath('/\\evil.com')).toBe('/')
  })

  // El parser de URL del navegador borra tabs y saltos de línea antes de
  // resolver: `/<TAB>/evil.com` termina siendo `//evil.com`.
  it('rechaza el tab o salto de línea que el browser borra', () => {
    expect(safeNextPath('/\t/evil.com')).toBe('/')
    expect(safeNextPath('/\n/evil.com')).toBe('/')
  })

  it('rechaza lo que no es un string', () => {
    expect(safeNextPath(null)).toBe('/')
    expect(safeNextPath(undefined)).toBe('/')
  })
})

describe('afterLogin', () => {
  // El defecto que lo trajo: entrar con Google desde `/login` dejaba en la
  // landing, que es la pantalla para el que TODAVÍA NO tiene cuenta. El login
  // con contraseña ya hacía lo correcto; el callback de OAuth no, y nadie lo
  // vio porque sin credenciales de Google ese camino no se podía recorrer.
  it('manda a Mis torneos cuando no hay destino', () => {
    expect(afterLogin('/')).toBe('/torneos')
    expect(afterLogin(null)).toBe('/torneos')
    expect(afterLogin('')).toBe('/torneos')
  })

  // Quien llega por un link de invitación tiene que volver a la invitación: si
  // no, entra y queda varado sin haber reclamado su lugar.
  it('respeta el destino de un link de invitación', () => {
    expect(afterLogin('/unirse/token123')).toBe('/unirse/token123')
  })

  it('manda a Mis torneos, no afuera, cuando el destino es hostil', () => {
    expect(afterLogin('https://el-atacante.com/robo')).toBe('/torneos')
    expect(afterLogin('//el-atacante.com/robo')).toBe('/torneos')
  })
})

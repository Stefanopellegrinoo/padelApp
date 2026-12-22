// @vitest-environment jsdom
//
// La política de privacidad con la cara del prototipo: el título en el bloque de arriba y el texto
// largo a 17 px. Su "Volver" sigue sin destino fijo: desanda a donde estabas (el registro, el menú
// de tu cuenta) y, si entraste directo, va a `/`.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PrivacidadPage from './page'

function pantalla(): HTMLElement {
  const main = document.createElement('div')
  main.innerHTML = renderToStaticMarkup(PrivacidadPage())
  return main
}

describe('/privacidad', () => {
  it('el título va en el bloque de arriba, con el Volver que desanda', () => {
    const header = pantalla().querySelector('header')!
    expect(header.querySelector('h1')?.textContent).toBe('Política de privacidad')
    const volver = header.querySelector('a')!
    expect(volver.getAttribute('href')).toBe('/')
    expect(volver.textContent).toBe('Volver')
  })

  it('las cuatro partes, en texto de 17 px, y el link a borrar la cuenta', () => {
    const page = pantalla()
    expect([...page.querySelectorAll('h2')].map((h2) => h2.textContent)).toEqual([
      'Qué datos guardamos',
      'Para qué',
      'Quién los ve',
      'Borrar tu cuenta',
    ])
    for (const lista of page.querySelectorAll('ul')) expect(lista.className).toContain('text-[17px]')
    expect(page.querySelector('a[href="/cuenta/borrar"]')?.textContent).toBe('Borrar cuenta')
  })

  it('quien tenga tu link de amistad ve tu nombre, y el link se puede cambiar', () => {
    expect(pantalla().textContent).toContain(
      'Quien tenga tu link de amistad ve tu nombre. Si lo cambiás, el de antes deja de andar.',
    )
  })

  // odd/tasks/convocatorias.md, T4: el aviso al celular guarda la dirección de notificaciones.
  it('si activás los avisos, guarda la dirección de notificaciones, y se va con la cuenta', () => {
    const page = pantalla()
    const datos = [...page.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === 'Qué datos guardamos')!
    expect(datos.textContent).toContain(
      'Si activás los avisos al celular, la dirección de notificaciones de tu navegador, para mandártelos. Se borra si borrás tu cuenta.',
    )
  })

  // odd/tasks/amigos-faciles.md, T8, S8: el buscador por @usuario y cómo salir de él.
  it('te encuentran por tu @usuario, ven sólo tu nombre y tu @usuario, y lo podés apagar', () => {
    expect(pantalla().textContent).toContain(
      'Cualquiera con cuenta te puede encontrar en el buscador por tu @usuario, y ve sólo tu nombre y tu @usuario. Si no querés, apagá «Que me encuentren por mi usuario» en tu perfil.',
    )
  })
})

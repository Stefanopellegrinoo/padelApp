'use server'

import { redirect } from 'next/navigation'
import { setMyAttendance } from '@/db/matchday'
import { notifyIfFull } from '@/db/push'
import { matchdayPathOf, seasonHeaderOrNull, seasonMatchdaysOf } from '@/db/read'
import { serverClient } from '@/db/server'

// Server Action llana, sin useActionState: la pantalla entera es un Server
// Component (Step 3), así que no hay estado de cliente donde volcar un error.
// Si el reclamo falla, se vuelve a la misma pantalla con el motivo en la URL.
//
// Con `fecha` (el link para anotarse, odd/tasks/convocatorias.md), elegir el
// nombre también anota en esa fecha, en el mismo paso.
export async function claimSeat(form: FormData): Promise<void> {
  const token = String(form.get('token') ?? '')
  const entryId = String(form.get('entryId') ?? '')
  const fecha = String(form.get('fecha') ?? '')

  const supabase = await serverClient()
  const { data: seasonId, error } = await supabase.rpc('claim_seat', {
    p_token: token,
    p_entry: entryId,
  })
  if (error !== null) {
    const keep = fecha === '' ? '' : `&fecha=${encodeURIComponent(fecha)}`
    redirect(`/unirse/${token}?selected=${entryId}&error=${encodeURIComponent(error.message)}${keep}`)
  }

  // `claim_seat` devuelve el uuid de la temporada, así que se va derecho a su
  // tabla — "Unirse OK → Tabla" en el handoff. Si por lo que sea no vino, Mis
  // torneos también lo deja adentro.
  if (seasonId === null) redirect('/torneos')

  if (fecha !== '') {
    // `fecha` viene del form: sólo vale si es una fecha de ESTE torneo. Si no
    // se puede leer, el asiento ya quedó: se sigue al torneo como siempre.
    const path = await Promise.all([seasonHeaderOrNull(supabase, seasonId), seasonMatchdaysOf(supabase, seasonId)])
      .then(([header, matchdays]) => matchdayPathOf(header, matchdays, fecha))
      .catch(() => null)
    if (path !== null) {
      // Anotarse puede no salir (completa, o no juega este deporte): igual cae
      // en la fecha, y la tarjeta de ahí dice por qué. Si salió y con esto se
      // llenó, avisa al organizador; el aviso no tira.
      await setMyAttendance(supabase, fecha, 'PLAYING').then(
        () => notifyIfFull(supabase, fecha),
        () => {},
      )
      redirect(path)
    }
  }

  redirect(`/torneo/${seasonId}`)
}

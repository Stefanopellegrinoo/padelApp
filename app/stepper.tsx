'use client'

/**
 * Un número con − y + de 44px: el wizard, la hoja "Personalizar reglas" y el resultado de un partido casual lo comparten.
 * El número va en la cara de marcador (`font-cond`), como los games del prototipo.
 *
 * Los botones llevan un borde de `muted` al 60 %: el relleno `chip` solo casi no se distingue de la
 * hoja (`surface-2`), blanca en claro y azul noche en oscuro. Así el borde da 3:1 contra el fondo en
 * los dos temas. Es una sombra interior y no un `border`, para que el botón siga midiendo 44.
 *
 * `step` es de a cuánto se mueve (de a uno si no se dice; el cupo de una fecha de a dos va de a 2).
 *
 * `label` nombra los botones y anuncia el número: hace falta cuando hay varios en la misma pantalla.
 */
export function Stepper({
  value,
  min,
  max,
  step = 1,
  label,
  onChange,
}: {
  value: number
  min: number
  max: number
  step?: number
  label?: string
  onChange: (next: number) => void
}) {
  const button =
    'h-[44px] w-[44px] shrink-0 rounded-btn bg-chip text-[18px] font-extrabold shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-muted)_60%,transparent)] disabled:opacity-40'
  return (
    <div className="flex shrink-0 items-center gap-2">
      <button type="button" className={button} disabled={value - step < min} aria-label={label && `Menos ${label}`} onClick={() => onChange(value - step)}>
        −
      </button>
      <span aria-live={label === undefined ? undefined : 'polite'} className="w-9 text-center font-cond text-[28px]">{value}</span>
      <button type="button" className={button} disabled={value + step > max} aria-label={label && `Más ${label}`} onClick={() => onChange(value + step)}>
        +
      </button>
    </div>
  )
}

import Link from "next/link"
import { cn } from "cn"

// Envoltorio para "toda la tarjeta es un link" (listados de /panel y /admin)
// con feedback táctil inmediato. Usar esto en vez de <Link><Card>...</Card></Link>
// a secas para que cualquier fila clickeable, presente o futura, se sienta
// igual de rápida al tocarla.
function CardLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "block touch-manipulation transition-transform duration-100 ease-out active:scale-[0.98] active:opacity-80",
        className
      )}
      {...props}
    />
  )
}

export { CardLink }

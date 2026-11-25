interface FieldErrorProps {
  id: string
  message: string | undefined
}

/** Mensaje de error debajo del control; se asocia con aria-describedby. */
export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null
  return (
    <p id={id} className="mt-1 text-xs text-danger">
      {message}
    </p>
  )
}

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { inicioGuardado, finGuardado, registrarFallo, limpiarFallo } from '../utils/sincronizacion'
import { fusionar, huella } from '../utils/fusionar'
import { Conflicto, type Versionado } from '../api/estado'

const INTERVALO_REVALIDACION = 60_000
const MAX_REINTENTOS_CONFLICTO = 3

interface Opciones<T, DTO> {
  nombre: string
  inicial: T | (() => T)
  cargar: () => Promise<Versionado<DTO>>
  guardar: (dto: DTO, version: string | null) => Promise<string | null | void>
  /** Casa los elementos de una lista al fusionar cambios de otro dispositivo. */
  clave?: (item: never) => string
  serializar: (estado: T) => DTO
  hidratar: (dto: DTO, actual: T) => T | null
  listo?: boolean
  alCambiar?: (estado: T) => void
  retardo?: number
}

export function useEstadoCompartido<T, DTO>({
  nombre,
  inicial,
  cargar,
  guardar,
  serializar,
  hidratar,
  listo = true,
  alCambiar,
  retardo = 800,
  clave,
}: Opciones<T, DTO>): [T, Dispatch<SetStateAction<T>>] {
  const [estado, setEstado] = useState<T>(inicial)

  const estadoRef = useRef(estado)
  const hidratadoRef = useRef(false)
  const saltarGuardadoRef = useRef(false)
  const tocadoRef = useRef(false)

  const versionRef = useRef(0)
  const guardadaRef = useRef(0)
  const pendienteDeGuardar = () => versionRef.current > guardadaRef.current

  // Lo último que se sabe del servidor y que el estado local ya incorpora: la
  // base contra la que se funde si otro dispositivo escribió entretanto.
  const servidorRef = useRef<Versionado<DTO | null>>({ valor: null, version: null })

  const fns = useRef({ cargar, guardar, serializar, hidratar, alCambiar, clave })
  useEffect(() => {
    fns.current = { cargar, guardar, serializar, hidratar, alCambiar, clave }
  })

  const enviarRef = useRef<() => Promise<void>>(async () => {})

  const enviar = useCallback(async (): Promise<void> => {
    inicioGuardado()
    const version = versionRef.current
    try {
      for (let intento = 0; ; intento++) {
        const dto = fns.current.serializar(estadoRef.current)
        try {
          const nueva = await fns.current.guardar(dto, servidorRef.current.version)
          servidorRef.current = { valor: dto, version: nueva ?? null }
          break
        } catch (err) {
          if (!(err instanceof Conflicto) || intento >= MAX_REINTENTOS_CONFLICTO) throw err
          const remoto = err.remoto as Versionado<DTO>
          const { clave: c, hidratar: h } = fns.current
          const fundido = fusionar(servidorRef.current.valor, dto, remoto.valor, c as ((x: unknown) => string) | undefined)
          servidorRef.current = remoto
          const siguiente = h(fundido, estadoRef.current)
          if (siguiente !== null && siguiente !== estadoRef.current) {
            estadoRef.current = siguiente
            saltarGuardadoRef.current = true
            setEstado(siguiente)
          }
        }
      }
      if (version > guardadaRef.current) guardadaRef.current = version
      limpiarFallo(nombre)
    } catch {
      registrarFallo(nombre, () => enviarRef.current())
    } finally {
      finGuardado()
    }
  }, [nombre])

  useEffect(() => { enviarRef.current = enviar }, [enviar])

  useEffect(() => {
    if (hidratadoRef.current || !listo) return
    let cancelado = false

    const subirLocal = () => { void enviar() }

    fns.current
      .cargar()
      .then((remoto) => {
        if (cancelado) return
        servidorRef.current = remoto
        if (tocadoRef.current) return subirLocal()
        const siguiente = fns.current.hidratar(remoto.valor, estadoRef.current)
        if (siguiente === null) return subirLocal()
        if (siguiente === estadoRef.current) return
        saltarGuardadoRef.current = true
        setEstado(siguiente)
      })
      .catch(() => {})
      .finally(() => { if (!cancelado) hidratadoRef.current = true })

    return () => { cancelado = true }
  }, [listo, enviar])

  const revalidar = useCallback(async () => {
    if (!hidratadoRef.current || pendienteDeGuardar()) return
    let remoto: Versionado<DTO>
    try {
      remoto = await fns.current.cargar()
    } catch {
      return
    }
    // Con cambios locales sin subir no se adopta: el guardado fundirá contra
    // la base que tenían, y si aquí se avanzara, pisaría lo remoto.
    if (pendienteDeGuardar()) return
    servidorRef.current = remoto
    const siguiente = fns.current.hidratar(remoto.valor, estadoRef.current)
    if (siguiente === null || siguiente === estadoRef.current) return
    const { serializar: ser } = fns.current
    if (huella(ser(siguiente)) === huella(ser(estadoRef.current))) return
    saltarGuardadoRef.current = true
    setEstado(siguiente)
  }, [])

  const temporizadorRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelarEspera = () => {
    if (temporizadorRef.current == null) return
    clearTimeout(temporizadorRef.current)
    temporizadorRef.current = null
  }

  // Los 800 ms de espera se pierden si el móvil cierra la app antes de que salten.
  // Al ocultarse la pestaña se manda ya lo que quede pendiente.
  const guardarYa = useCallback(() => {
    cancelarEspera()
    if (pendienteDeGuardar()) void enviar()
  }, [enviar])

  useEffect(() => {
    if (!listo) return
    const alVolver = () => { if (!document.hidden) void revalidar() }
    const alCambiarVisibilidad = () => (document.hidden ? guardarYa() : void revalidar())
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    window.addEventListener('pagehide', guardarYa)
    window.addEventListener('focus', alVolver)
    const t = setInterval(alVolver, INTERVALO_REVALIDACION)
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      window.removeEventListener('pagehide', guardarYa)
      window.removeEventListener('focus', alVolver)
      clearInterval(t)
    }
  }, [listo, revalidar, guardarYa])

  useEffect(() => {
    estadoRef.current = estado
    fns.current.alCambiar?.(estado)
    if (!hidratadoRef.current) return
    if (saltarGuardadoRef.current) { saltarGuardadoRef.current = false; return }
    temporizadorRef.current = setTimeout(() => {
      temporizadorRef.current = null
      void enviar()
    }, retardo)
    return cancelarEspera
  }, [estado, retardo, enviar])

  const cambiar = useCallback<Dispatch<SetStateAction<T>>>((accion) => {
    tocadoRef.current = true
    versionRef.current++
    setEstado(accion)
  }, [])

  return [estado, cambiar]
}

export default useEstadoCompartido

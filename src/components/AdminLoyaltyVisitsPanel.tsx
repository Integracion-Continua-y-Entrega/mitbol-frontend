import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import jsQR from 'jsqr'
import {
  registerLoyaltyVisit,
  validateLoyaltyIdentification,
} from '../services/adminLoyaltyApi'
import type {
  LoyaltyIdentificationValidation,
  LoyaltyVisitRegistration,
} from '../services/adminLoyaltyApi'

const QR_PAYLOAD_LENGTH = 61

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return iso
  }
}

function decodeQrFromImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth || img.width
        canvas.height = img.naturalHeight || img.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen en este navegador.'))
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const decoded = jsQR(imageData.data, imageData.width, imageData.height)
        if (!decoded?.data?.trim()) {
          reject(new Error('No se detectó ningún código QR legible en la imagen seleccionada.'))
          return
        }
        resolve(decoded.data.trim())
      } catch {
        reject(new Error('Ocurrió un error al leer la imagen del QR.'))
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('No se pudo cargar el archivo de imagen.'))
    }

    img.src = url
  })
}

export default function AdminLoyaltyVisitsPanel() {
  const [qrPayload, setQrPayload] = useState('')
  const [validating, setValidating] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [decodingImage, setDecodingImage] = useState(false)
  const [validation, setValidation] = useState<LoyaltyIdentificationValidation | null>(null)
  const [registration, setRegistration] = useState<LoyaltyVisitRegistration | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Escaneo con cámara compatible con Windows, Android e iOS vía jsQR
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const cameraSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setCameraActive(false)
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
    }
  }, [])

  useEffect(() => {
    if (!cameraActive) return

    let cancelled = false
    let rafId: number | null = null

    const startScan = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return

        video.srcObject = stream
        await video.play()

        const scanFrame = () => {
          if (cancelled || !videoRef.current || !canvasRef.current) return
          const v = videoRef.current
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const canvas = canvasRef.current
            canvas.width = v.videoWidth
            canvas.height = v.videoHeight
            const ctx = canvas.getContext('2d', { willReadFrequently: true })
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              })
              if (decoded?.data?.trim()) {
                setQrPayload(decoded.data.trim())
                setValidation(null)
                setRegistration(null)
                setError(null)
                stopCamera()
                return
              }
            }
          }
          rafId = window.requestAnimationFrame(scanFrame)
        }

        rafId = window.requestAnimationFrame(scanFrame)
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? err.message
              : 'No se pudo acceder a la cámara. Puedes subir una imagen del QR o pegar el código.'
          )
          stopCamera()
        }
      }
    }

    void startScan()

    return () => {
      cancelled = true
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [cameraActive])

  const cleanPayload = qrPayload.trim()
  const isLengthValid = cleanPayload.length === QR_PAYLOAD_LENGTH

  const handlePayloadChange = (value: string) => {
    setQrPayload(value)
    setValidation(null)
    setRegistration(null)
    setError(null)
  }

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setDecodingImage(true)
    setError(null)
    setValidation(null)
    setRegistration(null)
    try {
      const decoded = await decodeQrFromImageFile(file)
      setQrPayload(decoded)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el código QR de la imagen.')
    } finally {
      setDecodingImage(false)
    }
  }

  const handleValidate = async (e: FormEvent) => {
    e.preventDefault()
    if (!isLengthValid) {
      setError(`El código QR del cliente debe tener exactamente ${QR_PAYLOAD_LENGTH} caracteres.`)
      return
    }
    setValidating(true)
    setError(null)
    setRegistration(null)
    try {
      const res = await validateLoyaltyIdentification(cleanPayload)
      setValidation(res)
    } catch (err) {
      setValidation(null)
      setError(
        err instanceof Error ? err.message : 'No se pudo validar el código QR del cliente.'
      )
    } finally {
      setValidating(false)
    }
  }

  const handleRegisterVisit = async () => {
    if (!isLengthValid) {
      setError(`El código QR del cliente debe tener exactamente ${QR_PAYLOAD_LENGTH} caracteres.`)
      return
    }
    setRegistering(true)
    setError(null)
    try {
      const res = await registerLoyaltyVisit(cleanPayload)
      setRegistration(res)
      setValidation(null)
      setQrPayload('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la visita del cliente.')
    } finally {
      setRegistering(false)
    }
  }

  return (
    <section className="admin-loyalty-section" aria-labelledby="admin-visits-heading">
      <div className="admin-orders-header">
        <div>
          <h2 id="admin-visits-heading">Registro de visitas presenciales</h2>
          <p className="muted">
            Escanea el código QR temporal del cliente con cámara, sube una captura o pega el código. Solo se permite una visita por día natural.
          </p>
        </div>
        <div className="admin-order-actions">
          {cameraSupported && (
            <button
              type="button"
              className="btn-outlined"
              onClick={() => {
                setCameraError(null)
                if (cameraActive) {
                  stopCamera()
                } else {
                  setCameraActive(true)
                }
              }}
            >
              {cameraActive ? 'Cerrar cámara' : 'Escanear con cámara'}
            </button>
          )}
          <button
            type="button"
            className="btn-outlined"
            disabled={decodingImage}
            onClick={() => fileInputRef.current?.click()}
          >
            {decodingImage ? 'Leyendo QR…' : 'Subir imagen QR'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => void handleImageUpload(e)}
          />
        </div>
      </div>

      {cameraError && (
        <div className="notice error" role="alert">
          <p>{cameraError}</p>
        </div>
      )}

      {cameraActive && (
        <div className="loyalty-camera-box">
          <video ref={videoRef} className="loyalty-camera-video" playsInline muted />
          <canvas ref={canvasRef} hidden />
          <p className="muted">Apunta la cámara al código QR de «Mi lealtad» del cliente.</p>
        </div>
      )}

      <form className="loyalty-card" onSubmit={handleValidate}>
        <label className="form-field">
          <span>
            Código QR del cliente ({cleanPayload.length}/{QR_PAYLOAD_LENGTH} caracteres)
          </span>
          <input
            type="text"
            value={qrPayload}
            onChange={(e) => handlePayloadChange(e.target.value)}
            placeholder="Escanea el QR con cámara, sube una imagen o pega el código aquí"
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <div className="admin-order-actions">
          <button
            type="submit"
            className="btn-outlined"
            disabled={validating || registering || !cleanPayload}
          >
            {validating ? 'Validando QR…' : '1. Validar cliente'}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={validating || registering || !isLengthValid}
            onClick={() => void handleRegisterVisit()}
          >
            {registering ? 'Registrando visita…' : '2. Registrar visita'}
          </button>
          {qrPayload && (
            <button
              type="button"
              className="btn-inverted"
              disabled={validating || registering}
              onClick={() => handlePayloadChange('')}
            >
              Limpiar
            </button>
          )}
        </div>
      </form>

      {error && (
        <div className="notice error" role="alert">
          <p>{error}</p>
        </div>
      )}

      {validation && (
        <div className="loyalty-card loyalty-valid-box" role="status">
          <p className="eyebrow">Identificación válida</p>
          <h3>{validation.name}</h3>
          <p className="muted">
            Cuenta #{validation.account_id} · Vigente hasta {formatDateTime(validation.expires_at)}
          </p>
          <div className="admin-order-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={registering}
              onClick={() => void handleRegisterVisit()}
            >
              {registering ? 'Registrando visita…' : `Confirmar visita de ${validation.name}`}
            </button>
          </div>
        </div>
      )}

      {registration && (
        <div className="loyalty-card loyalty-success-box" role="status">
          <p className="eyebrow">Visita registrada correctamente</p>
          <h3>Total acumulado: {registration.total_visits} visita(s)</h3>
          <p className="muted">
            Cuenta #{registration.account_id} · Fecha operativa: <strong>{registration.visited_on}</strong> ({registration.restaurant_timezone}) · Registrada el {formatDateTime(registration.registered_at)}
          </p>

          {registration.rewards.length > 0 ? (
            <div className="loyalty-rewards-granted">
              <h4>Recompensa(s) emitida(s) en esta visita</h4>
              <ul>
                {registration.rewards.map((reward) => (
                  <li key={reward.reward_id}>
                    <strong>{reward.name}</strong> · Cupón #{reward.customer_coupon_id} · Vigente hasta{' '}
                    {formatDateTime(reward.expires_at)}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted">
              El progreso del cliente fue actualizado. Aún no alcanza una nueva meta en esta visita.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
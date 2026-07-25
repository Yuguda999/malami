import { useEffect, useState } from 'react'
import { api, type JoinInfo } from '../lib/api'
import { XIcon } from './icons'

// Classroom LAN mode: full-screen QR so students scan-to-join with their own phone
// browsers over local WiFi — one teacher device, one whole classroom, zero internet.
export function JoinQR({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<JoinInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.joinInfo().then(setInfo).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-app px-4 text-center">
      <button
        onClick={onClose}
        className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-white/10"
        aria-label="Close"
      >
        <XIcon size={20} />
      </button>

      <h2 className="text-xl font-semibold">Join the class</h2>
      <p className="max-w-xs text-[13px] text-muted">
        Open your phone camera and scan the QR — no internet needed, just the classroom WiFi.
      </p>

      {error && <p className="text-[13px] text-err">Couldn't load the QR: {error}</p>}

      {info && (
        <>
          <img
            src={`data:image/png;base64,${info.qr_png_base64}`}
            alt="QR code to join the class"
            className="h-64 w-64 rounded-2xl bg-white p-3"
          />
          <p className="rounded-lg bg-elev px-3 py-1.5 font-mono text-[13px] text-ink">{info.lan_url}</p>
        </>
      )}
    </div>
  )
}

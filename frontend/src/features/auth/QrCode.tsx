import { useMemo } from 'react'
import { encodeQr, qrSvgPath } from '@/lib/qr'

const QUIET_ZONE = 4

/** Drawn locally as SVG. Always black on white, whatever the theme, so phone cameras can read it. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { side, path } = useMemo(() => {
    const qr = encodeQr(value)
    return { side: qr.size + QUIET_ZONE * 2, path: qrSvgPath(qr.modules, QUIET_ZONE) }
  }, [value])
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges" className="mx-auto h-auto w-56 max-w-full rounded-md">
      <rect width={side} height={side} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}

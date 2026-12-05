import { useEffect } from 'react'
import { Circle, CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L, { type LatLngExpression } from 'leaflet'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

export interface MapCircle {
  id: string
  lat: number
  lng: number
  radius: number
  label?: string
}
export interface MapPoint {
  id: string
  lat: number
  lng: number
  /** CSS colour var name from the tokens, e.g. 'ok', 'absent', 'me' */
  tone: string
  label?: string
}

const cssVar = (name: string) =>
  typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()

const officeIcon = () =>
  L.divIcon({
    className: '',
    html: '<span style="display:block;width:20px;height:20px;border-radius:6px;background:var(--navy);border:3px solid var(--sf)"></span>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  })

function Fit({ bounds, center, zoom }: { bounds: [number, number][]; center: LatLngExpression; zoom: number }) {
  const map = useMap()
  const key = JSON.stringify(bounds)
  useEffect(() => {
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 17 })
    else map.setView(center, zoom)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

function Picker({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

/** OSM map: geofence circles (coral), office markers (navy), points by status, optional "you" dot. */
export function MapCard({
  circles = [],
  points = [],
  me,
  className,
  label,
  zoom = 16,
  showOffices = true,
  onPick,
}: {
  circles?: MapCircle[]
  points?: MapPoint[]
  me?: { lat: number; lng: number; accuracy?: number } | null
  className?: string
  label: string
  zoom?: number
  showOffices?: boolean
  /** Editing: a click on the map or dragging the office marker moves the centre. */
  onPick?: (lat: number, lng: number) => void
}) {
  const { t } = useTranslation()
  const all: [number, number][] = [
    ...circles.map((c) => [c.lat, c.lng] as [number, number]),
    ...points.map((p) => [p.lat, p.lng] as [number, number]),
    ...(me ? [[me.lat, me.lng] as [number, number]] : []),
  ]
  const center: LatLngExpression = all[0] ?? [30.0444, 31.2357]
  const coral = cssVar('coral') || 'currentColor'
  return (
    <div role="region" aria-label={label} className={cn('bg-map relative isolate min-h-80 overflow-hidden', className)}>
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={false}
        className="absolute inset-0 h-full w-full"
        attributionControl
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />
        {circles.map((c) => (
          <Circle
            key={c.id}
            center={[c.lat, c.lng]}
            radius={c.radius}
            pathOptions={{ color: coral, weight: 2, fillColor: coral, fillOpacity: 0.16 }}
          >
            {c.label && <Tooltip>{c.label}</Tooltip>}
          </Circle>
        ))}
        {showOffices &&
          circles.map((c) => (
            <Marker
              key={`o-${c.id}`}
              position={[c.lat, c.lng]}
              icon={officeIcon()}
              title={c.label ?? t('webMapOffice')}
              draggable={!!onPick}
              eventHandlers={
                onPick
                  ? {
                      dragend: (e) => {
                        const p = (e.target as L.Marker).getLatLng()
                        onPick(p.lat, p.lng)
                      },
                    }
                  : undefined
              }
            />
          ))}
        {points.map((p) => (
          <CircleMarker
            key={p.id}
            center={[p.lat, p.lng]}
            radius={7}
            pathOptions={{
              color: cssVar('sf') || 'white',
              weight: 2,
              fillColor: cssVar(p.tone) || coral,
              fillOpacity: 1,
            }}
          >
            {p.label && <Tooltip>{p.label}</Tooltip>}
          </CircleMarker>
        ))}
        {me && (
          <>
            {me.accuracy ? (
              <Circle
                center={[me.lat, me.lng]}
                radius={me.accuracy}
                pathOptions={{ stroke: false, fillColor: cssVar('me'), fillOpacity: 0.12 }}
              />
            ) : null}
            <CircleMarker
              center={[me.lat, me.lng]}
              radius={8}
              pathOptions={{ color: cssVar('sf') || 'white', weight: 3, fillColor: cssVar('me'), fillOpacity: 1 }}
            >
              <Tooltip>{t('webMapYou')}</Tooltip>
            </CircleMarker>
          </>
        )}
        {onPick && <Picker onPick={onPick} />}
        <Fit bounds={all} center={center} zoom={zoom} />
      </MapContainer>
    </div>
  )
}

'use client'

import { useRef, useState } from 'react'
import type { Cadre } from '@/lib/flipchart/analyse'

// Recadrage d'un dessin dans la photo : on déplace le cadre, on tire ses coins. Tout se fait au
// doigt comme à la souris (événements « pointer »).

const COTE_MIN = 0.04
type Prise = 'centre' | 'hg' | 'hd' | 'bg' | 'bd'

const COINS: { prise: Exclude<Prise, 'centre'>; classe: string; nom: string }[] = [
  { prise: 'hg', classe: '-left-3 -top-3 cursor-nwse-resize', nom: 'Coin haut gauche' },
  { prise: 'hd', classe: '-right-3 -top-3 cursor-nesw-resize', nom: 'Coin haut droit' },
  { prise: 'bg', classe: '-left-3 -bottom-3 cursor-nesw-resize', nom: 'Coin bas gauche' },
  { prise: 'bd', classe: '-right-3 -bottom-3 cursor-nwse-resize', nom: 'Coin bas droit' },
]

export function deplacer(depart: Cadre, prise: Prise, dx: number, dy: number): Cadre {
  if (prise === 'centre') {
    return {
      ...depart,
      x: Math.min(1 - depart.l, Math.max(0, depart.x + dx)),
      y: Math.min(1 - depart.h, Math.max(0, depart.y + dy)),
    }
  }
  let gauche = depart.x
  let haut = depart.y
  let droite = depart.x + depart.l
  let bas = depart.y + depart.h
  if (prise === 'hg' || prise === 'bg') gauche = Math.min(droite - COTE_MIN, Math.max(0, gauche + dx))
  else droite = Math.max(gauche + COTE_MIN, Math.min(1, droite + dx))
  if (prise === 'hg' || prise === 'hd') haut = Math.min(bas - COTE_MIN, Math.max(0, haut + dy))
  else bas = Math.max(haut + COTE_MIN, Math.min(1, bas + dy))
  return { x: gauche, y: haut, l: droite - gauche, h: bas - haut }
}

type Props = {
  titre: string
  photo: string
  cadre: Cadre | null
  onValider: (cadre: Cadre | null) => void
  onFermer: () => void
}

export default function Cadrage({ titre, photo, cadre: initial, onValider, onFermer }: Props) {
  const [cadre, setCadre] = useState<Cadre>(initial ?? { x: 0.3, y: 0.3, l: 0.4, h: 0.4 })
  const zone = useRef<HTMLDivElement>(null)
  const geste = useRef<{ prise: Prise; x: number; y: number; depart: Cadre } | null>(null)

  function debut(prise: Prise, e: React.PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    geste.current = { prise, x: e.clientX, y: e.clientY, depart: cadre }
  }
  function mouvement(e: React.PointerEvent) {
    const g = geste.current
    const boite = zone.current?.getBoundingClientRect()
    if (!g || !boite) return
    setCadre(deplacer(g.depart, g.prise, (e.clientX - g.x) / boite.width, (e.clientY - g.y) / boite.height))
  }
  const fin = () => {
    geste.current = null
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-900" role="dialog" aria-modal="true" aria-label={`Cadre du dessin « ${titre} »`}>
      <div className="px-4 py-3 text-white">
        <p className="font-semibold">Cadre du dessin « {titre || 'sans titre'} »</p>
        <p className="text-sm text-gray-300">Entourez le dessin seul, sans son titre : le participant devra le deviner.</p>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center px-4">
        <div ref={zone} className="relative max-h-full max-w-full select-none" style={{ touchAction: 'none' }}>
          <img src={photo} alt="Photo du flipchart" draggable={false} className="block max-h-[calc(100vh-11rem)] max-w-full" />
          <div
            data-cadre
            onPointerDown={(e) => debut('centre', e)}
            onPointerMove={mouvement}
            onPointerUp={fin}
            onPointerCancel={fin}
            className="absolute cursor-move border-2 border-amber-400 shadow-[0_0_0_9999px_rgba(17,24,39,0.55)]"
            style={{ left: `${cadre.x * 100}%`, top: `${cadre.y * 100}%`, width: `${cadre.l * 100}%`, height: `${cadre.h * 100}%` }}
          >
            {COINS.map((coin) => (
              <span
                key={coin.prise}
                data-coin={coin.prise}
                role="slider"
                aria-label={coin.nom}
                aria-valuenow={0}
                onPointerDown={(e) => debut(coin.prise, e)}
                onPointerMove={mouvement}
                onPointerUp={fin}
                onPointerCancel={fin}
                className={`absolute h-6 w-6 rounded-full border-2 border-white bg-amber-400 ${coin.classe}`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
        <button type="button" onClick={() => onValider(null)} className="mr-auto rounded-lg px-3 py-2 text-sm text-gray-200 underline">
          Pas de dessin
        </button>
        <button type="button" onClick={onFermer} className="rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white">
          Annuler
        </button>
        <button type="button" onClick={() => onValider(cadre)} className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-gray-900">
          Utiliser ce cadre
        </button>
      </div>
    </div>
  )
}

import type { Cadre } from './analyse'
import { nettoyerPixels } from './nettoyage'

// Préparation de la photo dans le navigateur : réduction, nettoyage du papier, découpe d'un dessin.

/** Plus grand côté de la photo de travail : assez pour découper un dessin net, léger pour un téléphone. */
const COTE_TRAVAIL = 2000
/** Plus grand côté de la photo envoyée à la lecture. */
const COTE_LECTURE = 1568
/** Plus grand côté d'un dessin découpé. */
const COTE_DESSIN = 640

export type Feuille = {
  /** Photo nettoyée, dans laquelle les dessins sont découpés. */
  toile: HTMLCanvasElement
  /** La même, en image affichable (pour le recadrage). */
  apercu: string
  /** Photo d'origine réduite, envoyée à la lecture. */
  pourLecture: string
}

function toile(largeur: number, hauteur: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(largeur))
  c.height = Math.max(1, Math.round(hauteur))
  return c
}

function reduire(source: CanvasImageSource, largeur: number, hauteur: number, cote: number): HTMLCanvasElement {
  const echelle = Math.min(1, cote / Math.max(largeur, hauteur))
  const c = toile(largeur * echelle, hauteur * echelle)
  const contexte = c.getContext('2d')!
  contexte.imageSmoothingQuality = 'high'
  contexte.drawImage(source, 0, 0, c.width, c.height)
  return c
}

export async function preparerFeuille(fichier: Blob): Promise<Feuille> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(fichier, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Ce fichier n’est pas une image lisible. Prenez la photo en JPEG ou en PNG.')
  }
  const travail = reduire(image, image.width, image.height, COTE_TRAVAIL)
  const pourLecture = reduire(image, image.width, image.height, COTE_LECTURE).toDataURL('image/jpeg', 0.85)
  image.close()

  const contexte = travail.getContext('2d', { willReadFrequently: true })!
  const donnees = contexte.getImageData(0, 0, travail.width, travail.height)
  nettoyerPixels(donnees.data, travail.width, travail.height)
  contexte.putImageData(donnees, 0, 0)
  return { toile: travail, apercu: travail.toDataURL('image/jpeg', 0.9), pourLecture }
}

/** Découpe un dessin dans la feuille nettoyée : PNG en data URL. */
export function decouper(feuille: Feuille, cadre: Cadre): string {
  const { toile: source } = feuille
  const x = Math.round(cadre.x * source.width)
  const y = Math.round(cadre.y * source.height)
  const l = Math.max(8, Math.round(cadre.l * source.width))
  const h = Math.max(8, Math.round(cadre.h * source.height))
  const echelle = Math.min(1, COTE_DESSIN / Math.max(l, h))
  const c = toile(l * echelle, h * echelle)
  const contexte = c.getContext('2d')!
  contexte.fillStyle = '#fff'
  contexte.fillRect(0, 0, c.width, c.height)
  contexte.imageSmoothingQuality = 'high'
  contexte.drawImage(source, x, y, l, h, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}

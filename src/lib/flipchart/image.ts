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
  /** Photo d'origine réduite, envoyée à la lecture des textes. */
  pourLecture: string
  /** La même, recouverte d'une grille graduée de 0 à 1000 : envoyée au repérage des dessins. */
  pourReperage: string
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

/** Trace sur la photo une grille graduée, dont le modèle se sert pour situer les dessins. */
function graduer(photo: HTMLCanvasElement): string {
  const c = toile(photo.width, photo.height)
  const contexte = c.getContext('2d')!
  contexte.drawImage(photo, 0, 0)
  const taille = Math.round(Math.max(c.width, c.height) / 70)
  contexte.font = `bold ${taille}px sans-serif`
  contexte.lineJoin = 'round'
  const ecrire = (texte: string, x: number, y: number) => {
    contexte.lineWidth = taille / 3
    contexte.strokeStyle = '#fff'
    contexte.strokeText(texte, x, y)
    contexte.fillStyle = '#003cc8'
    contexte.fillText(texte, x, y)
  }
  for (let i = 1; i < 10; i++) {
    const x = Math.round((c.width * i) / 10)
    const y = Math.round((c.height * i) / 10)
    contexte.fillStyle = 'rgba(0, 90, 255, 0.7)'
    contexte.fillRect(x, 0, 1, c.height)
    contexte.fillRect(0, y, c.width, 1)
    const graduation = String(i * 100)
    ecrire(graduation, x + 3, taille + 2)
    ecrire(graduation, x + 3, c.height - 4)
    ecrire(graduation, 3, y - 4)
    ecrire(graduation, c.width - contexte.measureText(graduation).width - 3, y - 4)
  }
  return c.toDataURL('image/jpeg', 0.85)
}

export async function preparerFeuille(fichier: Blob): Promise<Feuille> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(fichier, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Ce fichier n’est pas une image lisible. Prenez la photo en JPEG ou en PNG.')
  }
  const travail = reduire(image, image.width, image.height, COTE_TRAVAIL)
  const lecture = reduire(image, image.width, image.height, COTE_LECTURE)
  const pourLecture = lecture.toDataURL('image/jpeg', 0.85)
  const pourReperage = graduer(lecture)
  image.close()

  const contexte = travail.getContext('2d', { willReadFrequently: true })!
  const donnees = contexte.getImageData(0, 0, travail.width, travail.height)
  nettoyerPixels(donnees.data, travail.width, travail.height)
  contexte.putImageData(donnees, 0, 0)
  return { toile: travail, apercu: travail.toDataURL('image/jpeg', 0.9), pourLecture, pourReperage }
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

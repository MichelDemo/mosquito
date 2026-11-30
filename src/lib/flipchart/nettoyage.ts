// Nettoyage d'une photo de flipchart : le papier, gris et inégalement éclairé sur la photo,
// devient blanc ; les traits de feutre gardent leur couleur. Fonction pure sur les pixels RGBA,
// utilisée dans le navigateur (la photo n'a pas besoin de quitter le téléphone pour ça).

/**
 * Le papier d'un pavé est sa teinte médiane, canal par canal : un trait fin n'occupe jamais la
 * moitié d'un pavé, et un feutre vif (rouge, orange) peut être plus clair que le papier à l'ombre.
 */
const CENTILE_PAPIER = 0.5
/** Rapport au papier au-dessus duquel un pixel est rendu blanc. */
const SEUIL_BLANC = 0.9
const CONTRASTE = 1.4

/** Fond de papier estimé par pavés : pour chaque pavé et chaque canal, la teinte claire dominante. */
function fondParPaves(pixels: Uint8ClampedArray, largeur: number, hauteur: number, pave: number) {
  const colonnes = Math.ceil(largeur / pave)
  const lignes = Math.ceil(hauteur / pave)
  const fond = new Float32Array(colonnes * lignes * 3)
  const histogramme = new Uint32Array(256)
  for (let ly = 0; ly < lignes; ly++) {
    for (let cx = 0; cx < colonnes; cx++) {
      const x0 = cx * pave
      const y0 = ly * pave
      const x1 = Math.min(largeur, x0 + pave)
      const y1 = Math.min(hauteur, y0 + pave)
      const cible = Math.max(1, Math.floor((x1 - x0) * (y1 - y0) * CENTILE_PAPIER))
      for (let canal = 0; canal < 3; canal++) {
        histogramme.fill(0)
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) histogramme[pixels[(y * largeur + x) * 4 + canal]]++
        }
        let cumul = 0
        let valeur = 255
        for (let v = 0; v < 256; v++) {
          cumul += histogramme[v]
          if (cumul >= cible) {
            valeur = v
            break
          }
        }
        fond[(ly * colonnes + cx) * 3 + canal] = Math.max(valeur, 24)
      }
    }
  }

  // Un aplat de feutre remplit parfois tout un pavé : on prend le plus clair du voisinage,
  // puis on lisse, pour que le fond suive l'éclairage et non le dessin.
  const passe = (source: Float32Array, combiner: (valeurs: number[]) => number) => {
    const sortie = new Float32Array(source.length)
    for (let ly = 0; ly < lignes; ly++) {
      for (let cx = 0; cx < colonnes; cx++) {
        for (let canal = 0; canal < 3; canal++) {
          const valeurs: number[] = []
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const y = ly + dy
              const x = cx + dx
              if (y >= 0 && y < lignes && x >= 0 && x < colonnes) valeurs.push(source[(y * colonnes + x) * 3 + canal])
            }
          }
          sortie[(ly * colonnes + cx) * 3 + canal] = combiner(valeurs)
        }
      }
    }
    return sortie
  }
  const eclairci = passe(fond, (v) => Math.max(...v))
  const lisse = passe(eclairci, (v) => v.reduce((s, n) => s + n, 0) / v.length)
  return { fond: lisse, colonnes, lignes }
}

/** Nettoie les pixels sur place. */
export function nettoyerPixels(pixels: Uint8ClampedArray, largeur: number, hauteur: number): void {
  const pave = Math.max(16, Math.round(Math.max(largeur, hauteur) / 48))
  const { fond, colonnes, lignes } = fondParPaves(pixels, largeur, hauteur, pave)

  for (let y = 0; y < hauteur; y++) {
    // Position dans la grille des pavés, mesurée de centre à centre, pour interpoler le fond.
    const gy = Math.min(lignes - 1, Math.max(0, (y + 0.5) / pave - 0.5))
    const ya = Math.floor(gy)
    const yb = Math.min(lignes - 1, ya + 1)
    const py = gy - ya
    for (let x = 0; x < largeur; x++) {
      const gx = Math.min(colonnes - 1, Math.max(0, (x + 0.5) / pave - 0.5))
      const xa = Math.floor(gx)
      const xb = Math.min(colonnes - 1, xa + 1)
      const px = gx - xa
      const i = (y * largeur + x) * 4
      for (let canal = 0; canal < 3; canal++) {
        const haut = fond[(ya * colonnes + xa) * 3 + canal] * (1 - px) + fond[(ya * colonnes + xb) * 3 + canal] * px
        const bas = fond[(yb * colonnes + xa) * 3 + canal] * (1 - px) + fond[(yb * colonnes + xb) * 3 + canal] * px
        const papier = haut * (1 - py) + bas * py
        // Tout ce qui est presque aussi clair que le papier devient blanc ; le reste est un peu
        // assombri pour que les traits ressortent, chaque canal à part : la couleur est gardée.
        const clarte = Math.min(1, pixels[i + canal] / papier / SEUIL_BLANC)
        pixels[i + canal] = Math.round(255 * Math.pow(clarte, CONTRASTE))
      }
      pixels[i + 3] = 255
    }
  }
}

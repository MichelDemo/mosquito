import { ErreurAnalyse, interroger } from './analyse'
import { type Croquis, lireCroquis } from './sketchnote'

// Redessin d'un dessin de flipchart : le modèle de vision le décrit comme une liste de formes
// simples, que `rendreSketchnote` trace ensuite dans le style des pictogrammes.

const CONSIGNE = `Tu redessines au propre un dessin fait au feutre sur un flipchart, pour en faire un pictogramme de style « sketchnote » : contours épais, formes simples, aplats de couleur.

L'image montre un seul dessin (il peut être entouré d'un cadre rouge tracé à la main, et des bouts de texte d'un titre peuvent dépasser en bas ou en haut : ignore le cadre et ces textes).

Décris le dessin comme une liste de formes sur une grille de 100 × 100 (origine en haut à gauche, x vers la droite, y vers le bas). Le dessin doit occuper presque toute la grille (marge de 5 environ), centré, en gardant ses proportions.

Formes possibles :
- {"type":"ligne","points":[[x,y],...],"ferme":false,"lisse":true,"trait":"noir","epaisseur":"moyen","fond":null}
  Une ligne ou un contour passant par les points. "lisse": true pour une courbe, false pour des segments droits (angles nets). "ferme": true pour un contour fermé. "fond" colore l'intérieur d'un contour fermé. "trait": null pour un aplat sans contour.
- {"type":"ellipse","cx":50,"cy":50,"rx":20,"ry":20,"trait":"noir","epaisseur":"moyen","fond":"jaune"}
- {"type":"texte","texte":"?","x":50,"y":50,"taille":20,"couleur":"vert"} — seulement pour un signe ou un mot court qui fait partie du dessin (?, !, +, ✓, « ICI »). x,y = centre du texte, taille = hauteur des lettres.

Couleurs : "noir", "rouge", "orange", "jaune", "vert", "bleu", "gris", "blanc". Épaisseurs : "fin", "moyen", "gros".

Règles :
- Reste fidèle au dessin d'origine : mêmes éléments, mêmes positions relatives, mêmes couleurs de feutre. Ne rajoute aucun élément, n'en oublie pas, et n'utilise aucune couleur absente du dessin.
- Redresse et simplifie : cercles bien ronds (ellipse), rectangles d'aplomb, flèches nettes (une ligne pour la tige, une ligne en V pour la pointe).
- Les contours principaux sont en épaisseur "moyen" ou "gros", les détails en "fin".
- Une forme coloriée ou hachurée dans le dessin reçoit un "fond" de cette couleur. Une forme vide reste vide.
- Les formes sont dessinées dans l'ordre : mets les plus grandes d'abord.
- Entre 3 et 30 formes ; pour une courbe, 4 à 12 points suffisent.

Réponds uniquement en JSON, sans markdown : {"formes":[...]}`

/** `dessin` : data URL PNG du dessin découpé. */
export async function redessiner(dessin: string): Promise<Croquis> {
  const croquis = lireCroquis(await interroger(CONSIGNE, dessin, { max_tokens: 8000, reasoning_effort: 'low' }))
  if (!croquis) throw new ErreurAnalyse('Le redessin n’a rien donné pour ce dessin.')
  return croquis
}

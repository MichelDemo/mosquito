import { ErreurAnalyse, interroger } from './analyse'
import { type Croquis, lireCroquis } from './sketchnote'

// Redessin d'un dessin de flipchart : le modèle de vision le décrit comme une liste de formes
// de la charte des pictogrammes, que `rendreSketchnote` trace ensuite (traits pleins, aplats,
// ombres, cadre, ruban). Le modèle choisit QUOI dessiner ; le rendu décide COMMENT.

const CONSIGNE = `Tu redessines au propre un dessin fait au feutre sur un flipchart, pour en faire un pictogramme « sketchnote ». Tu ne produis pas d'image : tu décris le dessin comme une liste de formes, qu'un programme tracera au feutre (traits pleins, aplats décalés, ombres, cadre).

L'image montre un seul dessin. Il peut être entouré d'un cadre rouge tracé à la main, et des bouts de texte d'un titre peuvent dépasser en haut ou en bas : ignore le cadre et ces textes.

GRILLE : carré de 170 unités, origine en haut à gauche, x vers la droite, y vers le bas. Le sujet occupe la zone centrale, de 18 à 152 en x et de 18 à 146 en y ; il la remplit bien, centré, sans jamais en sortir.

COMPOSITION
- L'idée du dessin d'origine reste au centre et occupe la plus grande surface. Mêmes éléments, mêmes positions relatives.
- Tu peux ajouter AU PLUS un élément secondaire qui aide à comprendre le concept, jamais un second sujet. Dans le doute, n'ajoute rien.
- Si d'autres concepts de la même feuille sont proches de celui-ci, donne à ce dessin un élément qui le distingue.

COULEUR
- "couleur" : la couleur dominante du pictogramme, reprise du dessin d'origine : "orange", "bleu", "vert" ou "rouge". Si le dessin d'origine est tout en noir ou en gris, mets "jaune".
- Tous les contours sont à l'encre noire. La couleur sert aux aplats et à quelques traits d'accent. Le gris sert aux personnages et aux éléments de second plan.

FORMES (dessinées dans l'ordre : les plus grandes et celles de derrière d'abord)
- {"type":"contour","points":[[x,y],...],"lisse":true,"fond":"couleur","volume":true}
  Forme fermée quelconque. "lisse": true pour une forme arrondie, false pour une forme anguleuse (segments droits). 4 à 14 points.
- {"type":"ellipse","cx":85,"cy":80,"rx":40,"ry":40,"fond":"couleur","volume":true}
- {"type":"rectangle","x":40,"y":30,"l":80,"h":100,"fond":null,"plat":true}
  "plat": true pour un objet plat vu de face (document, tableau, écran, miroir, carte) : il reçoit une ombre portée.
- {"type":"bulle","cx":95,"cy":70,"rx":45,"ry":38,"queue":[40,120],"fond":"couleur","volume":true}
  Bulle de parole ou de pensée ; "queue" est la pointe.
- {"type":"trait","points":[[x,y],...],"lisse":true,"niveau":"secondaire","encre":"noir"}
  Ligne ouverte. "niveau" : "principal" (contour important), "secondaire", "detail" (lignes de texte, hachures, petits détails), "accent" (trait fort).
- {"type":"fleche","points":[[x,y],...],"lisse":false,"encre":"noir"}
  La pointe est au dernier point. 2 points pour une flèche droite, 3 à 5 points avec "lisse": true pour une flèche courbe.
- {"type":"coche","x":60,"y":50,"taille":18,"encre":"couleur"} — une coche ✓ centrée en x,y.
- {"type":"croix","x":60,"y":50,"taille":18,"encre":"couleur"} — une croix ✕ centrée en x,y.
- {"type":"profil","x":30,"y":40,"hauteur":80,"regard":"droite"}
  Visage de profil (front, nez, bouche, menton, œil). x,y = haut du front ; le visage s'étend sur "hauteur" vers le bas et regarde vers la droite ou la gauche. Utilise-le pour tout visage vu de côté.
- {"type":"personnage","x":85,"y":30,"hauteur":100}
  Buste vu de face : tête ronde et épaules. x = axe du personnage, y = sommet de la tête. Utilise-le pour toute silhouette de personne.
- {"type":"texte","texte":"ICI","x":85,"y":30,"taille":16,"encre":"noir"}
  Seulement si le dessin d'origine contient ce mot ou ce signe (STOP, ICI, ?, !, +). x,y = centre, taille = hauteur des capitales. Jamais le titre du concept.

VALEURS
- "fond" : "couleur" (ton clair de la couleur dominante), "vif" (ton soutenu, pour une petite forme pleine), "gris", "papier" (cache ce qui est derrière), ou null (forme vide).
- "volume": true pour l'objet principal quand il est rempli : il reçoit une ombre et un reflet. false pour les formes plates et les détails.
- "encre" : "noir", "couleur" ou "gris".
- "sol": true si le sujet est un objet posé debout (il reçoit un trait d'ombre au sol), false sinon.

RÈGLES
- Simplifie : 3 à 16 formes. Préfère les formes toutes faites (ellipse, rectangle, bulle, flèche, coche, croix, profil, personnage) à un contour ou à un trait quand elles conviennent.
- N'ajoute ni étoiles, ni cadre, ni ombres, ni reflets : le programme s'en charge.
- Une forme coloriée ou hachurée dans le dessin d'origine reçoit un "fond". Donne un "fond": "couleur" à la forme principale si elle est fermée.

Réponds uniquement en JSON, sans markdown :
{"couleur":"orange","sol":false,"formes":[...]}`

export type Contexte = { titre?: string; voisins?: string[] }

/** `dessin` : data URL PNG du dessin découpé. Le titre aide à comprendre le dessin ; il n'est jamais dessiné. */
export async function redessiner(dessin: string, contexte: Contexte = {}): Promise<Croquis> {
  const lignes = ['Voici le dessin.']
  if (contexte.titre) lignes.push(`Concept illustré : « ${contexte.titre} ».`)
  if (contexte.voisins?.length) lignes.push(`Autres concepts de la même feuille : ${contexte.voisins.map((v) => `« ${v} »`).join(', ')}.`)
  const croquis = lireCroquis(await interroger(CONSIGNE, dessin, { max_tokens: 8000, reasoning_effort: 'low' }, lignes.join('\n')))
  if (!croquis) throw new ErreurAnalyse('Le redessin n’a rien donné pour ce dessin.')
  return croquis
}

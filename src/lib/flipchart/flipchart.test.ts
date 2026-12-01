import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { associerCadres, type ConceptLu, extraireJson, lireAnalyse, lireCadre } from './analyse'
import { etatALImport, joursDesRelances, lireDemande } from './import'
import { nettoyerPixels } from './nettoyage'

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)])
const DESSIN = `data:image/png;base64,${PNG.toString('base64')}`
const complet = { t: 'Écoute', k: 'ecoute', d: 'd', s: 's', ok: 'ok', ko1: 'k1', ko2: 'k2', w: 'w', c: 'c' }

describe('lecture de la réponse du modèle', () => {
  it('convertit un cadre en fractions, sans marge, borné à la photo', () => {
    const cadre = lireCadre([100, 200, 400, 600])!
    assert.ok(Math.abs(cadre.x - 0.1) < 1e-9 && Math.abs(cadre.y - 0.2) < 1e-9)
    assert.ok(Math.abs(cadre.l - 0.3) < 1e-9 && Math.abs(cadre.h - 0.4) < 1e-9)
    assert.deepEqual(lireCadre([-50, 0, 1200, 1000]), { x: 0, y: 0, l: 1, h: 1 })
  })

  it('remet dans l’ordre un cadre donné à l’envers et refuse ce qui n’en est pas un', () => {
    assert.deepEqual(lireCadre([400, 600, 100, 200]), lireCadre([100, 200, 400, 600]))
    assert.equal(lireCadre([100, 100, 105, 400]), null)
    assert.equal(lireCadre([1, 2, 3]), null)
    assert.equal(lireCadre(['a', 2, 3, 4]), null)
    assert.equal(lireCadre(null), null)
  })

  it('garde les concepts titrés, nettoie les textes et tolère les champs absents', () => {
    const analyse = lireAnalyse({
      theme: '  Gestion   du temps ',
      concepts: [
        { t: ' Prioriser ', d: 'Choisir\nce qui compte.', cadre: [10, 10, 300, 300], inconnu: 1 },
        { t: '', d: 'sans titre' },
        'pas un objet',
        { t: 'Déléguer', cadre: 'nulle part' },
      ],
    })
    assert.equal(analyse.theme, 'Gestion du temps')
    assert.deepEqual(analyse.concepts.map((c) => c.t), ['Prioriser', 'Déléguer'])
    assert.equal(analyse.concepts[0].d, 'Choisir ce qui compte.')
    assert.equal(analyse.concepts[0].k, '')
    assert.equal(analyse.concepts[1].cadre, null)
    assert.deepEqual(lireAnalyse('n’importe quoi'), { theme: '', concepts: [] })
  })
})

describe('réponse coupée', () => {
  const entier = '{"theme":"T","concepts":[{"t":"Un","d":"a {b} c","cadre":[1,2,3,4]},{"t":"Deux","d":"x"},{"t":"Trois","d":"y"}]}'

  it('lit une réponse entière, même entourée de markdown', () => {
    assert.equal(lireAnalyse(extraireJson('```json\n' + entier + '\n```')).concepts.length, 3)
  })

  it('garde les concepts complets d’une réponse coupée en plein milieu', () => {
    const coupee = entier.slice(0, entier.indexOf('"Trois"') + 4)
    assert.deepEqual(lireAnalyse(extraireJson(coupee)).concepts.map((c) => c.t), ['Un', 'Deux'])
    const coupeeTot = entier.slice(0, entier.indexOf('"Deux"') + 3)
    assert.deepEqual(lireAnalyse(extraireJson(coupeeTot)).concepts.map((c) => c.t), ['Un'])
  })

  it('refuse ce qui n’a aucun concept lisible', () => {
    assert.throws(() => extraireJson('{"theme":"T","concepts":[{"t":"Un'))
    assert.throws(() => extraireJson('désolé'))
  })
})

describe('association des cadres aux concepts', () => {
  const vide = { k: '', d: '', s: '', ok: '', ko1: '', ko2: '', w: '', c: '', cadre: null }
  const concepts: ConceptLu[] = ['Silence(s)', 'Reformuler en +', 'Curiosité'].map((t) => ({ ...vide, t }))
  const cadre = (x: number) => ({ x, y: 0.1, l: 0.1, h: 0.1 })

  it('associe par titre, sans tenir compte des accents ni de la ponctuation', () => {
    const lus = associerCadres(concepts, [
      { t: 'CURIOSITE', cadre: cadre(0.3) },
      { t: 'Silence (s)', cadre: cadre(0.1) },
    ])
    assert.deepEqual(lus.map((c) => c.cadre?.x ?? null), [0.1, null, 0.3])
  })

  it('retombe sur le rang quand les titres diffèrent mais que le compte est le même', () => {
    const lus = associerCadres(concepts, [
      { t: 'Silence', cadre: cadre(0.1) },
      { t: 'Reformuler en plus', cadre: cadre(0.2) },
      { t: 'Curiosité', cadre: cadre(0.3) },
    ])
    assert.deepEqual(lus.map((c) => c.cadre?.x), [0.1, 0.2, 0.3])
  })

  it('laisse sans dessin ce qui n’a pas de correspondance, et garde les textes', () => {
    assert.deepEqual(associerCadres(concepts, []).map((c) => [c.t, c.cadre]), concepts.map((c) => [c.t, null]))
  })
})

describe('demande d’import', () => {
  const base = { collection: 'Temps', concepts: [{ ...complet, dessin: DESSIN }] }

  it('accepte une demande simple, vers la bibliothèque par défaut', () => {
    const lecture = lireDemande(base)
    assert.ok(lecture.ok)
    assert.deepEqual(lecture.demande.destination, { type: 'bibliotheque' })
    assert.equal(lecture.demande.valider, false)
    assert.ok(lecture.demande.concepts[0].dessin?.equals(PNG))
  })

  it('refuse une collection vide, un concept sans titre, deux titres identiques', () => {
    assert.equal(lireDemande({ ...base, collection: '  ' }).ok, false)
    assert.equal(lireDemande({ ...base, concepts: [{ ...complet, t: ' ' }] }).ok, false)
    assert.equal(lireDemande({ ...base, concepts: [complet, { ...complet, t: 'écoute' }] }).ok, false)
    assert.equal(lireDemande({ ...base, concepts: [] }).ok, false)
    assert.equal(lireDemande(null).ok, false)
  })

  it('refuse un dessin qui n’est pas un PNG', () => {
    const faux = `data:image/png;base64,${Buffer.from('<svg onload="x()"/>').toString('base64')}`
    assert.equal(lireDemande({ ...base, concepts: [{ ...complet, dessin: faux }] }).ok, false)
    assert.equal(lireDemande({ ...base, concepts: [{ ...complet, dessin: 'data:text/html;base64,AAAA' }] }).ok, false)
  })

  it('lit la destination et borne le calendrier', () => {
    const id = '4b7402e8-8aff-4f8a-b869-f2a5ee765c3b'
    const versFormation = lireDemande({ ...base, destination: { type: 'formation', id }, premier_jour: 5, ecart: 3 })
    assert.ok(versFormation.ok)
    assert.deepEqual(versFormation.demande.destination, { type: 'formation', id })
    assert.deepEqual([versFormation.demande.premierJour, versFormation.demande.ecart], [5, 3])
    assert.equal(lireDemande({ ...base, destination: { type: 'formation', id: 'abc' } }).ok, false)
    assert.equal(lireDemande({ ...base, destination: { type: 'nouvelle', nom: ' ' } }).ok, false)
    const nouvelle = lireDemande({ ...base, destination: { type: 'nouvelle', nom: 'Juin', date: '12/06' }, premier_jour: -4 })
    assert.ok(nouvelle.ok)
    assert.deepEqual(nouvelle.demande.destination, { type: 'nouvelle', nom: 'Juin', date: null })
    assert.equal(nouvelle.demande.premierJour, 2)
  })

  it('accepte jusqu’à cinquante concepts, vers une formation aussi, et pas un de plus', () => {
    const concepts = (nombre: number) => Array.from({ length: nombre }, (_, i) => ({ ...complet, t: `Concept ${i}` }))
    assert.equal(lireDemande({ collection: 'C', concepts: concepts(50), destination: { type: 'nouvelle', nom: 'F' } }).ok, true)
    assert.equal(lireDemande({ collection: 'C', concepts: concepts(51) }).ok, false)
  })

  it('ne valide qu’un concept complet, avec son dessin, et sur demande', () => {
    assert.equal(etatALImport({ ...complet, dessin: PNG }, true), 'valide')
    assert.equal(etatALImport({ ...complet, dessin: PNG }, false), 'brouillon')
    assert.equal(etatALImport({ ...complet, dessin: null }, true), 'brouillon')
    assert.equal(etatALImport({ ...complet, w: ' ', dessin: PNG }, true), 'brouillon')
  })

  it('planifie trois piqûres : le jour dit, puis un et trois mois plus tard', () => {
    assert.deepEqual(joursDesRelances(2, () => 0), [2, 32, 92])
    assert.deepEqual(joursDesRelances(2, () => 0.999), [2, 47, 122])
  })
})

describe('nettoyage du papier', () => {
  it('blanchit un papier gris inégalement éclairé et garde les traits', () => {
    const largeur = 480
    const hauteur = 480
    const pixels = new Uint8ClampedArray(largeur * hauteur * 4)
    for (let y = 0; y < hauteur; y++) {
      for (let x = 0; x < largeur; x++) {
        const i = (y * largeur + x) * 4
        const papier = 120 + Math.round((x / largeur) * 80) // ombre à gauche
        const trait = y >= 200 && y < 206 && x > 40 && x < 440
        pixels[i] = trait ? 200 : papier // trait rouge
        pixels[i + 1] = trait ? 30 : papier
        pixels[i + 2] = trait ? 30 : papier - 10
        pixels[i + 3] = 255
      }
    }
    nettoyerPixels(pixels, largeur, hauteur)
    const lire = (x: number, y: number) => Array.from(pixels.slice((y * largeur + x) * 4, (y * largeur + x) * 4 + 3))
    for (const [x, y] of [[5, 5], [470, 5], [5, 470], [470, 470], [240, 100], [240, 190]]) {
      assert.ok(lire(x, y).every((v) => v >= 250), `papier pas blanc en ${x},${y} : ${lire(x, y)}`)
    }
    const [r, v, b] = lire(240, 203)
    assert.ok(r > 150 && v < 90 && b < 90, `trait rouge perdu : ${[r, v, b]}`)
  })
})

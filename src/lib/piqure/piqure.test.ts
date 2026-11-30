import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { motsEquivalents, referencesDuConcept, reponseReconnue } from './reconnaissance'
import { champsManquants, resoudreSupport, supportParDefaut } from './support'
import { nettoyerSvg, preparerPicto } from './svg'
import { fusionnerTextes, phraseDuPlan, TEXTES_PAR_DEFAUT } from './textes'
import { activationDeLaPiqure, melanger, sensDeLaPiqure, tirerLeurres } from './tirage'

// Titres et réponses acceptées tels qu'ils figurent dans le prototype.
const calme = referencesDuConcept('Calme', 'calme, calmer, serein, serenite, zen, tranquille, respirer, sang-froid, nuage')
const miroir = referencesDuConcept('Effet miroir', 'miroir, reflet, refleter, renvoyer')
const fermete = referencesDuConcept('Fermeté sur ses principes', 'fermete, ferme, principe, stop, limite, dire non')
const pasTout = referencesDuConcept(
  'Pas tout, tout de suite, en 1x',
  'pas tout, tout de suite, etape, progressif, petit a petit, pas a pas, escalier'
)

describe('reconnaissance tolérante', () => {
  it('accepte les exemples de la spécification', () => {
    assert.equal(reponseReconnue('rester zen', calme), true)
    assert.equal(reponseReconnue('le mirroir', miroir), true)
    assert.equal(reponseReconnue('dire stop', fermete), true)
    assert.equal(reponseReconnue('étapes', pasTout), true)
  })

  it('refuse une réponse sans rapport', () => {
    for (const references of [calme, miroir, fermete, pasTout]) {
      assert.equal(reponseReconnue('Banane', references), false)
    }
  })

  it('refuse une réponse vide ou faite de mots vides', () => {
    assert.equal(reponseReconnue('', calme), false)
    assert.equal(reponseReconnue('   ', calme), false)
    assert.equal(reponseReconnue('le la de', calme), false)
  })

  it('ignore la casse, les accents et la ponctuation', () => {
    assert.equal(reponseReconnue('  FERMETÉ, sur ses principes !', fermete), true)
    assert.equal(reponseReconnue('sang froid', calme), true)
  })

  it('exige tous les mots d’une référence', () => {
    // « dire non » demande « dire » et « non » : « dire » seul ne suffit pas.
    assert.equal(reponseReconnue('dire', fermete), false)
    assert.equal(reponseReconnue('je sais dire non', fermete), true)
  })

  it('accepte pour un concept les réponses d’un concept apparenté', () => {
    const objectif = referencesDuConcept('Citer l’objectif', 'objectif, but, cible')
    const clairs = referencesDuConcept('Objectifs clairs', 'objectifs clairs')
    assert.equal(reponseReconnue('la cible', clairs), false)
    assert.equal(reponseReconnue('la cible', [...clairs, ...objectif]), true)
  })

  it('tolère une faute selon la longueur du mot', () => {
    assert.equal(motsEquivalents('zen', 'zan'), false) // trop court pour une faute
    assert.equal(motsEquivalents('calme', 'calne'), true) // 5 lettres : 1 faute
    assert.equal(motsEquivalents('patience', 'pasiance'), true) // 8 lettres : 2 fautes
    assert.equal(motsEquivalents('regard', 'retard'), true) // à une lettre près, comme dans le prototype
    assert.equal(motsEquivalents('miroir', 'tiroirs'), false)
  })
})

describe('choix du support', () => {
  const tout = { picto: true, video: true }

  it('prend le support du sujet, sauf si le message en force un autre', () => {
    const base = { premierePiqureDuSujet: true, possibles: tout }
    assert.deepEqual(resoudreSupport({ ...base, force: null, supportSujet: 'picto' }), { support: 'picto', repli: false })
    assert.deepEqual(resoudreSupport({ ...base, force: null, supportSujet: 'video' }), { support: 'video', repli: false })
    assert.deepEqual(resoudreSupport({ ...base, force: 'video', supportSujet: 'picto' }), { support: 'video', repli: false })
  })

  it('envoie la vidéo à la première piqûre du sujet, le pictogramme ensuite', () => {
    const base = { force: null, supportSujet: 'video_puis_picto', possibles: tout }
    assert.equal(resoudreSupport({ ...base, premierePiqureDuSujet: true }).support, 'video')
    assert.equal(resoudreSupport({ ...base, premierePiqureDuSujet: false }).support, 'picto')
  })

  it('se replie sur le pictogramme quand la vidéo n’est plus disponible', () => {
    assert.deepEqual(
      resoudreSupport({ force: null, supportSujet: 'video', premierePiqureDuSujet: true, possibles: { picto: true, video: false } }),
      { support: 'picto', repli: true }
    )
  })

  it('n’envoie rien sans vidéo ni pictogramme validé', () => {
    const rien = { picto: false, video: false }
    assert.equal(resoudreSupport({ force: null, supportSujet: 'video', premierePiqureDuSujet: true, possibles: rien }).support, null)
    assert.equal(resoudreSupport({ force: null, supportSujet: 'picto', premierePiqureDuSujet: true, possibles: rien }).support, null)
  })

  it('n’envoie jamais un concept en brouillon en pictogramme, même s’il a une vidéo', () => {
    const resolution = resoudreSupport({
      force: null,
      supportSujet: 'picto',
      premierePiqureDuSujet: true,
      possibles: { picto: false, video: true },
    })
    assert.equal(resolution.support, null)
  })

  it('choisit le pictogramme par défaut, la vidéo si elle seule est possible', () => {
    assert.equal(supportParDefaut({ picto: true, video: true }), 'picto')
    assert.equal(supportParDefaut({ picto: false, video: false }), 'picto')
    assert.equal(supportParDefaut({ picto: false, video: true }), 'video')
  })

  it('liste les textes manquants d’un concept', () => {
    const complet = {
      titre: 'Calme', reponses_acceptees: 'zen', definition: 'd', situation: 's', reaction_ok: 'ok',
      reaction_ko1: 'k1', reaction_ko2: 'k2', explication: 'w', defi: 'c',
    }
    assert.deepEqual(champsManquants(complet), [])
    assert.deepEqual(champsManquants({ ...complet, definition: '  ', defi: null }), ['Définition', 'Défi de la semaine'])
  })
})

describe('tirage', () => {
  const concepts = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}` }))
  const cle = (c: { id: string }) => c.id

  it('redonne les mêmes leurres, dans le même ordre, pour un même envoi', () => {
    const premier = tirerLeurres(concepts, 3, 'envoi-1', cle)
    assert.equal(premier.length, 3)
    assert.deepEqual(tirerLeurres(concepts, 3, 'envoi-1', cle), premier)
    assert.deepEqual(melanger(premier, 'envoi-1', cle), melanger([...premier].reverse(), 'envoi-1', cle))
  })

  it('varie d’un envoi à l’autre', () => {
    const tirages = new Set(
      Array.from({ length: 20 }, (_, i) => tirerLeurres(concepts, 3, `envoi-${i}`, cle).map(cle).join())
    )
    assert.ok(tirages.size > 15)
  })

  it('rend moins de leurres s’il n’y a pas assez de candidats', () => {
    assert.equal(tirerLeurres(concepts.slice(0, 2), 3, 'envoi', cle).length, 2)
  })

  it('alterne le sens du quiz pour un même concept', () => {
    assert.deepEqual([0, 1, 2, 3].map(sensDeLaPiqure), ['a', 'b', 'a', 'b'])
  })

  it('alterne strictement plan et défi sur six piqûres', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(activationDeLaPiqure), ['plan', 'defi', 'plan', 'defi', 'plan', 'defi'])
  })
})

describe('textes de l’interface', () => {
  it('applique la surcharge de la formation, puis la valeur globale, puis le défaut', () => {
    const textes = fusionnerTextes({ qA: 'Global', ko: 'Raté (global)' }, { qA: 'Formation', okLibre: '   ' })
    assert.equal(textes.qA, 'Formation')
    assert.equal(textes.ko, 'Raté (global)')
    assert.equal(textes.okLibre, TEXTES_PAR_DEFAUT.okLibre)
  })

  it('assemble la phrase du plan', () => {
    assert.equal(
      phraseDuPlan(TEXTES_PAR_DEFAUT, 'on me coupe la parole', 'respire avant de répondre'),
      'La prochaine fois que on me coupe la parole, alors je respire avant de répondre.'
    )
  })
})

describe('nettoyage des pictogrammes', () => {
  const dessin = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" fill="none"><path d="M1 1 L9 9" stroke="#E5352B"/></svg>'

  it('garde un dessin simple tel quel', () => {
    assert.equal(nettoyerSvg(dessin, { sansLibelle: true }), dessin)
  })

  it('retire scripts, gestionnaires d’événements et références externes', () => {
    const piege =
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]>' +
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">' +
      '<script>alert(1)</script><style>@import url(https://x.test/a.css);</style>' +
      '<foreignObject><iframe src="https://x.test"/></foreignObject>' +
      '<image href="https://x.test/p.png"/><a href="javascript:alert(1)"><path d="M0 0"/></a>' +
      '<use href="https://x.test/s.svg#a"/><use href="#interne"/>' +
      '<rect fill="url(https://x.test/f.svg#g)" stroke="url(#degrade)" style="background:url(x)" onclick="x()"/>' +
      '</svg>'
    const propre = nettoyerSvg(piege, { sansLibelle: true })!
    assert.ok(propre.startsWith('<svg'))
    for (const interdit of ['script', 'alert', 'onload', 'onclick', 'x.test', 'foreignObject', 'iframe', 'javascript', 'style', 'ENTITY', '<a']) {
      assert.equal(propre.includes(interdit), false, `« ${interdit} » aurait dû disparaître`)
    }
    assert.ok(propre.includes('<use href="#interne"/>'))
    assert.ok(propre.includes('stroke="url(#degrade)"'))
  })

  it('retire ce qui nomme le dessin dans la version sans libellé seulement', () => {
    const nomme = '<svg xmlns="http://www.w3.org/2000/svg" aria-label="Calme"><title>Calme</title><desc>Un nuage</desc><path d="M0 0"/></svg>'
    const sans = nettoyerSvg(nomme, { sansLibelle: true })!
    assert.equal(/Calme|nuage|aria-label/.test(sans), false)
    assert.ok(nettoyerSvg(nomme, { sansLibelle: false })!.includes('<title>Calme</title>'))
  })

  it('referme ce qui est resté ouvert et refuse ce qui n’est pas un SVG', () => {
    assert.equal(nettoyerSvg('<svg><g><path d="M0 0">', { sansLibelle: true }), '<svg><g><path d="M0 0"></path></g></svg>')
    assert.equal(nettoyerSvg('<html><body>bonjour</body></html>', { sansLibelle: true }), null)
    assert.equal(nettoyerSvg('pas du tout', { sansLibelle: true }), null)
  })

  it('reconnaît un PNG à sa signature et limite la taille', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)])
    assert.deepEqual(preparerPicto(png, { sansLibelle: true }), { format: 'png', contenu: png })
    assert.ok('erreur' in preparerPicto(Buffer.alloc(600 * 1024, 0x20), { sansLibelle: true }))
    assert.ok('erreur' in preparerPicto(Buffer.from('bonjour'), { sansLibelle: true }))
  })
})

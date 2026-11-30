import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { type DonneesQuiz, type EtatPiqure, jouer, lireAction, vue } from './parcours'

const quiz: DonneesQuiz = {
  concept: {
    id: 'sujet-calme',
    titre: 'Calme',
    definition: 'Garder son calme : respirer et ralentir avant de répondre.',
    situation: 'En réunion, un collègue vous accuse.',
    explication: 'Ralentir évite d’ajouter votre tension à la sienne.',
    defi: 'Respirez trois fois avant de répondre.',
    pictoId: 'picto-calme',
  },
  references: ['Calme', 'zen', 'serein'],
  titres: [
    { id: 'sujet-regard', titre: 'Regard' },
    { id: 'sujet-calme', titre: 'Calme' },
    { id: 'sujet-aikido', titre: 'Aïkido' },
    { id: 'sujet-tableau', titre: 'Tableau' },
  ],
  pictos: ['picto-regard', 'picto-aikido', 'picto-calme', 'picto-tableau'],
  reactions: [
    { cle: 'k1', texte: 'Vous répondez du tac au tac.', bonne: false },
    { cle: 'k2', texte: 'Vous respirez, puis répondez posément.', bonne: true },
    { cle: 'k3', texte: 'Vous quittez la salle.', bonne: false },
  ],
}

const depart = (plus: Partial<EtatPiqure> = {}): EtatPiqure => ({
  sens: 'a',
  aide: false,
  resultat: null,
  nbEssais: 0,
  activation: 'plan',
  avecSituation: false,
  situationOk: null,
  terminee: false,
  engagement: null,
  ...plus,
})

function suite(etat: EtatPiqure, ...actions: Parameters<typeof jouer>[1][]): EtatPiqure {
  for (const action of actions) {
    const issue = jouer(etat, action, quiz)
    assert.ok(issue.ok, `l’action ${action.type} aurait dû passer`)
    etat = issue.etat
  }
  return etat
}

describe('ce que le navigateur reçoit', () => {
  it('ne contient ni le titre ni les réponses acceptées avant la réponse (sens A)', () => {
    const envoye = JSON.stringify(vue(depart(), quiz))
    for (const secret of ['Calme', 'zen', 'serein', 'sujet-calme', 'Garder', 'bonne']) {
      assert.equal(envoye.includes(secret), false, `« ${secret} » ne doit pas partir au navigateur`)
    }
  })

  it('propose quatre titres en aide, sans désigner le bon', () => {
    const v = vue(suite(depart(), { type: 'aide' }), quiz)
    assert.ok(v.etape === 'quiz' && v.sens === 'a' && v.titres)
    assert.equal(v.titres.length, 4)
    assert.deepEqual(Object.keys(v.titres[0]), ['id', 'titre'])
    assert.equal(JSON.stringify(v).includes('Garder'), false)
  })

  it('montre le titre et quatre dessins distincts, sans désigner le bon (sens B)', () => {
    const v = vue(depart({ sens: 'b' }), quiz)
    assert.ok(v.etape === 'quiz' && v.sens === 'b')
    assert.equal(v.titre, 'Calme')
    assert.equal(new Set(v.pictos.map((p) => p.id)).size, 4)
    assert.equal(JSON.stringify(v).includes('zen'), false)
  })

  it('ne livre pas la bonne réaction avant le choix de la mise en situation', () => {
    const v = vue(depart({ resultat: 'rate', avecSituation: true }), quiz)
    assert.equal(v.etape, 'situation')
    assert.equal(JSON.stringify(v).includes('bonne'), false)
    assert.equal(JSON.stringify(v).includes('Ralentir'), false)
  })
})

describe('quiz, sens A', () => {
  it('refuse une saisie vide sans avancer', () => {
    const issue = jouer(depart(), { type: 'texte', texte: '   ' }, quiz)
    assert.deepEqual(issue, { ok: false, statut: 400, erreur: 'Écrivez d’abord une réponse, même approximative.' })
  })

  it('laisse réessayer sans limite, compte les essais et note la saisie refusée', () => {
    let etat = depart()
    for (let i = 1; i <= 5; i++) {
      const issue = jouer(etat, { type: 'texte', texte: 'banane' }, quiz)
      assert.ok(issue.ok)
      assert.deepEqual(issue.retour, { type: 'texte', reconnu: false })
      assert.equal(issue.nonReconnue, 'banane')
      etat = issue.etat
      assert.equal(etat.nbEssais, i)
      assert.equal(etat.resultat, null)
    }
  })

  it('donne trouve_seul pour une réponse reconnue', () => {
    const etat = suite(depart(), { type: 'texte', texte: 'rester zen' })
    assert.equal(etat.resultat, 'trouve_seul')
    assert.equal(vue(etat, quiz).etape, 'plan')
  })

  it('donne trouve_aide ou rate après « Je donne ma langue au chat »', () => {
    assert.equal(suite(depart(), { type: 'aide' }, { type: 'choix', id: 'sujet-calme' }).resultat, 'trouve_aide')
    const issue = jouer(suite(depart(), { type: 'aide' }), { type: 'choix', id: 'sujet-regard' }, quiz)
    assert.ok(issue.ok)
    assert.equal(issue.etat.resultat, 'rate')
    assert.deepEqual(issue.retour, { type: 'choix', correct: false, bonChoix: 'sujet-calme' })
  })

  it('compte comme aidée une bonne saisie faite après avoir vu les titres', () => {
    assert.equal(suite(depart(), { type: 'aide' }, { type: 'texte', texte: 'calme' }).resultat, 'trouve_aide')
  })

  it('refuse un choix de titre tant que l’aide n’a pas été demandée', () => {
    assert.equal(jouer(depart(), { type: 'choix', id: 'sujet-calme' }, quiz).ok, false)
  })
})

describe('quiz, sens B', () => {
  it('donne trouve_seul pour le bon dessin, rate sinon', () => {
    assert.equal(suite(depart({ sens: 'b' }), { type: 'choix', id: 'picto-calme' }).resultat, 'trouve_seul')
    const issue = jouer(depart({ sens: 'b' }), { type: 'choix', id: 'picto-regard' }, quiz)
    assert.ok(issue.ok)
    assert.deepEqual(issue.retour, { type: 'choix', correct: false, bonChoix: 'picto-calme' })
    assert.equal(issue.etat.resultat, 'rate')
  })

  it('refuse un dessin qui n’était pas proposé, la saisie libre et l’aide', () => {
    const etat = depart({ sens: 'b' })
    assert.equal(jouer(etat, { type: 'choix', id: 'picto-inconnu' }, quiz).ok, false)
    assert.equal(jouer(etat, { type: 'texte', texte: 'calme' }, quiz).ok, false)
    assert.equal(jouer(etat, { type: 'aide' }, quiz).ok, false)
  })
})

describe('activation', () => {
  const apresQuiz = (plus: Partial<EtatPiqure> = {}) => depart({ resultat: 'trouve_seul', ...plus })

  it('n’enregistre pas un plan incomplet', () => {
    for (const plan of [
      { declencheur: 'on me coupe', action: '  ' },
      { declencheur: '', action: 'je respire' },
    ]) {
      const issue = jouer(apresQuiz(), { type: 'plan', ...plan }, quiz)
      assert.deepEqual(issue, {
        ok: false,
        statut: 400,
        erreur: 'Complétez les deux parties de la phrase, ou choisissez Passer.',
      })
    }
  })

  it('enregistre un plan complet et termine la piqûre', () => {
    const etat = suite(apresQuiz(), { type: 'plan', declencheur: ' on me coupe ', action: 'je respire' })
    assert.equal(etat.terminee, true)
    assert.deepEqual(etat.engagement, { type: 'plan', declencheur: 'on me coupe', action: 'je respire' })
    assert.equal(vue(etat, quiz).etape, 'fin')
  })

  it('« Passer » mène à la fin sans engagement', () => {
    const etat = suite(apresQuiz(), { type: 'plan_passe' })
    assert.equal(etat.terminee, true)
    assert.equal(etat.engagement, null)
  })

  it('enregistre le défi accepté comme le défi décliné', () => {
    for (const accepte of [true, false]) {
      const etat = suite(apresQuiz({ activation: 'defi' }), { type: 'defi', accepte })
      assert.deepEqual(etat.engagement, { type: 'defi', action: quiz.concept.defi, accepte })
      assert.equal(etat.terminee, true)
    }
  })

  it('impose l’étape prévue : pas de défi quand c’est le tour du plan, et inversement', () => {
    assert.equal(jouer(apresQuiz(), { type: 'defi', accepte: true }, quiz).ok, false)
    assert.equal(jouer(apresQuiz({ activation: 'defi' }), { type: 'plan_passe' }, quiz).ok, false)
  })

  it('fait passer la mise en situation avant le plan quand la formation l’a choisie', () => {
    const etat = apresQuiz({ avecSituation: true })
    assert.equal(vue(etat, quiz).etape, 'situation')
    assert.equal(jouer(etat, { type: 'plan_passe' }, quiz).ok, false)
    const issue = jouer(etat, { type: 'situation', cle: 'k1' }, quiz)
    assert.ok(issue.ok)
    assert.deepEqual(issue.retour, {
      type: 'situation',
      correct: false,
      bonneCle: 'k2',
      explication: quiz.concept.explication,
    })
    assert.equal(vue(issue.etat, quiz).etape, 'plan')
    assert.equal(jouer(issue.etat, { type: 'situation', cle: 'k2' }, quiz).ok, false)
  })

  it('refuse toute action hors de son étape', () => {
    assert.equal(jouer(depart(), { type: 'plan_passe' }, quiz).ok, false) // quiz pas encore fait
    const finie = suite(apresQuiz(), { type: 'plan_passe' })
    for (const action of [
      { type: 'texte', texte: 'calme' },
      { type: 'plan_passe' },
      { type: 'defi', accepte: true },
    ] as const) {
      const issue = jouer(finie, action, quiz)
      assert.ok(!issue.ok && issue.statut === 409)
    }
  })
})

describe('lecture des requêtes', () => {
  it('reconnaît les actions des trois routes', () => {
    assert.deepEqual(lireAction('aide', {}), { type: 'aide' })
    assert.deepEqual(lireAction('reponse', { texte: 'zen' }), { type: 'texte', texte: 'zen' })
    assert.deepEqual(lireAction('reponse', { choix: 'x' }), { type: 'choix', id: 'x' })
    assert.deepEqual(lireAction('activation', { etape: 'situation', choix: 'k1' }), { type: 'situation', cle: 'k1' })
    assert.deepEqual(lireAction('activation', { etape: 'plan', passer: true }), { type: 'plan_passe' })
    assert.deepEqual(lireAction('activation', { etape: 'plan', declencheur: 'a', action: 'b' }), {
      type: 'plan',
      declencheur: 'a',
      action: 'b',
    })
    assert.deepEqual(lireAction('activation', { etape: 'defi', accepte: false }), { type: 'defi', accepte: false })
  })

  it('rejette ce qui est mal formé', () => {
    assert.equal(lireAction('reponse', {}), null)
    assert.equal(lireAction('reponse', { texte: 12 }), null)
    assert.equal(lireAction('activation', { etape: 'defi', accepte: 'oui' }), null)
    assert.equal(lireAction('activation', null), null)
    assert.equal(lireAction('autre', {}), null)
  })
})

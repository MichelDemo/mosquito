'use client'

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import type { EtatPiqure, Resultat, Retour, Vue } from '@/lib/piqure/parcours'
import { phraseDuPlan, type TextesInterface } from '@/lib/piqure/textes'

// Une piqûre à pictogramme, de la question à l'écran de fin. Le composant n'a aucune règle :
// il affiche la vue que le serveur lui donne et lui renvoie les actions du participant.
// `base` est /api/piqure/[token] pour un participant, /api/apercu/[topicId] pour l'aperçu du
// back-office (qui fait voyager l'état dans `etatApercu` au lieu de l'enregistrer).

interface Props {
  base: string
  vueInitiale: Vue
  textes: TextesInterface
  etatApercu?: EtatPiqure
  /** Affiché sur l'écran de fin : liens vers les préférences et le désabonnement. */
  pied?: ReactNode
}

type Reponse = { vue?: Vue | null; retour?: Retour; etat?: EtatPiqure; erreur?: string }

const BOUTON = 'min-h-[44px] rounded-lg px-4 py-2.5 text-base font-medium transition-colors disabled:cursor-default'
const PRIMAIRE = `${BOUTON} bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60`
const SECONDAIRE = `${BOUTON} border border-gray-300 bg-white text-gray-800 hover:border-blue-500 hover:text-blue-700 disabled:opacity-60`
const CHAMP =
  'w-full min-h-[44px] rounded-lg border border-gray-400 bg-white px-3 py-2.5 text-base text-gray-900 placeholder-gray-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30'

/** Espace insécable avant « ? ! : ; » : la ponctuation ne passe jamais seule à la ligne. */
function insecables(texte: string): string {
  return texte.replace(/ ([?!:;])/g, '\u00a0$1')
}

/** Texte de l'interface où {titre} est remplacé par le titre du concept, mis en valeur. */
function AvecTitre({ modele, titre }: { modele: string; titre: string }) {
  const [avant, ...apres] = insecables(modele).split('{titre}')
  if (apres.length === 0) return <>{avant}</>
  return (
    <>
      {avant}
      <strong className="font-semibold uppercase text-blue-700">{titre}</strong>
      {apres.join('{titre}')}
    </>
  )
}

function Verdict({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p className={`font-semibold ${ok ? 'text-green-700' : 'text-red-700'}`}>
      <span aria-hidden="true">{ok ? '✓ ' : '✗ '}</span>
      {children}
    </p>
  )
}

function Etiquette({ children }: { children: ReactNode }) {
  return (
    <span className="mb-2 inline-block rounded bg-amber-200 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
      {children}
    </span>
  )
}

/** Classes d'un choix une fois la réponse connue : le bon en vert, le mauvais choisi en rouge. */
function etatDuChoix(id: string, choisi: string | null, bon: string | null): string {
  if (bon === null) return 'border-gray-300 hover:border-blue-500'
  if (id === bon) return 'border-green-600 bg-green-50 ring-2 ring-green-600'
  if (id === choisi) return 'border-red-600 bg-red-50 ring-2 ring-red-600'
  return 'border-gray-200 opacity-60'
}

function suffixeChoix(id: string, choisi: string | null, bon: string | null): string {
  if (bon === null) return ''
  if (id === bon) return ' (bonne réponse)'
  if (id === choisi) return ' (votre choix)'
  return ''
}

export default function Piqure({ base, vueInitiale, textes, etatApercu, pied }: Props) {
  const [vue, setVue] = useState<Vue>(vueInitiale)
  const [etat, setEtat] = useState(etatApercu)
  // Retour sur un choix : il reste à l'écran jusqu'à « Continuer », puis `suivante` s'affiche.
  const [retour, setRetour] = useState<{ choisi: string; retour: Retour; suivante: Vue } | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [reponse, setReponse] = useState('')
  const [declencheur, setDeclencheur] = useState('')
  const [action, setAction] = useState('')
  const titreEtape = useRef<HTMLHeadingElement>(null)
  const premiereVue = useRef(true)

  // À chaque nouvelle étape, le focus va sur son titre : lecteurs d'écran et clavier suivent.
  useEffect(() => {
    if (premiereVue.current) {
      premiereVue.current = false
      return
    }
    titreEtape.current?.focus()
  }, [vue])

  async function envoyer(segment: 'reponse' | 'aide' | 'activation', corps: object): Promise<Reponse | null> {
    setEnvoi(true)
    setErreur(null)
    try {
      const res = await fetch(`${base}/${segment}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(etat ? { ...corps, etat } : corps),
      })
      const donnees: Reponse = await res.json()
      if (res.status === 409 && donnees.vue) {
        // La page n'était plus à jour (autre onglet, double envoi) : on reprend où en est la piqûre.
        setRetour(null)
        setVue(donnees.vue)
        return null
      }
      if (!res.ok) {
        setErreur(donnees.erreur ?? 'Une erreur est survenue. Réessayez dans un instant.')
        return null
      }
      if (donnees.etat) setEtat(donnees.etat)
      return donnees
    } catch {
      setErreur('Connexion impossible. Vérifiez votre réseau, puis réessayez.')
      return null
    } finally {
      setEnvoi(false)
    }
  }

  /** Un choix (titre, dessin, réaction) : le retour s'affiche, la suite attend « Continuer ». */
  async function choisir(segment: 'reponse' | 'activation', id: string, corps: object) {
    const donnees = await envoyer(segment, corps)
    if (donnees?.vue && donnees.retour) setRetour({ choisi: id, retour: donnees.retour, suivante: donnees.vue })
  }

  /** Une action sans retour à montrer : la vue suivante s'affiche tout de suite. */
  async function avancer(segment: 'reponse' | 'aide' | 'activation', corps: object) {
    const donnees = await envoyer(segment, corps)
    if (donnees?.vue) setVue(donnees.vue)
  }

  async function validerSaisie(e: FormEvent) {
    e.preventDefault()
    const donnees = await envoyer('reponse', { texte: reponse })
    if (!donnees?.vue || donnees.retour?.type !== 'texte') return
    if (donnees.retour.reconnu) setVue(donnees.vue)
    else setErreur(textes.retry)
  }

  function continuer() {
    if (!retour) return
    setVue(retour.suivante)
    setRetour(null)
    setErreur(null)
  }

  const boutonContinuer = (
    <button type="button" className={`${PRIMAIRE} mt-4 w-full`} onClick={continuer}>
      Continuer
    </button>
  )
  const messageErreur = (id: string) => (
    <p id={id} role="alert" className="mt-2 min-h-[1.5rem] text-sm font-medium text-red-700">
      {erreur}
    </p>
  )

  // ---- Quiz -------------------------------------------------------------------------------

  if (vue.etape === 'quiz') {
    const choix = retour?.retour.type === 'choix' ? retour.retour : null
    const bon = choix?.bonChoix ?? null
    const choisi = retour?.choisi ?? null

    if (vue.sens === 'b') {
      return (
        <section>
          <h2 ref={titreEtape} tabIndex={-1} className="mb-4 text-lg font-semibold text-gray-900 outline-none">
            <AvecTitre modele={textes.qB} titre={vue.titre} />
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {vue.pictos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                disabled={envoi || bon !== null}
                onClick={() => choisir('reponse', p.id, { choix: p.id })}
                aria-label={`Dessin ${i + 1}${suffixeChoix(p.id, choisi, bon)}`}
                className={`rounded-xl border-2 bg-white p-1 transition ${etatDuChoix(p.id, choisi, bon)}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" width={348} height={348} className="block h-auto w-full rounded-lg" />
              </button>
            ))}
          </div>
          {choix ? (
            <div className="mt-4" aria-live="polite">
              <Verdict ok={choix.correct}>{choix.correct ? textes.okLibre : textes.ko}</Verdict>
              {boutonContinuer}
            </div>
          ) : (
            messageErreur('erreur-quiz')
          )}
        </section>
      )
    }

    const dessin = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={vue.picto}
        alt="Pictogramme à identifier"
        width={348}
        height={348}
        className="mx-auto mb-4 block h-auto w-full max-w-[300px] rounded-lg"
      />
    )

    if (vue.titres) {
      return (
        <section>
          <h2 ref={titreEtape} tabIndex={-1} className="mb-4 text-lg font-semibold text-gray-900 outline-none">
            {insecables(textes.qChat)}
          </h2>
          {dessin}
          <div className="grid gap-2">
            {vue.titres.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={envoi || bon !== null}
                onClick={() => choisir('reponse', t.id, { choix: t.id })}
                className={`${BOUTON} border-2 bg-white text-left text-gray-900 ${etatDuChoix(t.id, choisi, bon)}`}
              >
                {t.titre}
                <span className="sr-only">{suffixeChoix(t.id, choisi, bon)}</span>
              </button>
            ))}
          </div>
          {choix ? (
            <div className="mt-4" aria-live="polite">
              <Verdict ok={choix.correct}>{choix.correct ? textes.okAide : textes.ko}</Verdict>
              {boutonContinuer}
            </div>
          ) : (
            messageErreur('erreur-quiz')
          )}
        </section>
      )
    }

    return (
      <section>
        <h2 ref={titreEtape} tabIndex={-1} className="mb-4 text-lg font-semibold text-gray-900 outline-none">
          {insecables(textes.qA)}
        </h2>
        {dessin}
        <form onSubmit={validerSaisie} noValidate>
          <label htmlFor="reponse" className="mb-1 block text-sm font-medium text-gray-700">
            Votre réponse
          </label>
          <input
            id="reponse"
            type="text"
            value={reponse}
            onChange={(e) => {
              setReponse(e.target.value)
              setErreur(null)
            }}
            placeholder="Avec vos mots"
            autoComplete="off"
            autoCapitalize="off"
            maxLength={300}
            aria-invalid={erreur ? true : undefined}
            aria-describedby="erreur-reponse"
            className={CHAMP}
          />
          {messageErreur('erreur-reponse')}
          <button type="submit" disabled={envoi} className={`${PRIMAIRE} w-full`}>
            Valider
          </button>
        </form>
        <button
          type="button"
          disabled={envoi}
          onClick={() => avancer('aide', {})}
          className={`${BOUTON} mt-2 w-full text-blue-700 underline underline-offset-2 hover:text-blue-900`}
        >
          {textes.chatBtn}
        </button>
      </section>
    )
  }

  // ---- Révélation, puis activation ou fin ---------------------------------------------------

  const verdicts: Record<Resultat, string> = { trouve_seul: textes.okLibre, trouve_aide: textes.okAide, rate: textes.ko }
  const { titre, definition, picto } = vue.revelation
  const revelation = (
    <>
      <Verdict ok={vue.resultat !== 'rate'}>{verdicts[vue.resultat]}</Verdict>
      <div className="mb-5 mt-3 flex items-center gap-3 rounded-xl border border-gray-300 bg-white p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={picto} alt="" width={96} height={96} className="h-24 w-24 flex-none rounded-lg" />
        <div>
          <p className="text-lg font-bold uppercase leading-tight text-gray-900">{titre}</p>
          <p className="mt-1 text-[15px] text-gray-700">{definition}</p>
        </div>
      </div>
    </>
  )

  if (vue.etape === 'situation') {
    const situation = retour?.retour.type === 'situation' ? retour.retour : null
    const bonne = situation?.bonneCle ?? null
    const choisie = retour?.choisi ?? null
    return (
      <section>
        {revelation}
        <div className="border-t-2 border-dashed border-gray-300 pt-4">
          <Etiquette>Mise en situation</Etiquette>
          <p className="mb-3 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-gray-900">{vue.scene}</p>
          <h2 ref={titreEtape} tabIndex={-1} className="mb-3 text-lg font-semibold text-gray-900 outline-none">
            <AvecTitre modele={textes.qSitu} titre={titre} />
          </h2>
          <div className="grid gap-2">
            {vue.reactions.map((r) => (
              <button
                key={r.cle}
                type="button"
                disabled={envoi || bonne !== null}
                onClick={() => choisir('activation', r.cle, { etape: 'situation', choix: r.cle })}
                className={`${BOUTON} border-2 bg-white text-left text-gray-900 ${etatDuChoix(r.cle, choisie, bonne)}`}
              >
                {r.texte}
                <span className="sr-only">{suffixeChoix(r.cle, choisie, bonne)}</span>
              </button>
            ))}
          </div>
          {situation ? (
            <div className="mt-4" aria-live="polite">
              <Verdict ok={situation.correct}>{situation.correct ? textes.okSitu : textes.koSitu}</Verdict>
              <p className="mt-1 text-gray-800">{situation.explication}</p>
              {boutonContinuer}
            </div>
          ) : (
            messageErreur('erreur-situation')
          )}
        </div>
      </section>
    )
  }

  if (vue.etape === 'plan') {
    return (
      <section>
        {revelation}
        <div className="border-t-2 border-dashed border-gray-300 pt-4">
          <Etiquette>Mon plan</Etiquette>
          <h2 ref={titreEtape} tabIndex={-1} className="mb-3 text-lg font-semibold text-gray-900 outline-none">
            <AvecTitre modele={textes.qPlan} titre={titre} />
          </h2>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              avancer('activation', { etape: 'plan', declencheur, action })
            }}
          >
            <label htmlFor="plan-si" className="mb-1 block text-sm font-medium text-gray-700">
              {textes.planSi}
            </label>
            <input
              id="plan-si"
              type="text"
              value={declencheur}
              onChange={(e) => {
                setDeclencheur(e.target.value)
                setErreur(null)
              }}
              autoComplete="off"
              maxLength={300}
              aria-invalid={erreur && !declencheur.trim() ? true : undefined}
              aria-describedby="erreur-plan"
              className={`${CHAMP} mb-3`}
            />
            <label htmlFor="plan-alors" className="mb-1 block text-sm font-medium text-gray-700">
              {textes.planAlors}
            </label>
            <input
              id="plan-alors"
              type="text"
              value={action}
              onChange={(e) => {
                setAction(e.target.value)
                setErreur(null)
              }}
              autoComplete="off"
              maxLength={300}
              aria-invalid={erreur && !action.trim() ? true : undefined}
              aria-describedby="erreur-plan"
              className={CHAMP}
            />
            {messageErreur('erreur-plan')}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={envoi} className={`${PRIMAIRE} flex-1`}>
                Enregistrer mon plan
              </button>
              <button
                type="button"
                disabled={envoi}
                onClick={() => avancer('activation', { etape: 'plan', passer: true })}
                className={SECONDAIRE}
              >
                Passer
              </button>
            </div>
            <p className="mt-3 text-sm text-gray-600">
              Votre plan reste personnel : il n&apos;est transmis ni à votre employeur ni à votre formateur.
            </p>
          </form>
        </div>
      </section>
    )
  }

  if (vue.etape === 'defi') {
    return (
      <section>
        {revelation}
        <div className="border-t-2 border-dashed border-gray-300 pt-4">
          <Etiquette>Défi de la semaine</Etiquette>
          <h2 ref={titreEtape} tabIndex={-1} className="mb-4 text-lg font-semibold text-gray-900 outline-none">
            {vue.defi}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={envoi}
              onClick={() => avancer('activation', { etape: 'defi', accepte: true })}
              className={`${PRIMAIRE} flex-1`}
            >
              {textes.defiOui}
            </button>
            <button
              type="button"
              disabled={envoi}
              onClick={() => avancer('activation', { etape: 'defi', accepte: false })}
              className={`${SECONDAIRE} flex-1`}
            >
              {textes.defiNon}
            </button>
          </div>
          {messageErreur('erreur-defi')}
        </div>
      </section>
    )
  }

  const { engagement } = vue
  return (
    <section>
      {revelation}
      <div className="border-t-2 border-dashed border-gray-300 pt-4">
        <h2 ref={titreEtape} tabIndex={-1} className="text-lg font-semibold text-gray-900 outline-none">
          C&apos;est terminé pour aujourd&apos;hui.
        </h2>
        {engagement?.type === 'plan' && (
          <>
            <p className="mt-3 text-sm font-medium text-gray-700">Votre plan</p>
            <p className="mt-1 border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-gray-900">
              {phraseDuPlan(textes, engagement.declencheur, engagement.action)}
            </p>
          </>
        )}
        {engagement?.type === 'defi' && engagement.accepte && (
          <>
            <p className="mt-3 text-sm font-medium text-gray-700">Votre défi de la semaine</p>
            <p className="mt-1 border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-gray-900">{engagement.action}</p>
          </>
        )}
        <p className="mt-3 text-gray-700">Merci. À bientôt pour votre prochaine piqûre de rappel.</p>
        {pied}
      </div>
    </section>
  )
}

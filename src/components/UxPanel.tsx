import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { UX, setUx, useUxAll } from '../lib/ux'
import { PROTO } from '../lib/firebase'
import { JAUGES, jaugeOf } from './Jauge'

// Démo seulement : comparer chaque proposition avant / après, directement dans l'app
export default function UxPanel() {
  const st = useUxAll()
  const [open, setOpen] = useState(() => { try { return !localStorage.getItem('cbtv-ux-seen2') } catch { return true } })
  const [copied, setCopied] = useState('')
  const nav = useNavigate()
  if (!PROTO) return null
  const n = UX.filter(u => st[u.id]).length
  const jg = JAUGES.find(j => j[0] === jaugeOf())?.[1]
  const recap = 'Choix UI/UX CBTV :\n' + UX.map((u, i) => `${i + 1}. ${u.t} : ${st[u.id] ? 'NOUVELLE VERSION' : 'garder tel quel'}`).join('\n') + `\nJauge de contreparties : ${jg}`
  const close = () => { setOpen(false); try { localStorage.setItem('cbtv-ux-seen2', '1') } catch { /* rien */ } }
  const copy = async () => { try { await navigator.clipboard.writeText(recap); setCopied('Copié') } catch { setCopied('Copie refusée : sélectionne le texte') } setTimeout(() => setCopied(''), 2500) }
  return createPortal(<>
    <button className="uxfab" onClick={() => setOpen(true)} aria-label="Comparer avant / après">Avant / Après <b>{n}/{UX.length}</b></button>
    {open ? (
      <div className="uxsh" role="dialog" aria-modal="true" aria-label="Avant / Après" onClick={close}>
        <div className="uxbox" onClick={e => e.stopPropagation()}>
          <div className="uxhd"><b>Avant / Après</b><button className="mini" onClick={close}>Fermer</button></div>
          <p className="uxp">Chaque interrupteur change l'app en direct. Va voir la page, bascule, compare. Ce que tu laisses affiché est ton choix.</p>
          <button className="mini" onClick={() => { try { if (localStorage.getItem('cbtv-demo-nolive')) localStorage.removeItem('cbtv-demo-nolive'); else localStorage.setItem('cbtv-demo-nolive', '1') } catch { /* rien */ } location.reload() }}>{(() => { try { return localStorage.getItem('cbtv-demo-nolive') } catch { return null } })() ? 'Simuler : lives en cours' : 'Simuler : personne en live'}</button>
          <div className="uxjg"><span><b>Jauges de contreparties</b><small>5 formes à comparer · choisie : {jg}</small></span><button className="mini" onClick={() => { close(); nav('/jauges') }}>Voir</button></div>
          <div className="uxjg"><span><b>Menus admin</b><small>Nouvelle présentation, en aperçu (rien n'est enregistré)</small></span><button className="mini" onClick={() => { close(); nav('/admin') }}>Voir</button></div>
          <div className="uxall"><button className="mini" onClick={() => setUx('all', false)}>Tout avant</button><button className="mini" onClick={() => setUx('all', true)}>Tout après</button></div>
          <h4 className="uxcap">Nouveau : à essayer</h4>
          <ol className="uxl">
            {UX.filter(u => 'nv' in u).map(u => (
              <li key={u.id} className={'nv' in u ? 'nv' : ''}>
                <div className="uxt"><b>{u.t}</b><small>{u.dev}</small><p>{u.d}</p></div>
                <div className="uxc">
                  <span className="uxseg" role="group" aria-label={u.t}>
                    <button className={!st[u.id] ? 'on' : ''} onClick={() => setUx(u.id, false)}>Avant</button>
                    <button className={st[u.id] ? 'on n' : ''} onClick={() => setUx(u.id, true)}>Après</button>
                  </span>
                  <button className="mini" onClick={() => { close(); nav(u.to) }}>Voir</button>
                </div>
              </li>
            ))}
          </ol>
          <h4 className="uxcap">Déjà choisis (en ligne)</h4>
          <ol className="uxl">
            {UX.filter(u => !('nv' in u)).map(u => (
              <li key={u.id} className={'nv' in u ? 'nv' : ''}>
                <div className="uxt"><b>{u.t}</b><small>{u.dev}</small><p>{u.d}</p></div>
                <div className="uxc">
                  <span className="uxseg" role="group" aria-label={u.t}>
                    <button className={!st[u.id] ? 'on' : ''} onClick={() => setUx(u.id, false)}>Avant</button>
                    <button className={st[u.id] ? 'on n' : ''} onClick={() => setUx(u.id, true)}>Après</button>
                  </span>
                  <button className="mini" onClick={() => { close(); nav(u.to) }}>Voir</button>
                </div>
              </li>
            ))}
          </ol>
          <pre className="uxrec">{recap}</pre>
          <button className="btn" onClick={copy}>{copied || 'Copier mes choix'}</button>
        </div>
      </div>
    ) : null}
  </>, document.body)
}

// Admin > Réglages : liens des chaînes et des casters, une ligne par personne avec les pastilles des réseaux.
// Pastille en couleur = lien rempli, en pointillés = vide ; on touche une pastille pour modifier le lien juste en dessous.
// « + » ajoute un réseau en plus (SOOP, TikTok) ou n'importe quel autre site.
import { useEffect, useState } from 'react'
import { doc, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useSite } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { BrandIcon } from '../components/Icons'

type K = 'twitch' | 'youtube' | 'kofi' | 'discord' | 'x' | 'instagram' | 'soop' | 'tiktok'
type Extra = { label: string; url: string }
type Person = { id: UniId; v: Record<K, string>; extras: Extra[] }

const NET: Record<K, { n: string; c: string; pre: string; ph: string; strip: RegExp }> = {
  twitch: { n: 'Twitch', c: '#9146ff', pre: 'twitch.tv/', ph: 'identifiant', strip: /^(www\.)?twitch\.tv\//i },
  youtube: { n: 'YouTube', c: '#ff0033', pre: 'youtube.com/', ph: '@chaine', strip: /^(www\.|m\.)?youtube\.com\//i },
  kofi: { n: 'Ko‑fi', c: '#29abe0', pre: 'ko-fi.com/', ph: 'page', strip: /^(www\.)?ko-fi\.com\//i },
  discord: { n: 'Discord', c: '#5865f2', pre: 'discord.gg/', ph: 'invitation', strip: /^(www\.)?(discord\.gg\/|discord\.com\/invite\/)/i },
  x: { n: 'X', c: '#8a8fa8', pre: 'x.com/', ph: 'compte', strip: /^(www\.)?(x|twitter)\.com\//i },
  instagram: { n: 'Instagram', c: '#e1306c', pre: 'instagram.com/', ph: 'compte', strip: /^(www\.)?instagram\.com\//i },
  soop: { n: 'SOOP', c: '#3b6cff', pre: 'sooplive.com/station/', ph: 'identifiant', strip: /^(www\.)?(sooplive\.com\/station\/|sooplive\.co\.kr\/station\/|ch\.sooplive\.co\.kr\/)/i },
  tiktok: { n: 'TikTok', c: '#25c4c0', pre: 'tiktok.com/@', ph: 'compte', strip: /^(www\.)?tiktok\.com\/@?/i },
}
const CORE: K[] = ['twitch', 'youtube', 'kofi', 'discord', 'x', 'instagram']
const MORE: K[] = ['soop', 'tiktok']
const ORDER: K[] = [...CORE, ...MORE]

// Ce qu'on garde : l'identifiant seul (lien complet collé ou identifiant tapé)
const parse = (k: K, raw: string) => {
  let v = (raw || '').trim().replace(/^https?:\/\//i, '').replace(NET[k].strip, '').replace(/[/?#].*$/, '')
  if (k === 'instagram' || k === 'x' || k === 'tiktok') v = v.replace(/^@/, '')
  if (k === 'youtube' && v && !v.startsWith('@') && !/^(c|channel|user)$/i.test(v)) v = '@' + v
  return v
}
// …et ce qu'on enregistre, au format attendu par le reste de l'app
const toUrl = (k: K, id: string) => (id ? 'https://' + (k === 'twitch' || k === 'youtube' || k === 'instagram' || k === 'soop' ? 'www.' : '') + NET[k].pre + id + (k === 'instagram' ? '/' : '') : '')
const fixUrl = (u: string) => (u.trim() && !/^https?:\/\//i.test(u.trim()) ? 'https://' + u.trim() : u.trim())

function load(s: ReturnType<typeof useSite>): Person[] {
  const ch = (id: string) => s.channels.find(c => c.id === id)
  const cb = ch('cbtv')
  const people: Person[] = [{
    id: 'cbtv', extras: s.extras?.cbtv || [],
    v: { twitch: parse('twitch', cb?.twitch || s.links.twitch), youtube: parse('youtube', cb?.youtube || s.links.youtube), kofi: parse('kofi', s.links.kofi), discord: parse('discord', s.links.discord), x: parse('x', s.links.x), instagram: parse('instagram', s.links.instagram), soop: parse('soop', cb?.soop || ''), tiktok: parse('tiktok', s.links.tiktok) },
  }]
  for (const c of s.casters) {
    const h = ch(c.id)
    people.push({ id: c.id, extras: s.extras?.[c.id] || [], v: { twitch: parse('twitch', h?.twitch || c.twitch), youtube: parse('youtube', h?.youtube || c.youtube), kofi: parse('kofi', c.kofi), discord: parse('discord', c.discord), x: parse('x', c.x), instagram: parse('instagram', c.instagram || ''), soop: parse('soop', h?.soop || c.soop || ''), tiktok: parse('tiktok', c.tiktok || '') } })
  }
  return people
}

const photo = (id: string) => (id === 'cbtv' ? '/img/logo.jpg' : `/img/${id}.jpg`)

export function AdLinks() {
  const s = useSite()
  const [ps, setPs] = useState<Person[]>(() => load(s))
  const [dirty, setDirty] = useState(false)
  const [open, setOpen] = useState<Record<string, string>>({}) // personne → réseau ouvert ('add', 'x', 'e0'…)
  const [ok, setOk] = useState('')
  useEffect(() => { if (!dirty) setPs(load(s)) }, [s])

  const up = (id: string, f: (p: Person) => Person) => { setPs(l => l.map(p => (p.id === id ? f(p) : p))); setDirty(true); setOk('') }
  // on garde la saisie telle quelle pendant la frappe, et on n'en retire l'identifiant qu'en sortant du champ
  const setV = (id: string, k: K, raw: string) => up(id, p => ({ ...p, v: { ...p.v, [k]: raw } }))
  const fix = (id: string, k: K) => up(id, p => ({ ...p, v: { ...p.v, [k]: parse(k, p.v[k]) } }))
  const tog = (id: string, k: string) => setOpen(o => ({ ...o, [id]: o[id] === k ? '' : k }))

  const save = async () => {
    const P = (id: string) => { const p = ps.find(x => x.id === id); return p && { ...p, v: Object.fromEntries(ORDER.map(k => [k, parse(k, p.v[k])])) as Record<K, string> } }
    const cb = P('cbtv')!.v
    const extras = Object.fromEntries(ps.map(p => [p.id, p.extras.map(e => ({ label: e.label.trim(), url: fixUrl(e.url) })).filter(e => e.label && e.url)]))
    await setDoc(doc(db!, 'config', 'site'), {
      linksV: 2, extras,
      links: { twitch: toUrl('twitch', cb.twitch), youtube: toUrl('youtube', cb.youtube), kofi: toUrl('kofi', cb.kofi), discord: toUrl('discord', cb.discord), x: toUrl('x', cb.x), instagram: toUrl('instagram', cb.instagram), tiktok: toUrl('tiktok', cb.tiktok) },
      channels: s.channels.map(c => { const v = P(c.id)?.v; return v ? { id: c.id, twitch: v.twitch, youtube: v.youtube, soop: v.soop } : { id: c.id, twitch: c.twitch, youtube: c.youtube, soop: c.soop } }),
      casters: s.casters.map(c => { const v = P(c.id)!.v; return { id: c.id, twitch: v.twitch, youtube: v.youtube, kofi: toUrl('kofi', v.kofi), discord: toUrl('discord', v.discord), x: toUrl('x', v.x), instagram: toUrl('instagram', v.instagram), tiktok: toUrl('tiktok', v.tiktok) } }),
    }, { merge: true })
    setPs(l => l.map(p => P(p.id)!)); setDirty(false); setOk('Enregistré ✓')
  }

  return (
    <div className="lks">
      <p className="note">Touche une pastille pour modifier le lien : en couleur = rempli, en pointillés = vide. « + » pour ajouter un autre réseau ou un site. Tu peux coller le lien complet, seul l'identifiant est gardé.</p>
      {ps.map(p => {
        const o = open[p.id] || ''
        const shown = ORDER.filter(k => CORE.includes(k) || p.v[k])
        const left = MORE.filter(k => !p.v[k])
        const n = ORDER.filter(k => p.v[k]).length + p.extras.length
        return (
          <div key={p.id} className={'lkcard u-' + p.id}>
            <div className="lktop">
              <span className="lkwho"><img src={photo(p.id)} alt="" /><span><b>{UNIVERSES[p.id].name}</b><small>{n} lien{n > 1 ? 's' : ''}</small></span></span>
              <div className="lkdots">
                {shown.map(k => (
                  <button key={k} className={'lkdot' + (p.v[k] ? '' : ' off') + (o === k ? ' sel' : '')} style={{ ['--bc' as string]: NET[k].c }} onClick={() => tog(p.id, k)} title={NET[k].n + (p.v[k] ? ' : ' + p.v[k] : ' (vide)')} aria-label={`${NET[k].n} de ${UNIVERSES[p.id].name}${p.v[k] ? '' : ', vide'}`} aria-expanded={o === k}>
                    <BrandIcon k={k} />
                  </button>
                ))}
                {p.extras.map((e, i) => (
                  <button key={'e' + i} className={'lkdot web' + (o === 'e' + i ? ' sel' : '')} onClick={() => tog(p.id, 'e' + i)} title={e.label || 'Autre site'} aria-label={`${e.label || 'Autre site'} de ${UNIVERSES[p.id].name}`}><BrandIcon k="web" /></button>
                ))}
                <button className={'lkdot add' + (o === 'add' ? ' sel' : '')} onClick={() => tog(p.id, 'add')} aria-label={`Ajouter un réseau à ${UNIVERSES[p.id].name}`} aria-expanded={o === 'add'} title="Ajouter un réseau">+</button>
              </div>
            </div>

            {o === 'add' ? (
              <div className="lked lkadd">
                <span className="lklab">Ajouter</span>
                {left.map(k => <button key={k} className="lkopt" style={{ ['--bc' as string]: NET[k].c }} onClick={() => tog(p.id, k)}><span className="lkic"><BrandIcon k={k} /></span>{NET[k].n}</button>)}
                <button className="lkopt" onClick={() => { up(p.id, x => ({ ...x, extras: [...x.extras, { label: '', url: '' }] })); setOpen(v => ({ ...v, [p.id]: 'e' + p.extras.length })) }}><span className="lkic web"><BrandIcon k="web" /></span>Autre site</button>
              </div>
            ) : ORDER.includes(o as K) ? (() => {
              const k = o as K
              return (
                <div className="lked">
                  <span className="lkic" style={{ ['--bc' as string]: NET[k].c }}><BrandIcon k={k} /></span>
                  <label className="lkfield"><span className="pre">{NET[k].pre}</span><input autoFocus value={p.v[k]} placeholder={NET[k].ph} onChange={e => setV(p.id, k, e.target.value)} onBlur={() => fix(p.id, k)} aria-label={`${NET[k].n} de ${UNIVERSES[p.id].name}`} /></label>
                  {p.v[k] ? <a className="lkib" href={toUrl(k, parse(k, p.v[k]))} target="_blank" rel="noopener" title="Ouvrir pour vérifier" aria-label="Ouvrir le lien">↗</a> : null}
                  {p.v[k] ? <button className="lkib" onClick={() => setV(p.id, k, '')} title="Retirer ce lien" aria-label="Retirer ce lien">🗑</button> : null}
                  <button className="lkib" onClick={() => tog(p.id, k)} aria-label="Fermer">✕</button>
                </div>
              )
            })() : o.startsWith('e') && p.extras[+o.slice(1)] ? (() => {
              const i = +o.slice(1), e = p.extras[i]
              const setE = (f: Partial<Extra>) => up(p.id, x => ({ ...x, extras: x.extras.map((y, j) => (j === i ? { ...y, ...f } : y)) }))
              return (
                <div className="lked lkext">
                  <span className="lkic web"><BrandIcon k="web" /></span>
                  <label className="lkfield nm"><input autoFocus value={e.label} placeholder="Nom (Bluesky, Twitter…)" onChange={ev => setE({ label: ev.target.value })} aria-label="Nom du site" /></label>
                  <label className="lkfield"><input value={e.url} placeholder="https://…" onChange={ev => setE({ url: ev.target.value })} aria-label="Adresse du lien" /></label>
                  {e.url ? <a className="lkib" href={fixUrl(e.url)} target="_blank" rel="noopener" aria-label="Ouvrir le lien">↗</a> : null}
                  <button className="lkib" onClick={() => { up(p.id, x => ({ ...x, extras: x.extras.filter((_, j) => j !== i) })); tog(p.id, o) }} title="Retirer ce lien" aria-label="Retirer ce lien">🗑</button>
                </div>
              )
            })() : null}
          </div>
        )
      })}
      <div className="row"><button className="btn" onClick={save} disabled={!dirty}>Enregistrer les liens</button>{ok ? <span className="ok">{ok}</span> : dirty ? <span className="note">Modifications non enregistrées</span> : null}</div>
    </div>
  )
}


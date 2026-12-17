import { useCagnottes, useSite } from '../lib/data'
import { CagnotteDeck, Section, Socials } from '../components/UI'
import { BrandIcon } from '../components/Icons'
import { useUx } from '../lib/ux'
import Jauge from '../components/Jauge'

export default function Soutenir() {
  const site = useSite()
  const cags = useCagnottes()
  const nv = useUx('soutenir')
  const main = site.channels.find(c => c.id === 'cbtv')?.twitch
  return (
    <div className="page">
      <h1 className="ti">Soutenir</h1>
      <p className="lead">Trois façons d'aider le trio. Chaque soutien compte et finance le matériel, les déplacements et les events.</p>
      {cags[0]?.paliers?.length ? <Section title="Contreparties"><div className="card pad"><Jauge c={cags[0]} /></div></Section> : null}
      <CagnotteDeck list={cags} />
      <Section title="S'abonner sur Twitch">
        <div className="card sup">
          <span className="si tw"><BrandIcon k="twitch" /></span>
          <div><b>Sub ou Prime Gaming</b><small>Le sub Prime est gratuit avec Amazon Prime : un clic, et il compte autant.</small></div>
          {main ? <a className="btn" href={`https://www.twitch.tv/subs/${main}`} target="_blank" rel="noopener">S'abonner</a> : null}
        </div>
      </Section>
      {nv ? (<>
      <Section title="Un café sur Ko‑fi">
        <div className="kofi4">
          {[{ id: 'cbtv', name: 'CBTV', url: site.links.kofi, sub: 'La chaîne' }, ...site.casters.map(c => ({ id: c.id, name: c.name, url: c.kofi, sub: 'Ko‑fi perso' }))].map(k => (
            <a key={k.id} className="card kf" href={k.url} target="_blank" rel="noopener"><img src={k.id === 'cbtv' ? '/img/logo.jpg' : `/img/${k.id}.jpg`} alt="" /><span><b>{k.name}</b><small>{k.sub}</small></span><i className="kfi"><BrandIcon k="kofi" /></i></a>
          ))}
        </div>
      </Section>
      <Section title="Rejoindre la commu">
        <div className="card sup">
          <span className="si dc"><BrandIcon k="discord" /></span>
          <div><b>Le Discord de la CBTV</b><small>Le QG de la commu : discussions, watch parties, events.</small></div>
          <a className="btn" href={site.links.discord} target="_blank" rel="noopener">Rejoindre</a>
        </div>
      </Section>
      </>) : (<>
      <Section title="Un café sur Ko‑fi">
        <Socials items={[
          { k: 'kofi', label: 'CBTV', url: site.links.kofi, sub: 'La chaîne' },
          ...site.casters.map(c => ({ k: 'kofi' as const, label: c.name, url: c.kofi, sub: 'Ko‑fi perso' })),
        ]} />
      </Section>
      <Section title="Rejoindre la commu">
        <Socials items={[{ k: 'discord', label: 'Discord', url: site.links.discord, sub: 'Le QG de la commu' }]} />
      </Section>
      </>)}
    </div>
  )
}

import { useCagnottes, useSite } from '../lib/data'
import { CagnotteDeck, Section, Socials } from '../components/UI'
import { BrandIcon } from '../components/Icons'

export default function Soutenir() {
  const site = useSite()
  const cags = useCagnottes()
  const main = site.channels.find(c => c.id === 'cbtv')?.twitch
  return (
    <div className="page">
      <h1 className="ti">Soutenir</h1>
      <p className="lead">Trois façons d'aider le trio. Chaque soutien compte et finance le matériel, les déplacements et les events.</p>
      <CagnotteDeck list={cags} />
      <Section title="S'abonner sur Twitch">
        <div className="card sup">
          <span className="si tw"><BrandIcon k="twitch" /></span>
          <div><b>Sub ou Prime Gaming</b><small>Le sub Prime est gratuit avec Amazon Prime : un clic, et il compte autant.</small></div>
          {main ? <a className="btn" href={`https://www.twitch.tv/subs/${main}`} target="_blank" rel="noopener">S'abonner</a> : null}
        </div>
      </Section>
      <Section title="Un café sur Ko-fi">
        <Socials items={[
          { k: 'kofi', label: 'CBTV', url: site.links.kofi, sub: 'La chaîne' },
          ...site.casters.map(c => ({ k: 'kofi' as const, label: c.name, url: c.kofi, sub: 'Ko-fi perso' })),
        ]} />
      </Section>
      <Section title="Rejoindre la commu">
        <Socials items={[{ k: 'discord', label: 'Discord', url: site.links.discord, sub: 'Le QG de la commu' }]} />
      </Section>
    </div>
  )
}

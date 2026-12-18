// Génère les agendas abonnables (dist/agenda/*.ics) à partir de Firestore, au moment du déploiement.
// La synchro relance le déploiement dès que l'agenda change.
import { mkdirSync, writeFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
const SITE = process.env.SITE_URL || 'https://app-cbtv.web.app'
const CH = { all: 'Tout', cbtv: 'CBTV', tkl: 'TKL', funka: 'FunKa', koka: 'Koka' }
mkdirSync('dist/agenda', { recursive: true })
let items = []
if (sa.project_id) {
  initializeApp({ credential: cert(sa) })
  const snap = await getFirestore().collection('schedule').get().catch(() => ({ docs: [] }))
  items = snap.docs.map(d => ({ id: d.id, ...d.data(), when: d.get('when')?.toMillis?.() || 0, until: d.get('until')?.toMillis?.() || 0 }))
    .flatMap(e => { const ds = (e.dates || []).map(x => x.toMillis?.() || 0).filter(Boolean); return ds.length > 1 ? ds.map((t, i) => ({ ...e, id: `${e.id}-${i}`, when: t, repeat: '' })) : [e] })
    .filter(e => e.when && (e.repeat === 'weekly' || e.when > Date.now() - 30 * 864e5))
}
const dt = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n')
const fold = l => l.length <= 74 ? l : l.match(/.{1,73}/g).join('\r\n ')
for (const [k, name] of Object.entries(CH)) {
  const list = items.filter(e => k === 'all' || e.channel === k || (e.casters || []).includes(k))
  const ev = list.flatMap(e => [
    'BEGIN:VEVENT', `UID:${e.id}@cbtv`, `DTSTAMP:${dt(Date.now())}`, `DTSTART:${dt(e.when)}`,
    ...(e.repeat === 'weekly' ? [`RRULE:FREQ=WEEKLY${e.until ? ';UNTIL=' + dt(e.until) : ''}`] : []),
    `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc([e.desc, `${SITE}/live/${e.channel}`, e.link].filter(Boolean).join('\n'))}`, `URL:${e.link || `${SITE}/live/${e.channel}`}`,
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)} dans 15 min`, 'END:VALARM', 'END:VEVENT',
  ])
  const cal = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ComeBack TV//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:ComeBack TV · ${name}`, 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', ...ev, 'END:VCALENDAR'].map(fold).join('\r\n')
  writeFileSync(`dist/agenda/${k}.ics`, cal)
}
console.log('Agendas ICS :', items.length, 'rendez-vous')

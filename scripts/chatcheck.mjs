// Vérifie la page déployée /labs/chat/ dans un vrai navigateur : connexion au chat Twitch en direct.
import { chromium } from 'playwright'
const url = 'https://app-cbtv.web.app/labs/chat/?ch=' + (process.env.CH || 'comebacktv')
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
const errs = []
p.on('pageerror', e => errs.push(e.message))
await p.goto(url)
await p.waitForTimeout(6000)
console.log('Historique au chargement :', await p.evaluate(() => ({ messages: document.querySelectorAll('.feed .msg').length, separateur: document.querySelector('.hsep')?.textContent || 'aucun' })))
await p.waitForTimeout(+(process.env.WAIT || 90) * 1000)
const r = await p.evaluate(() => ({
  titre: document.querySelector('.brand')?.textContent?.trim(),
  messages: document.querySelectorAll('.feed .msg').length,
  evenements: document.querySelectorAll('.feed .evm').length,
  reactions: [...document.querySelectorAll('.pulse .rx')].map(e => e.textContent.trim()).slice(0, 8),
  emotes: document.querySelectorAll('.feed img.em, .feed .em').length,
  derniers: [...document.querySelectorAll('.feed .msg')].slice(-6).map(e => e.textContent.trim().slice(0, 90)),
}))
console.log(JSON.stringify(r, null, 2))
console.log('Erreurs JS :', errs.length ? errs : 'aucune')
await p.screenshot({ path: 'chat-live.png' })
await b.close()

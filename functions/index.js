// Fonctions serveur de l'app CBTV (offre Firebase Blaze).
//
// kofi : webhook officiel de Ko-fi. À chaque don, abonnement, commande ou place achetée, Ko-fi
// appelle cette adresse : le soutien arrive sur le mur (s'il est public), les compteurs de
// l'admin se mettent à jour et, pour une cagnotte d'event, la place est décomptée tout de suite.
// Sécurité : Ko-fi envoie un jeton secret. Le premier jeton reçu est mis en attente et l'équipe
// le valide dans Admin > Cagnotte ; ensuite, tout appel sans ce jeton est refusé.
import { onRequest } from 'firebase-functions/v2/https'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

initializeApp()
const db = getFirestore()
const TEST_ID = '00000000-1111-2222-3333-444444444444' // transaction des tests envoyés depuis Ko-fi

const KIND = { Donation: 'don', Subscription: 'sub', 'Shop Order': 'cagnotte', Commission: 'cagnotte' }

export const kofi = onRequest({ region: 'europe-west1', invoker: 'public', maxInstances: 3, memory: '256MiB', timeoutSeconds: 30 }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('POST uniquement'); return }
  let d
  try { d = JSON.parse(req.body?.data || '{}') } catch { res.status(400).send('données illisibles'); return }
  const token = String(d.verification_token || '')
  if (!token) { res.status(400).send('jeton manquant'); return }

  const cfgRef = db.doc('private/kofi')
  const cfg = (await cfgRef.get()).data() || {}
  if (!cfg.token) {
    // pas encore validé : on garde le jeton pour que l'équipe le confirme dans l'admin
    await cfgRef.set({ pending: token, pendingAt: Date.now(), pendingFrom: String(d.from_name || '').slice(0, 60) }, { merge: true })
    res.status(200).send('en attente de validation'); return
  }
  if (token !== cfg.token) { res.status(401).send('jeton invalide'); return }

  const id = String(d.kofi_transaction_id || d.message_id || '').replace(/[^\w-]/g, '').slice(0, 80)
  const test = id === TEST_ID
  await cfgRef.set({ lastAt: Date.now(), lastType: d.type || '', lastTest: test }, { merge: true })
  if (!id || test) { res.status(200).send('test reçu'); return }

  const txRef = db.doc(`kofi_tx/${id}`)
  const fresh = await db.runTransaction(async t => {
    if ((await t.get(txRef)).exists) return false
    const amount = Number(d.amount) || 0
    // l'adresse e-mail du donateur n'est jamais enregistrée
    t.set(txRef, {
      type: d.type || '', amount, currency: d.currency || 'EUR', name: String(d.from_name || 'Anonyme').slice(0, 60),
      message: d.is_public ? String(d.message || '').slice(0, 280) : '', public: !!d.is_public, tier: d.tier_name || null,
      items: (d.shop_items || []).map(i => ({ code: i.direct_link_code || '', qty: Number(i.quantity) || 1 })), at: Date.now(),
    })
    t.set(db.doc('public/kofiStats'), { total: FieldValue.increment(amount), count: FieldValue.increment(1), lastAt: Date.now() }, { merge: true })
    return true
  })
  if (!fresh) { res.status(200).send('déjà reçu'); return }

  const amount = Number(d.amount) || 0
  if (d.is_public) {
    await db.collection('supporters').add({
      name: String(d.from_name || 'Anonyme').slice(0, 60), kind: KIND[d.type] || 'autre',
      amount: d.type === 'Subscription' ? `${d.tier_name || 'membre'} Ko-fi` : `${amount.toLocaleString('fr-FR')} ${d.currency === 'EUR' || !d.currency ? '€' : d.currency}`,
      msg: String(d.message || '').slice(0, 280), at: FieldValue.serverTimestamp(), source: 'kofi',
    })
  }
  // place achetée sur une cagnotte d'event : décomptée tout de suite (la synchro recale toutes les 15 min)
  for (const it of d.shop_items || []) {
    const code = String(it.direct_link_code || '').replace(/[^\w-]/g, '')
    if (!code) continue
    const ref = db.doc(`cagnottes/c_${code}`)
    await db.runTransaction(async t => {
      const s = await t.get(ref)
      if (!s.exists) return
      const qty = Number(it.quantity) || 1, c = s.data()
      const left = c.left != null ? Math.max(0, c.left - qty) : null
      t.update(ref, { sold: (c.sold || 0) + qty, ...(left != null ? { left, active: left > 0, soldOut: left === 0 } : {}) })
    })
  }
  res.status(200).send('ok')
})

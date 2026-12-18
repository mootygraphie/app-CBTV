// Où en sont certains joueurs sur Aligulac (classement, inactivité)
const K = process.env.ALIGULAC_API_KEY
const al = async (p, q) => { const u = new URL('https://aligulac.com/api/v1/' + p); u.searchParams.set('apikey', K); u.searchParams.set('format', 'json'); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); await new Promise(r => setTimeout(r, 1300)); const r = await fetch(u, { headers: { 'User-Agent': 'CBTV-album-sync/1.0' } }); return r.json() }
const per = (await al('period/', { computed: 'true', order_by: '-id', limit: 1 })).objects[0]
console.log('Période', per.id, per.start, per.end)
for (const t of ['HeroMarine', 'DIMAGA', 'MarineLorD', 'Stephano', 'Lilbow', 'Bunny', 'SortOf', 'Snute', 'Scarlett', 'Rain', 'Polt']) {
  const p = ((await al('player/', { tag__iexact: t, limit: 5 })).objects || []).sort((a, b) => (b.current_rating?.rating || 0) - (a.current_rating?.rating || 0))[0]
  if (!p) { console.log(t, ': introuvable'); continue }
  const r = (await al('rating/', { period: per.id, player: p.id, limit: 1 })).objects?.[0]
  const above = r ? (await al('rating/', { period: per.id, rating__gt: r.rating, decay__lt: 4, limit: 1 })).meta?.total_count : null
  console.log(t, ': note', r ? r.rating.toFixed(3) : '-', '· inactivité (decay)', r ? r.decay : '-', '· rang parmi les actifs', above != null ? above + 1 : '-', '· pays', p.country)
}

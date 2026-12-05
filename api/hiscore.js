// Proxies the OSRS hiscores so /rankcheck can look up an RSN (the hiscores block direct browser requests).
export default async function handler(req, res) {
  const player = String(req.query.player || '').trim()
  if (!/^[A-Za-z0-9 _-]{1,12}$/.test(player)) return res.status(400).json({ error: 'bad_name' })
  try {
    const r = await fetch('https://secure.runescape.com/m=hiscore_oldschool/index_lite.ws?player=' + encodeURIComponent(player))
    if (r.status === 404) return res.status(404).json({ error: 'not_found' })
    if (!r.ok) return res.status(502).json({ error: 'upstream' })
    const rows = (await r.text()).trim().split(/\s+/).slice(0, 24)
    const levels = rows.map((row) => Number(row.split(',')[1]))
    if (levels.length < 24 || levels.some(Number.isNaN)) return res.status(502).json({ error: 'upstream' })
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600')
    return res.status(200).json({ player, levels })
  } catch {
    return res.status(502).json({ error: 'upstream' })
  }
}

import type pg from 'pg'

export type Tile = {
  id: string; team_id: string; r: number; c: number; label: string; points: number; fx: boolean
  task: string; unlocked_at: Date; completed_at: Date | null; proof_url: string | null
}

// Run as postgres (before asHost/asAnon).
export async function makeTeam(c: pg.Client): Promise<string> {
  const { rows } = await c.query(`insert into teams(name,color,sort) values ('T','#fff',1) returning id`)
  const team = rows[0].id as string
  await c.query(
    `insert into tiles(team_id,r,c,label,fill,accent,points,fx,task,unlocked_at)
     select $1,3,3,t.label,t.fill,t.accent,t.points,t.fx,e.center_task,now() - interval '1 hour'
     from private.tiers t, private.event_config e where t.tier = 0 and e.id = 1`, [team])
  return team
}

export async function tileAt(c: pg.Client, team: string, r: number, col: number): Promise<Tile | null> {
  const { rows } = await c.query('select * from tiles where team_id = $1 and r = $2 and c = $3', [team, r, col])
  return rows[0] ?? null
}

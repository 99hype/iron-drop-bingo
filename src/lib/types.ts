export type Team = { id: string; name: string; color: string; sort: number }
export type Player = { id: string; team_id: string; rsn: string; is_captain: boolean }
export type Tile = {
  id: string; team_id: string; r: number; c: number; label: string
  fill: string; accent: string; points: number; fx: boolean; task: string
  unlocked_at: string; completed_at: string | null; proof_url: string | null
}
export type EventTimes = { start_at: string; end_at: string }

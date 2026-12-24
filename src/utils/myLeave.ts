import { useUserStore } from '../store/useStore'
import { localDateStr } from './dateUtils'

// 연차가 새로 채워지는 날(MM-DD)을 기준으로 오늘이 속한 연차 기간
export function leaveCycle(renew: string, today = localDateStr()) {
  const year = Number(today.slice(0, 4))
  const start = today.slice(5) >= renew ? year : year - 1
  const next = `${start + 1}-${renew}`
  const last = new Date(`${next}T00:00:00`)
  last.setDate(last.getDate() - 1)
  return { from: `${start}-${renew}`, to: localDateStr(last), next }
}

// 달력에 기록된 내 연차 (이번 기간만)
export function recordedLeave(renew: string): number {
  const { name, teamMembers, teamVacations, teamHalfDayVacations } = useUserStore.getState()
  const id = teamMembers.find(m => m.name === name)?.id
  if (!id) return 0
  const { from, next } = leaveCycle(renew)
  const count = (rec: Record<string, string[]>) => Object.entries(rec).filter(([d, ids]) => d >= from && d < next && ids.includes(id)).length
  return count(teamVacations) + count(teamHalfDayVacations) * 0.5
}

// 사용 연차 = 달력에 없는 사용분(직접 입력) + 달력에 기록된 연차. 갱신일이 지나면 저절로 0부터 다시 시작
export function useMyLeave() {
  const { totalVacation, leaveRenew, leaveExtra } = useUserStore()
  const cycle = leaveCycle(leaveRenew)
  const extra = leaveExtra?.from === cycle.from ? leaveExtra.used : 0
  const used = Math.max(0, extra + recordedLeave(leaveRenew))
  const remaining = totalVacation - used
  return { ...cycle, total: totalVacation, used, remaining, progress: totalVacation > 0 ? Math.min(100, (used / totalVacation) * 100) : 0 }
}

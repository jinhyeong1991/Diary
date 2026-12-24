import { create } from 'zustand'

export type TimeSlot = 'dawn' | 'day' | 'dusk' | 'night'
export type SkinMode = 'auto' | TimeSlot

export const SLOT_LABEL: Record<TimeSlot, string> = { dawn: '아침', day: '낮', dusk: '노을', night: '밤' }

const MODES: SkinMode[] = ['auto', 'dawn', 'day', 'dusk', 'night']
const KEY = 'pulse-skin-mode' // 기기마다 따로 저장 (서버 동기화 안 함)

// 시간대: 아침 06~09시, 낮 09~16시, 노을 16~19시, 밤 19~06시
export function slotAt(date: Date): TimeSlot {
  const h = date.getHours()
  if (h >= 6 && h < 9) return 'dawn'
  if (h >= 9 && h < 16) return 'day'
  if (h >= 16 && h < 19) return 'dusk'
  return 'night'
}

function readMode(): SkinMode {
  try {
    const v = localStorage.getItem(KEY) as SkinMode
    return MODES.includes(v) ? v : 'auto'
  } catch { return 'auto' }
}

interface SkinState {
  mode: SkinMode
  slot: TimeSlot
  tick: () => void
  nextMode: () => void
}

const resolve = (mode: SkinMode): TimeSlot => (mode === 'auto' ? slotAt(new Date()) : mode)

export const useSkinStore = create<SkinState>((set, get) => ({
  mode: readMode(),
  slot: resolve(readMode()),
  tick: () => {
    const slot = resolve(get().mode)
    if (slot !== get().slot) set({ slot })
  },
  nextMode: () => {
    const mode = MODES[(MODES.indexOf(get().mode) + 1) % MODES.length]
    try { localStorage.setItem(KEY, mode) } catch { /* ignore */ }
    set({ mode, slot: resolve(mode) })
  },
}))

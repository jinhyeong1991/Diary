import React from 'react'
import { motion } from 'framer-motion'
import { useSkinStore, type TimeSlot } from '../utils/skin'

// 로딩 그림 위에 얹는 시간대별 빛
const TINT: Record<TimeSlot, string> = {
  dawn: 'linear-gradient(rgba(150, 140, 205, 0.42), rgba(255, 205, 190, 0.28))',
  day: 'linear-gradient(transparent, transparent)',
  dusk: 'linear-gradient(rgba(255, 170, 140, 0.42), rgba(165, 130, 200, 0.36))',
  night: 'linear-gradient(rgba(8, 20, 52, 0.78), rgba(14, 38, 82, 0.62))',
}

const LoadingClock: React.FC = () => {
  const slot = useSkinStore(s => s.slot)
  return (
  <motion.div
    initial={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.6, ease: 'easeInOut' }}
    style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: '#CFE6FA',
      backgroundImage: `url(./winter/snow.gif), ${TINT[slot]}, url(./winter/loading-bg.jpg)`,
      backgroundSize: '600px 480px, cover, cover',
      backgroundPosition: '0 0, center, center bottom',
      display: 'flex',
      justifyContent: 'center',
      padding: '16vh 20px 20px',
      zIndex: 9999,
      fontFamily: 'var(--font-pixel)'
    }}
  >
    <motion.div
      initial={{ y: 12, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '14px',
        width: '100%',
        maxWidth: '300px',
        height: 'fit-content',
        padding: '24px',
        borderRadius: '22px',
        background: 'rgba(255, 255, 255, 0.84)',
        border: '1px solid rgba(255, 255, 255, 0.9)',
        boxShadow: '0 10px 32px rgba(27, 53, 88, 0.18)',
        color: '#1B3558',
        textAlign: 'center'
      }}
    >
      <img src="./winter/app.png" alt="" style={{ width: '84px', height: '84px' }} />
      <div style={{ fontSize: '1.5rem', lineHeight: 1.2 }}>My Local Pulse</div>
      <div style={{ width: '100%', height: '10px', background: '#DCEBF9', borderRadius: '99px', overflow: 'hidden' }}>
        <motion.div
          initial={{ width: '5%' }}
          animate={{ width: '100%' }}
          transition={{ duration: 1.75, ease: 'linear' }}
          style={{ height: '100%', borderRadius: '99px', background: 'linear-gradient(90deg, #A9D8F8, #4A90D9)' }}
        />
      </div>
      <p style={{ fontSize: '0.9rem', color: '#4D6685' }}>눈길을 걸어 가는 중이에요</p>
    </motion.div>
  </motion.div>
  )
}

export default LoadingClock

import { useSkin } from '../lib/skins'

const STARS = [
  { x: 6, y: 8, s: 2, d: 3.1, dl: 0.2, c: '#FFF7D6' },
  { x: 14, y: 19, s: 3, d: 4.2, dl: 1.1, c: '#FFFFFF' },
  { x: 21, y: 7, s: 1.8, d: 2.8, dl: 0.5, c: '#C7D2FE' },
  { x: 28, y: 26, s: 2.5, d: 3.8, dl: 2.0, c: '#FDE68A' },
  { x: 35, y: 11, s: 2, d: 3.4, dl: 1.4, c: '#FFFFFF' },
  { x: 42, y: 22, s: 1.6, d: 2.9, dl: 0.8, c: '#DDD6FE' },
  { x: 49, y: 9, s: 3.2, d: 4.6, dl: 1.8, c: '#FEF3C7' },
  { x: 56, y: 17, s: 2, d: 3.2, dl: 0.3, c: '#FFFFFF' },
  { x: 63, y: 6, s: 2.4, d: 3.9, dl: 2.4, c: '#BAE6FD' },
  { x: 71, y: 24, s: 1.8, d: 3.0, dl: 1.2, c: '#FFFFFF' },
  { x: 79, y: 14, s: 2.8, d: 4.4, dl: 0.6, c: '#FDE68A' },
  { x: 86, y: 29, s: 2, d: 3.3, dl: 2.1, c: '#E0E7FF' },
  { x: 93, y: 11, s: 2.5, d: 3.7, dl: 1.5, c: '#FFFFFF' },
  { x: 10, y: 42, s: 2, d: 4.0, dl: 0.9, c: '#DDD6FE' },
  { x: 24, y: 51, s: 2.8, d: 3.6, dl: 2.6, c: '#FEF3C7' },
  { x: 39, y: 44, s: 1.8, d: 3.1, dl: 1.7, c: '#FFFFFF' },
  { x: 54, y: 38, s: 2.2, d: 4.3, dl: 0.4, c: '#C7D2FE' },
  { x: 68, y: 48, s: 3, d: 3.5, dl: 2.2, c: '#FDE68A' },
  { x: 83, y: 46, s: 2, d: 4.1, dl: 1.0, c: '#FFFFFF' },
  { x: 95, y: 39, s: 1.8, d: 2.9, dl: 0.7, c: '#BAE6FD' },
  { x: 8, y: 74, s: 2.4, d: 3.8, dl: 1.3, c: '#FFFFFF' },
  { x: 19, y: 84, s: 2, d: 4.5, dl: 2.7, c: '#FEF3C7' },
  { x: 32, y: 69, s: 2.6, d: 3.3, dl: 0.5, c: '#DDD6FE' },
  { x: 47, y: 79, s: 1.8, d: 3.9, dl: 1.9, c: '#FFFFFF' },
  { x: 61, y: 72, s: 3, d: 4.2, dl: 0.8, c: '#FDE68A' },
  { x: 75, y: 86, s: 2, d: 3.4, dl: 2.3, c: '#C7D2FE' },
  { x: 89, y: 77, s: 2.6, d: 3.7, dl: 1.1, c: '#FFFFFF' },
  { x: 96, y: 64, s: 2.2, d: 4.0, dl: 2.5, c: '#FEF3C7' },
]

const SPARKLES = [
  { x: 18, y: 15, s: 14, dl: 0.4 },
  { x: 52, y: 12, s: 12, dl: 1.9 },
  { x: 76, y: 34, s: 16, dl: 0.9 },
  { x: 30, y: 76, s: 13, dl: 2.5 },
  { x: 88, y: 66, s: 15, dl: 1.3 },
]

const FIREFLIES = [
  { x: 12, y: 78, s: 5, d: 9.5, dl: 0.2 },
  { x: 24, y: 62, s: 4, d: 11.2, dl: 2.1 },
  { x: 37, y: 84, s: 6, d: 10.4, dl: 1.4 },
  { x: 48, y: 70, s: 4, d: 12.6, dl: 3.2 },
  { x: 61, y: 88, s: 5, d: 9.8, dl: 0.8 },
  { x: 73, y: 66, s: 6, d: 11.8, dl: 2.7 },
  { x: 82, y: 82, s: 4, d: 10.1, dl: 1.9 },
  { x: 91, y: 72, s: 5, d: 12.0, dl: 0.5 },
  { x: 19, y: 40, s: 4, d: 13.4, dl: 4.1 },
  { x: 68, y: 38, s: 5, d: 11.5, dl: 3.6 },
  { x: 86, y: 48, s: 4, d: 10.8, dl: 2.4 },
]

const PETALS = [
  { x: 8, s: 13, d: 14, dl: 0 },
  { x: 19, s: 10, d: 17, dl: -5 },
  { x: 31, s: 14, d: 15.5, dl: -9 },
  { x: 44, s: 11, d: 18, dl: -3 },
  { x: 56, s: 15, d: 13.5, dl: -11 },
  { x: 68, s: 12, d: 16.5, dl: -7 },
  { x: 79, s: 10, d: 19, dl: -2 },
  { x: 89, s: 14, d: 15, dl: -12 },
  { x: 96, s: 11, d: 17.5, dl: -6 },
  { x: 26, s: 9, d: 20, dl: -14 },
  { x: 62, s: 13, d: 16, dl: -4 },
]

const BUBBLES = [
  { x: 9, s: 8, d: 11, dl: -2 },
  { x: 18, s: 14, d: 15, dl: -8 },
  { x: 29, s: 6, d: 9.5, dl: -4 },
  { x: 41, s: 11, d: 13, dl: -10 },
  { x: 53, s: 7, d: 12, dl: -1 },
  { x: 64, s: 16, d: 16.5, dl: -6 },
  { x: 75, s: 9, d: 10.5, dl: -9 },
  { x: 84, s: 13, d: 14, dl: -3 },
  { x: 92, s: 7, d: 11.5, dl: -7 },
  { x: 35, s: 10, d: 13.5, dl: -5 },
]

const RAINDROPS = [
  { x: 7, h: 48, d: 2.2, dl: -0.4 },
  { x: 15, h: 64, d: 1.9, dl: -1.1 },
  { x: 23, h: 42, d: 2.5, dl: -0.8 },
  { x: 33, h: 58, d: 2.0, dl: -1.6 },
  { x: 41, h: 46, d: 2.4, dl: -0.2 },
  { x: 52, h: 62, d: 1.8, dl: -1.3 },
  { x: 61, h: 44, d: 2.3, dl: -0.7 },
  { x: 70, h: 56, d: 2.1, dl: -1.8 },
  { x: 79, h: 50, d: 1.9, dl: -0.5 },
  { x: 88, h: 66, d: 2.2, dl: -1.4 },
  { x: 95, h: 46, d: 2.4, dl: -0.9 },
]

const BOKEH = [
  { x: 16, y: 12, s: 110, c: 'rgba(251, 191, 36, 0.14)' },
  { x: 38, y: 6, s: 85, c: 'rgba(245, 158, 11, 0.12)' },
  { x: 64, y: 10, s: 130, c: 'rgba(253, 186, 116, 0.11)' },
  { x: 86, y: 14, s: 95, c: 'rgba(251, 191, 36, 0.15)' },
]

export function SkinAtmosphere() {
  const { skinId, ambient } = useSkin()
  const animate = ambient === 'dynamic'

  if (skinId === 'stargazer') {
    return (
      <div className={`skin-atmo ${animate ? 'atmo-alive' : 'atmo-calm'}`} aria-hidden>
        {/* Sternbilder SVG */}
        <svg className="absolute inset-0 h-full w-full opacity-45" viewBox="0 0 1200 760" preserveAspectRatio="xMidYMid slice">
          <g stroke="#8FA2FF" strokeWidth="0.85" strokeDasharray="3 5" fill="none" opacity="0.55">
            <polyline points="140,150 225,112 298,175 385,148 440,210" />
            <polyline points="790,115 860,162 935,140 995,212 910,256" />
            <polyline points="255,540 340,492 425,532 480,602" />
            <polyline points="820,560 905,515 990,548 1060,488" />
          </g>
          <g fill="#FEF3C7">
            {[
              [140, 150], [225, 112], [298, 175], [385, 148], [440, 210],
              [790, 115], [860, 162], [935, 140], [995, 212], [910, 256],
              [255, 540], [340, 492], [425, 532], [480, 602],
              [820, 560], [905, 515], [990, 548], [1060, 488],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r="2.2" />
            ))}
          </g>
        </svg>

        {/* Ruhiger Halbmond oben rechts */}
        <svg
          className="atmo-moon absolute right-[5%] top-[7%] h-24 w-24 opacity-85 sm:h-28 sm:w-28"
          viewBox="0 0 120 120"
          fill="none"
        >
          <defs>
            <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="moonCrescent" x1="18%" y1="12%" x2="82%" y2="88%">
              <stop offset="0%" stopColor="#FFFDF5" />
              <stop offset="60%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#FBBF24" />
            </linearGradient>
            <mask id="moonCutout">
              <rect width="120" height="120" fill="#000" />
              <circle cx="58" cy="60" r="26" fill="#fff" />
              <circle cx="71" cy="53" r="22" fill="#000" />
            </mask>
          </defs>
          <circle cx="58" cy="60" r="54" fill="url(#moonGlow)" />
          <g transform="rotate(-18 58 60)">
            <rect x="20" y="20" width="80" height="80" fill="url(#moonCrescent)" mask="url(#moonCutout)" />
          </g>
        </svg>

        {/* Funkelnde Sterne */}
        {STARS.map((st, idx) => (
          <span
            key={idx}
            className="atmo-star"
            style={{
              left: `${st.x}%`,
              top: `${st.y}%`,
              width: `${st.s}px`,
              height: `${st.s}px`,
              backgroundColor: st.c,
              animationDuration: `${st.d}s`,
              animationDelay: `${st.dl}s`,
            }}
          />
        ))}

        {/* 4-zackige Funkel-Sterne */}
        {SPARKLES.map((sp, idx) => (
          <svg
            key={idx}
            className="atmo-sparkle"
            style={{
              left: `${sp.x}%`,
              top: `${sp.y}%`,
              width: `${sp.s}px`,
              height: `${sp.s}px`,
              animationDelay: `${sp.dl}s`,
            }}
            viewBox="0 0 24 24"
            fill="#FEF3C7"
          >
            <path d="M12 1L14.3 9.7L23 12L14.3 14.3L12 23L9.7 14.3L1 12L9.7 9.7Z" />
          </svg>
        ))}

        {/* Sternschnuppen (nur im Lebendig-Modus) */}
        {animate && (
          <>
            <span className="atmo-shooting-star" style={{ top: '12%', left: '64%', animationDelay: '2s', animationDuration: '9.5s' }} />
            <span className="atmo-shooting-star" style={{ top: '28%', left: '84%', animationDelay: '7s', animationDuration: '13.5s' }} />
          </>
        )}
      </div>
    )
  }

  if (skinId === 'terrarium') {
    return (
      <div className={`skin-atmo ${animate ? 'atmo-alive' : 'atmo-calm'}`} aria-hidden>
        {/* Zarte Farn-Silhouetten unten links & rechts */}
        <svg className="absolute bottom-0 left-0 h-56 w-56 opacity-25" viewBox="0 0 220 220" fill="none">
          <path d="M18 220C32 150 64 95 130 42" stroke="#34D399" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M44 166C24 148 18 134 14 114M62 140C40 120 35 102 34 86M82 112C62 96 58 78 60 64M104 82C88 70 84 56 88 42" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
          <path d="M52 162C78 156 96 156 116 144M70 134C96 128 114 126 132 112M90 104C112 98 128 94 144 82" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
          <path d="M96 220C104 176 122 144 166 116" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <svg className="absolute bottom-0 right-0 h-60 w-60 -scale-x-100 opacity-20" viewBox="0 0 220 220" fill="none">
          <path d="M18 220C36 144 74 88 148 34" stroke="#34D399" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M46 164C26 144 20 128 18 110M68 132C46 112 42 94 42 78M94 98C76 82 74 66 78 52" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
          <path d="M56 158C84 152 104 150 124 138M78 126C106 120 124 116 142 102" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
        </svg>

        {/* Gluehwuermchen */}
        {FIREFLIES.map((ff, idx) => (
          <span
            key={idx}
            className="atmo-firefly"
            style={{
              left: `${ff.x}%`,
              top: `${ff.y}%`,
              width: `${ff.s}px`,
              height: `${ff.s}px`,
              animationDuration: `${ff.d}s`,
              animationDelay: `${ff.dl}s`,
            }}
          />
        ))}
      </div>
    )
  }

  if (skinId === 'sakura') {
    return (
      <div className={`skin-atmo ${animate ? 'atmo-alive' : 'atmo-calm'}`} aria-hidden>
        {/* Zarter Kirschbluetenzweig oben rechts */}
        <svg className="absolute right-0 top-10 h-52 w-72 opacity-35" viewBox="0 0 300 210" fill="none">
          <path d="M300 22C240 42 195 62 128 110" stroke="#7A4957" strokeWidth="3" strokeLinecap="round" />
          <path d="M222 52C205 28 188 18 164 12M186 74C162 72 142 78 122 86" stroke="#7A4957" strokeWidth="2" strokeLinecap="round" />
          {([
            [128, 110, 9], [164, 12, 8], [186, 74, 10], [224, 52, 9], [256, 36, 8], [148, 84, 7],
          ] as const).map(([cx, cy, r], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy} r={r} fill="#F472B6" opacity="0.65" />
              <circle cx={cx} cy={cy} r={r * 0.35} fill="#FDE68A" />
            </g>
          ))}
        </svg>

        {/* Schwebende Bluetenblaetter */}
        {PETALS.map((pt, idx) => (
          <svg
            key={idx}
            className="atmo-petal"
            style={{
              left: `${pt.x}%`,
              width: `${pt.s}px`,
              height: `${pt.s}px`,
              animationDuration: `${pt.d}s`,
              animationDelay: `${pt.dl}s`,
            }}
            viewBox="0 0 24 24"
            fill="#F472B6"
          >
            <path d="M12 2C16.5 6 19 10.5 16 16C14 19.5 12 21 12 21C12 21 10 19.5 8 16C5 10.5 7.5 6 12 2Z" opacity="0.72" />
          </svg>
        ))}
      </div>
    )
  }

  if (skinId === 'aquarium') {
    return (
      <div className={`skin-atmo ${animate ? 'atmo-alive' : 'atmo-calm'}`} aria-hidden>
        {/* Sanfte Unterwasser-Lichtstrahlen */}
        <div className="atmo-sunbeam" style={{ left: '18%', transform: 'rotate(14deg)' }} />
        <div className="atmo-sunbeam" style={{ left: '54%', transform: 'rotate(10deg)', opacity: 0.7 }} />
        <div className="atmo-sunbeam" style={{ left: '78%', transform: 'rotate(18deg)', opacity: 0.55 }} />

        {/* Zwei sanft schwebende Quallen */}
        <svg
          className="atmo-jelly absolute right-[8%] top-[18%] h-24 w-20 opacity-40"
          viewBox="0 0 80 100"
          fill="none"
        >
          <path d="M14 42C14 22 26 10 40 10C54 10 66 22 66 42C56 46 24 46 14 42Z" fill="#38BDF8" fillOpacity="0.45" stroke="#67E8F9" strokeWidth="1.5" />
          <path d="M24 45C20 62 28 74 22 90M36 46C34 66 42 78 38 94M48 46C52 64 44 76 50 92M58 45C62 60 56 72 60 86" stroke="#67E8F9" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
        </svg>

        <svg
          className="atmo-jelly absolute bottom-[12%] left-[14%] h-16 w-14 opacity-30"
          style={{ animationDelay: '-3.5s' }}
          viewBox="0 0 80 100"
          fill="none"
        >
          <path d="M14 42C14 22 26 10 40 10C54 10 66 22 66 42C56 46 24 46 14 42Z" fill="#A78BFA" fillOpacity="0.45" stroke="#C4B5FD" strokeWidth="1.5" />
          <path d="M26 45C22 62 30 74 24 88M40 46C38 66 44 78 40 92M54 45C58 62 52 74 56 88" stroke="#C4B5FD" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
        </svg>

        {/* Aufsteigende Blaeschen */}
        {BUBBLES.map((bb, idx) => (
          <span
            key={idx}
            className="atmo-bubble"
            style={{
              left: `${bb.x}%`,
              width: `${bb.s}px`,
              height: `${bb.s}px`,
              animationDuration: `${bb.d}s`,
              animationDelay: `${bb.dl}s`,
            }}
          />
        ))}
      </div>
    )
  }

  if (skinId === 'cozy_cafe') {
    return (
      <div className={`skin-atmo ${animate ? 'atmo-alive' : 'atmo-calm'}`} aria-hidden>
        {/* Lichterketten-Bokeh */}
        {BOKEH.map((bk, idx) => (
          <span
            key={idx}
            className="atmo-bokeh"
            style={{
              left: `${bk.x}%`,
              top: `${bk.y}%`,
              width: `${bk.s}px`,
              height: `${bk.s}px`,
              background: `radial-gradient(circle, ${bk.c} 0%, transparent 70%)`,
            }}
          />
        ))}

        {/* Regentropfen an der Fensterscheibe */}
        {RAINDROPS.map((rd, idx) => (
          <span
            key={idx}
            className="atmo-rain"
            style={{
              left: `${rd.x}%`,
              height: `${rd.h}px`,
              animationDuration: `${rd.d}s`,
              animationDelay: `${rd.dl}s`,
            }}
          />
        ))}
      </div>
    )
  }

  if (skinId === 'arcade') {
    return (
      <div className={`skin-atmo ${animate ? 'atmo-alive' : 'atmo-calm'}`} aria-hidden>
        {/* Retro-Sonne am Horizont */}
        <div className="atmo-synth-sun" />
        {/* Perspektivisches Neon-Grid unten */}
        <div className="atmo-synth-grid" />
        {/* Pixel-Sterne */}
        {STARS.slice(0, 14).map((st, idx) => (
          <span
            key={idx}
            className="atmo-star"
            style={{
              left: `${st.x}%`,
              top: `${Math.min(st.y, 48)}%`,
              width: '3px',
              height: '3px',
              borderRadius: '0px',
              backgroundColor: idx % 2 === 0 ? '#22D3EE' : '#F472B6',
              animationDuration: `${st.d}s`,
              animationDelay: `${st.dl}s`,
            }}
          />
        ))}
      </div>
    )
  }

  if (skinId === 'notebook') {
    return (
      <div className="skin-atmo" aria-hidden>
        {/* Klassische rote Notizbuch-Randlinie */}
        <div className="absolute inset-y-0 left-[266px] hidden w-px bg-[#E11D48]/18 md:block" />
      </div>
    )
  }

  return null
}
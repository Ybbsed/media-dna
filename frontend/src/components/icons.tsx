import type { SVGProps } from 'react'

const base: SVGProps<SVGSVGElement> = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

export const OverviewIcon = () => (
  <svg {...base}>
    <path d="M2.5 13.5v-4M6.5 13.5v-9M10.5 13.5v-6M14 13.5H2" />
  </svg>
)
export const ReviewIcon = () => (
  <svg {...base}>
    <path d="M5 3h6v3.2a3 3 0 0 1-6 0V3Z" />
    <path d="M5 4H3a1.5 1.5 0 0 0 1.5 3H5M11 4h2a1.5 1.5 0 0 1-1.5 3H11M8 9.2V13M5.5 13h5" />
  </svg>
)
export const DnaIcon = () => (
  <svg {...base}>
    <path d="M5 2c0 4 6 4 6 8s-6 4-6 4M11 2c0 4-6 4-6 8s6 4 6 4M6 5h4M6 11h4" />
  </svg>
)
export const ChatIcon = () => (
  <svg {...base}>
    <path d="M8 2.2 9.4 5.8 13 7.2 9.4 8.6 8 12.2 6.6 8.6 3 7.2 6.6 5.8 8 2.2Z" />
    <path d="M12.5 11.5v2M11.5 12.5h2" />
  </svg>
)
export const DiscordIcon = () => (
  <svg {...base}>
    <path d="M2.5 4.2A1.7 1.7 0 0 1 4.2 2.5h7.6a1.7 1.7 0 0 1 1.7 1.7v5.6a1.7 1.7 0 0 1-1.7 1.7H7l-3 2v-2h-.2A1.7 1.7 0 0 1 2.5 9.8V4.2Z" />
    <path d="M6 6.8h.01M10 6.8h.01" strokeWidth={2} />
  </svg>
)
export const DiscoveryIcon = () => (
  <svg {...base}>
    <circle cx="7" cy="7" r="4.25" />
    <path d="m10.5 10.5 3 3" />
  </svg>
)
export const RadarIcon = () => (
  <svg {...base}>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 8l3.5-3.5M8 2.5V4M2.5 8H4" />
  </svg>
)
export const SyncIcon = () => (
  <svg {...base}>
    <path d="M13.5 6A5.5 5.5 0 0 0 3.2 4.8M2.5 10a5.5 5.5 0 0 0 10.3 1.2M3 2v3h3M13 14v-3h-3" />
  </svg>
)
export const CloseIcon = () => (
  <svg {...base}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </svg>
)

export const SettingsIcon = () => (
  <svg {...base}>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
  </svg>
)

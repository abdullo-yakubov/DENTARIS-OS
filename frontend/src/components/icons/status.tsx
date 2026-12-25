import { createIcon } from './NobaIcon'
import { pivot, soft, solid } from './shared'

const triangle = 'M10.300 4.500a2 2 0 0 1 3.400 0l7.600 13a2 2 0 0 1-1.700 3H4.400a2 2 0 0 1-1.700-3Z'
const shield = 'M12 3 4.500 6v5.500c0 4.600 3.100 7.900 7.500 9.500 4.400-1.600 7.500-4.900 7.500-9.500V6Z'

export const AlertTriangle = createIcon('AlertTriangle', <g className="nb-m nb-wiggle">
  <path {...soft} d={triangle} />
  <path d={triangle} />
  <path d="M12 9.5v4.500" />
  <circle {...solid} cx="12" cy="17.2" r="1.1" />
</g>)
export const Ban = createIcon('Ban', <>
  <circle {...soft} cx="12" cy="12" r="8.5" />
  <circle cx="12" cy="12" r="8.5" />
  <path className="nb-m nb-draw" pathLength={1} d="m6 6 12 12" />
</>)
export const CheckCircle2 = createIcon('CheckCircle2', <>
  <circle {...soft} cx="12" cy="12" r="8.5" />
  <circle cx="12" cy="12" r="8.5" />
  <path className="nb-m nb-draw" pathLength={1} d="m8 12.300 2.800 2.700L16.200 9.500" />
</>)
export const XCircle = createIcon('XCircle', <>
  <circle {...soft} cx="12" cy="12" r="8.5" />
  <circle cx="12" cy="12" r="8.5" />
  <path className="nb-m nb-pop" d="m9 9 6 6M15 9l-6 6" />
</>)
export const BellRing = createIcon('BellRing', <>
  <g className="nb-m nb-swing" style={pivot(12, 4)}>
    <path {...soft} d="M6 10a6 6 0 0 1 12 0c0 4 1 5.500 2 6.500H4c1-1 2-2.500 2-6.500Z" />
    <path d="M6 10a6 6 0 0 1 12 0c0 4 1 5.500 2 6.500H4c1-1 2-2.500 2-6.500Z" />
    <path d="M9.800 19.500a2.400 2.400 0 0 0 4.400 0" />
  </g>
  <path className="nb-m nb-blink" d="M3 8.500a8 8 0 0 1 2.500-4.700M21 8.500a8 8 0 0 0-2.500-4.700" />
</>)
export const Inbox = createIcon('Inbox', <>
  <path {...soft} d="M3.500 13H8a4 4 0 0 0 8 0h4.500v4.500A2.500 2.500 0 0 1 18 20H6a2.500 2.500 0 0 1-2.500-2.500Z" />
  <path d="M3.500 13 6 5.800A2.500 2.500 0 0 1 8.300 4h7.400A2.500 2.500 0 0 1 18 5.800L20.500 13v4.500A2.500 2.500 0 0 1 18 20H6a2.500 2.500 0 0 1-2.500-2.500Z" />
  <path d="M3.500 13H8a4 4 0 0 0 8 0h4.500" />
  <path className="nb-m nb-down" d="M10 8.500h4" />
</>)
export const Lock = createIcon('Lock', <>
  <rect {...soft} x="4.5" y="10.5" width="15" height="10" rx="2.5" />
  <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
  <path className="nb-m nb-down" d="M8 10.500V7.500a4 4 0 0 1 8 0v3" />
  <path d="M12 14.500v2" />
</>)
export const Unlock = createIcon('Unlock', <>
  <rect {...soft} x="4.5" y="10.5" width="15" height="10" rx="2.5" />
  <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
  <path className="nb-m nb-up" d="M8 10.500V7a4 4 0 0 1 7.700-1.500" />
  <path d="M12 14.500v2" />
</>)
export const ShieldCheck = createIcon('ShieldCheck', <>
  <path {...soft} d={shield} />
  <path d={shield} />
  <path className="nb-m nb-draw" pathLength={1} d="m8.500 11.800 2.500 2.500 4.500-4.800" />
</>)
export const ShieldAlert = createIcon('ShieldAlert', <>
  <path {...soft} d={shield} />
  <path d={shield} />
  <g className="nb-m nb-blink">
    <path d="M12 8v4.500" />
    <circle {...solid} cx="12" cy="16" r="1.1" />
  </g>
</>)
export const Hourglass = createIcon('Hourglass', <g className="nb-m nb-flip" style={pivot(12, 12)}>
  <path {...soft} d="M8.500 17.500 12 14.500l3.500 3v3h-7ZM9 7.500h6L12 10.500Z" />
  <path d="M5.500 3.500h13M5.500 20.500h13" />
  <path d="M7 3.500V6c0 2.500 3 4 5 6-2 2-5 3.500-5 6v2.500M17 3.500V6c0 2.500-3 4-5 6 2 2 5 3.500 5 6v2.500" />
</g>)
export const ClockIcon = createIcon('ClockIcon', <>
  <circle {...soft} cx="12" cy="12" r="8.5" />
  <circle cx="12" cy="12" r="8.5" />
  <path className="nb-m nb-spin" style={pivot(12, 12)} d="M12 12V7" />
  <path className="nb-m nb-sweep" style={pivot(12, 12)} d="m12 12 3.300 2" />
</>)

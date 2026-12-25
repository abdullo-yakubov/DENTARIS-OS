import { createIcon } from './NobaIcon'
import { soft } from './shared'

/* Small control glyphs: no fill layer. */
export const Check = createIcon('Check', <path className="nb-m nb-draw" pathLength={1} d="M4.5 12.8 9.3 17.5 19.5 6.8" />)
export const X = createIcon('X', <path className="nb-m nb-pop" d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8" />)
export const Plus = createIcon('Plus', <path className="nb-m nb-pop" d="M12 5v14M5 12h14" />)
export const Minus = createIcon('Minus', <path className="nb-m nb-shrink-in" d="M5 12h14" />)
export const ChevronDown = createIcon('ChevronDown', <path className="nb-m nb-down" d="m6.5 9.5 5.5 5.5 5.5-5.5" />)
export const ChevronLeft = createIcon('ChevronLeft', <path className="nb-m nb-left" d="M14.5 6.5 9 12l5.5 5.5" />)
export const ChevronRight = createIcon('ChevronRight', <path className="nb-m nb-right" d="M9.5 6.5 15 12l-5.5 5.5" />)
export const Menu = createIcon('Menu', <>
  <path d="M4 7h16" />
  <path className="nb-m nb-right" d="M4 12h11" />
  <path d="M4 17h16" />
</>)
export const ArrowLeft = createIcon('ArrowLeft', <path className="nb-m nb-left" d="M20 12H5M11 5.8 4.8 12l6.2 6.2" />)
export const ArrowDownToLine = createIcon('ArrowDownToLine', <>
  <path className="nb-m nb-down" d="M12 3.5v11M7 10l5 5 5-5" />
  <path d="M4.5 20h15" />
</>)
export const ArrowUpFromLine = createIcon('ArrowUpFromLine', <>
  <path className="nb-m nb-up" d="M12 15.5v-11M7 9l5-5 5 5" />
  <path d="M4.5 20h15" />
</>)
export const Download = createIcon('Download', <>
  <path className="nb-m nb-down" d="M12 3.5v10.5M7.5 10l4.5 4.5 4.5-4.5" />
  <path d="M4 15.5v2A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-2" />
</>)
export const CornerDownLeft = createIcon('CornerDownLeft', <path className="nb-m nb-left" d="M19.5 5v6.5A2.5 2.5 0 0 1 17 14H5M9.5 9.5 5 14l4.500 4.500" />)
export const LogOut = createIcon('LogOut', <>
  <path d="M10 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20H10" />
  <path className="nb-m nb-right" d="M9.5 12H20M16 8l4 4-4 4" />
</>)
export const Maximize2 = createIcon('Maximize2', <path className="nb-m nb-grow-out" d="M14.5 4H20v5.5M20 4l-6 6M9.5 20H4v-5.5M4 20l6-6" />)
export const Minimize2 = createIcon('Minimize2', <path className="nb-m nb-shrink-in" d="M14 4.5V10h5.5M14 10l6-6M10 19.5V14H4.5M10 14l-6 6" />)

export const RotateCcw = createIcon('RotateCcw', <path className="nb-m nb-left" d="M4.5 4.5v5h5M5 9.5a7.5 7.5 0 1 1-.3 4.5" />)
export const Volume2 = createIcon('Volume2', <>
  <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5Z" />
  <path className="nb-m nb-right" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.7 7.7 0 0 1 0 11" />
</>)
export const VolumeOff = createIcon('VolumeOff', <>
  <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5Z" />
  <path className="nb-m nb-pop" d="m15.5 9.5 5 5M20.5 9.5l-5 5" />
</>)
export const GraduationCap = createIcon('GraduationCap', <>
  <path className="nb-m nb-up" d="M2.5 9 12 4.5 21.5 9 12 13.5Z" />
  <path d="M6.5 11.5v4.2c1.5 1.5 3.4 2.3 5.5 2.3s4-.8 5.5-2.3v-4.2M21.5 9v5.5" />
</>)

/* Media buttons keep a soft body. */
export const Play = createIcon('Play', <g className="nb-m nb-right">
  <path {...soft} d="M7 5.5v13a1 1 0 0 0 1.500.86l11-6.500a1 1 0 0 0 0-1.720l-11-6.500A1 1 0 0 0 7 5.500Z" />
  <path d="M7 5.5v13a1 1 0 0 0 1.500.86l11-6.500a1 1 0 0 0 0-1.720l-11-6.500A1 1 0 0 0 7 5.500Z" />
</g>)
export const Pause = createIcon('Pause', <g className="nb-m nb-shrink-in">
  <path {...soft} d="M6.5 5h3.500v14H6.500zM14 5h3.500v14H14z" />
  <rect x="6.5" y="5" width="3.5" height="14" rx="1.5" />
  <rect x="14" y="5" width="3.5" height="14" rx="1.5" />
</g>)

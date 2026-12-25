import { createIcon } from './NobaIcon'
import { delay, pivot, soft, solid } from './shared'

const tooth = 'M12 5.500c-1.400-1.200-2.800-2-4.400-2C5 3.500 3.500 5.500 3.500 8.300c0 2 .8 3.400 1.500 4.900.6 1.400.8 3 1.100 4.600.3 1.800.8 2.900 1.9 2.900 1.200 0 1.500-1.300 1.800-3 .3-1.500.8-2.700 2.200-2.700s1.900 1.200 2.2 2.700c.3 1.700.6 3 1.800 3 1.100 0 1.600-1.100 1.900-2.900.3-1.600.5-3.200 1.1-4.600.7-1.500 1.500-2.900 1.500-4.900 0-2.800-1.500-4.800-4.100-4.800-1.600 0-3 .8-4.400 2Z'
const cog = 'M9.84 5.34 L10.24 2.97 L13.76 2.97 L14.16 5.34 L16.68 6.8 L18.94 5.96 L20.7 9 L18.85 10.54 L18.85 13.46 L20.7 15 L18.94 18.04 L16.68 17.2 L14.16 18.66 L13.76 21.03 L10.24 21.03 L9.84 18.66 L7.32 17.2 L5.06 18.04 L3.3 15 L5.15 13.46 L5.15 10.54 L3.3 9 L5.06 5.96 L7.32 6.8Z'
const wrench = 'M14.500 3.800a5.500 5.500 0 0 0-5 7.400L3.8 16.900a2.300 2.300 0 0 0 3.3 3.3l5.7-5.7a5.500 5.500 0 0 0 7.400-6.5l-3.2 3.200-3.5-.7-.7-3.5 3.2-3.200a5.500 5.500 0 0 0-1.5 0Z'

export const ToothIcon = createIcon('ToothIcon', <g className="nb-m nb-wiggle">
  <path {...soft} d={tooth} />
  <path d={tooth} />
  <path className="nb-m nb-draw" pathLength={1} d="M7 7.500c.6-.9 1.6-1.100 2.600-.7" />
</g>)

/* Dental chair in profile: one padded shell (reclined back, seat, leg rest) on a pedestal. */
const chairShell = 'M3.2 7.8a1.8 1.8 0 0 1 3.2-1.6L9.4 12h5.1l4.5-1.7a1.6 1.6 0 0 1 1.2 3l-4.8 1.9a3 3 0 0 1-1 .2H9.6a3 3 0 0 1-2.7-1.7Z'
const chairBase = <path d="M12 15.5V20M8.5 20.5h8" />
const chairBody = (
  <g className="nb-m nb-recline" style={pivot(10, 14)}>
    <path {...soft} d={chairShell} />
    <path d={chairShell} />
  </g>
)

export const Armchair = createIcon('Armchair', <>{chairBody}{chairBase}</>)
export const ChairIcon = createIcon('ChairIcon', <>
  {chairBody}
  {chairBase}
  <path d="M20 8.5v-5h-4.5" />
  <g className="nb-m nb-swing" style={pivot(15.5, 3.5)}>
    <path {...soft} d="M12.5 7a3 3.5 0 0 1 6 0Z" />
    <path d="M12.5 7a3 3.5 0 0 1 6 0Z" />
  </g>
</>)
export const Stethoscope = createIcon('Stethoscope', <>
  <circle {...soft} cx="18.5" cy="11" r="2.5" />
  <path d="M6 3.500H4.500V9a5 5 0 0 0 10 0V3.500H13" />
  <path className="nb-m nb-draw" pathLength={1} d="M9.500 14v2a4.500 4.500 0 0 0 9 0v-2.500" />
  <circle className="nb-m nb-beat" cx="18.5" cy="11" r="2.5" />
</>)
export const HeartPulse = createIcon('HeartPulse', <g className="nb-m nb-beat">
  <path {...soft} d="M12 20.500C7 17 3.500 13.500 3.500 9a4.500 4.500 0 0 1 8.500-2 4.500 4.500 0 0 1 8.500 2c0 4.500-3.500 8-8.500 11.500Z" />
  <path d="M3.800 10.500C3.6 10 3.5 9.500 3.5 9a4.500 4.500 0 0 1 8.500-2 4.500 4.500 0 0 1 8.5 2c0 4.500-3.5 8-8.5 11.500-2.4-1.700-4.500-3.400-6-5.200" />
  <path className="nb-m nb-draw" pathLength={1} d="M3 12.500h5l1.500-2.500 3 5.500 2-4 1 1h3" />
</g>)
export const Pill = createIcon('Pill', <g className="nb-m nb-wiggle">
  <path {...soft} d="m8.500 8.500 7 7-2.800 2.800a4.950 4.950 0 0 1-7-7Z" />
  <path d="M5.700 11.300 11.3 5.7a4.950 4.950 0 0 1 7 7l-5.6 5.600a4.950 4.950 0 0 1-7-7ZM8.500 8.500l7 7" />
</g>)
export const FlaskConical = createIcon('FlaskConical', <>
  <path {...soft} d="M7.200 14h9.600l2 3.700a2 2 0 0 1-1.800 3H7a2 2 0 0 1-1.8-3Z" />
  <path d="M8.500 3.500h7M10 3.500v5.800l-4.8 8.400a2 2 0 0 0 1.8 3h10a2 2 0 0 0 1.8-3L14 9.300V3.500M7.200 14h9.600" />
  <circle {...solid} className="nb-m nb-up" cx="10.5" cy="17.5" r="1.1" />
  <circle {...solid} className="nb-m nb-up" style={delay(0.2)} cx="13.8" cy="16.3" r=".9" />
</>)
export const Building2 = createIcon('Building2', <>
  <path {...soft} d="M5 6a2.500 2.500 0 0 1 2.500-2.500h5A2.500 2.500 0 0 1 15 6v14.500H5Z" />
  <path d="M5 20.500V6a2.500 2.500 0 0 1 2.500-2.500h5A2.500 2.500 0 0 1 15 6v14.500M15 10h2.500A2.500 2.500 0 0 1 20 12.500v8M3 20.500h18" />
  <path className="nb-m nb-blink" d="M10 7v4M8 9h4" />
  <path d="M8.500 20.500v-4h3v4" />
</>)
export const DoorOpen = createIcon('DoorOpen', <>
  <g className="nb-m nb-swivel" style={pivot(6, 12)}>
    <path {...soft} d="m6 4 8-1v18l-8-1Z" />
    <path d="m6 4 8-1v18l-8-1Z" />
    <circle {...solid} cx="11.5" cy="12.5" r="1.1" />
  </g>
  <path d="M14 4.500h2.500A1.500 1.500 0 0 1 18 6v14h3M3 20h3" />
</>)
export const ScanSearch = createIcon('ScanSearch', <>
  <path d="M3.500 8V6A2.500 2.500 0 0 1 6 3.500h2M16 3.500h2A2.500 2.500 0 0 1 20.500 6v2M20.500 16v2a2.500 2.500 0 0 1-2.500 2.500h-2M8 20.500H6A2.500 2.500 0 0 1 3.500 18v-2" />
  <g className="nb-m nb-scan">
    <circle {...soft} cx="11.5" cy="11.5" r="4" />
    <circle cx="11.5" cy="11.5" r="4" />
    <path d="m14.500 14.500 2.500 2.500" />
  </g>
</>)
export const Wrench = createIcon('Wrench', <g className="nb-m nb-wiggle" style={pivot(7, 17)}>
  <path {...soft} d={wrench} />
  <path d={wrench} />
</g>)
export const Settings = createIcon('Settings', <g className="nb-m nb-gear" style={pivot(12, 12)}>
  <path {...soft} d={cog} />
  <path d={cog} />
  <circle cx="12" cy="12" r="3" />
</g>)

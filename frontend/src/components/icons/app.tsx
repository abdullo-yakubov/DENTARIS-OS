import { createIcon } from './NobaIcon'
import { delay, pivot, soft, solid } from './shared'

export const LayoutDashboard = createIcon('LayoutDashboard', <>
  <rect {...soft} x="3.5" y="3.5" width="7" height="9.5" rx="2.5" />
  <rect {...soft} x="13.5" y="11" width="7" height="9.5" rx="2.5" />
  <rect className="nb-m nb-shrink-in" x="3.5" y="3.5" width="7" height="9.5" rx="2.5" />
  <rect className="nb-m nb-shrink-in" style={delay(0.1)} x="13.5" y="3.5" width="7" height="4.5" rx="1.8" />
  <rect className="nb-m nb-shrink-in" style={delay(0.2)} x="13.5" y="11" width="7" height="9.5" rx="2.5" />
  <rect className="nb-m nb-shrink-in" style={delay(0.3)} x="3.5" y="16" width="7" height="4.5" rx="1.8" />
</>)
export const Banknote = createIcon('Banknote', <g className="nb-m nb-up">
  <rect {...soft} x="2.5" y="6" width="19" height="12" rx="2.5" />
  <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
  <circle className="nb-m nb-swivel" cx="12" cy="12" r="2.8" />
  <path d="M6 12h.01M18 12h.01" />
</g>)
export const Wallet = createIcon('Wallet', <>
  <path {...soft} d="M3.500 8.500h15a2 2 0 0 1 2 2v7a2.500 2.500 0 0 1-2.500 2.500H6a2.500 2.500 0 0 1-2.500-2.500Z" />
  <path className="nb-m nb-up" d="M6 8.500 15.5 4a1.500 1.500 0 0 1 2.1 1.4v3.1" />
  <path d="M3.500 8.500h15a2 2 0 0 1 2 2v7a2.500 2.500 0 0 1-2.500 2.5H6a2.500 2.500 0 0 1-2.500-2.500Z" />
  <path d="M20.500 12H17a2 2 0 0 0 0 4h3.500" />
</>)
export const Boxes = createIcon('Boxes', <>
  <path {...soft} d="M3 13h8.500v7.500H5A2 2 0 0 1 3 18.500ZM12.500 13H21v5.500a2 2 0 0 1-2 2h-6.5Z" />
  <rect x="3" y="13" width="8.5" height="7.5" rx="1.8" />
  <rect x="12.5" y="13" width="8.5" height="7.5" rx="1.8" />
  <g className="nb-m nb-up">
    <rect x="7.75" y="3.5" width="8.5" height="7.5" rx="1.8" />
    <path d="M10.500 3.500V6h3V3.500" />
  </g>
</>)
export const Languages = createIcon('Languages', <>
  <rect {...soft} x="11" y="11" width="10.5" height="10" rx="2.5" />
  <path className="nb-m nb-left" d="M3 5.500h10M8 3.500v2M11 5.500c-1 4.500-4 7.500-7.5 9M5.500 8.500c1.2 2.500 3 4.5 5 5.500" />
  <path className="nb-m nb-up" d="m12.500 20.500 4-9 4 9M14 17.500h5" />
</>)
export const Monitor = createIcon('Monitor', <>
  <rect {...soft} x="3" y="4" width="18" height="12.5" rx="2.5" />
  <rect x="3" y="4" width="18" height="12.5" rx="2.5" />
  <path d="M12 16.500v4M8 20.500h8" />
  <path className="nb-m nb-draw" pathLength={1} d="M7 12.500 10 9.5l2.500 2.500L17 8" />
</>)
export const Moon = createIcon('Moon', <g className="nb-m nb-swing">
  <path {...soft} d="M10.500 3.500a8.500 8.500 0 1 0 10 10A7 7 0 0 1 10.500 3.500Z" />
  <path d="M10.500 3.500a8.500 8.500 0 1 0 10 10A7 7 0 0 1 10.500 3.500Z" />
  <path className="nb-m nb-blink" d="M17.500 3.500v4M15.500 5.500h4" />
</g>)
export const Sun = createIcon('Sun', <>
  <circle {...soft} cx="12" cy="12" r="4.5" />
  <circle cx="12" cy="12" r="4.5" />
  <path className="nb-m nb-gear" style={pivot(12, 12)} d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.4M17.300 17.3l1.400 1.4M5.300 18.700l1.400-1.4M17.300 6.700l1.4-1.4" />
</>)
export const Search = createIcon('Search', <g className="nb-m nb-scan">
  <circle {...soft} cx="10.5" cy="10.5" r="6.5" />
  <circle cx="10.5" cy="10.5" r="6.5" />
  <path d="m15.500 15.5 5 5" />
</g>)
export const Command = createIcon('Command', <g className="nb-m nb-shrink-in">
  <rect {...soft} x="9" y="9" width="6" height="6" />
  <path d="M9 9V6.500A2.500 2.500 0 1 0 6.5 9h11A2.500 2.500 0 1 0 15 6.500v11a2.500 2.500 0 1 0 2.500-2.500h-11A2.500 2.500 0 1 0 9 17.500Z" />
</g>)
export const GaugeIcon = createIcon('GaugeIcon', <>
  <path {...soft} d="M3 17a9 9 0 0 1 18 0v1.500H3Z" />
  <path d="M3.500 18.500A9 9 0 0 1 3 16a9 9 0 0 1 18 0 9 9 0 0 1-.5 2.5" />
  <path className="nb-m nb-sweep" style={pivot(12, 16)} d="m12 16 3.800-4.300" />
  <circle {...solid} cx="12" cy="16" r="1.6" />
</>)
export const SparkIcon = createIcon('SparkIcon', <>
  <g className="nb-m nb-pop">
    <path {...soft} d="M10 4c.8 4.500 2.500 6.200 7 7-4.500.8-6.200 2.500-7 7-.8-4.500-2.500-6.200-7-7 4.500-.8 6.200-2.500 7-7Z" />
    <path d="M10 4c.8 4.500 2.500 6.200 7 7-4.500.8-6.200 2.500-7 7-.8-4.500-2.500-6.200-7-7 4.500-.8 6.200-2.500 7-7Z" />
  </g>
  <path className="nb-m nb-blink" d="M18.500 3v4M16.500 5h4M18.500 17v3M17 18.500h3" />
</>)
/* Three in a row; the filled one is next. */
export const QueueIcon = createIcon('QueueIcon', <>
  <circle {...solid} cx="5" cy="7" r="2.4" />
  <path {...solid} d="M2.5 19v-4.5a2.5 2.5 0 0 1 5 0V19Z" />
  <g className="nb-m nb-left" style={delay(0.1)}>
    <circle {...soft} cx="12" cy="7" r="2.2" />
    <circle cx="12" cy="7" r="2.2" />
    <path d="M10 19v-4.5a2 2 0 0 1 4 0V19" />
  </g>
  <g className="nb-m nb-left" style={delay(0.2)}>
    <circle cx="19" cy="7" r="2.2" />
    <path d="M17 19v-4.5a2 2 0 0 1 4 0V19" />
  </g>
</>)
export const RouteIcon = createIcon('RouteIcon', <>
  <circle {...soft} cx="6" cy="18" r="2.8" />
  <circle {...soft} cx="18" cy="6" r="2.8" />
  <circle cx="6" cy="18" r="2.8" />
  <circle className="nb-m nb-pop" style={delay(0.6)} cx="18" cy="6" r="2.8" />
  <path className="nb-m nb-draw" pathLength={1} d="M9 18h6a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6" />
</>)
export const TrendIcon = createIcon('TrendIcon', <>
  <path {...soft} d="m3.500 16.500 5.500-5.500 4 3.500 7.500-7.500v13.5h-17Z" />
  <path className="nb-m nb-draw" pathLength={1} d="m3.500 16.500 5.500-5.500 4 3.500 7.500-7.500" />
  <path className="nb-m nb-pop" style={delay(0.5)} d="M15.500 7h5v5" />
  <path d="M3.500 20.500h17" />
</>)

const eye = 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z'
export const Eye = createIcon('Eye', <>
  <path {...soft} d={eye} />
  <path d={eye} />
  <circle className="nb-m nb-scan" cx="12" cy="12" r="3" />
</>)
export const EyeOff = createIcon('EyeOff', <>
  <path {...soft} d={eye} />
  <path d={eye} />
  <circle cx="12" cy="12" r="3" />
  <path className="nb-m nb-draw" pathLength={1} d="m4 4 16 16" />
</>)
export const LinkIcon = createIcon('LinkIcon', <>
  <path className="nb-m nb-right" d="M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5" />
  <path className="nb-m nb-left" d="M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
</>)
export const CopyIcon = createIcon('CopyIcon', <>
  <path d="M5.5 15.5a2 2 0 0 1-2-2V6A2.5 2.5 0 0 1 6 3.5h7.5a2 2 0 0 1 2 2" />
  <g className="nb-m nb-up">
    <rect {...soft} x="8.5" y="8.5" width="12" height="12" rx="2.5" />
    <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" />
  </g>
</>)
export const CoinsIcon = createIcon('CoinsIcon', <>
  <path {...soft} d="M10 12.5c0-1.3 2.5-2.3 5.5-2.3s5.5 1 5.5 2.3v5.8c0 1.3-2.5 2.2-5.5 2.2s-5.5-.9-5.5-2.2Z" />
  <path d="M3 6v9c0 1 1.5 1.8 3.5 2.1M3 10.5c0 1 1.5 1.8 3.5 2.1M13 6v1" />
  <ellipse cx="8" cy="6" rx="5" ry="2.5" />
  <g className="nb-m nb-up">
    <ellipse cx="15.5" cy="12.5" rx="5.5" ry="2.3" />
    <path d="M10 12.5v5.8c0 1.3 2.5 2.2 5.5 2.2s5.5-.9 5.5-2.2v-5.8M10 15.5c0 1.3 2.5 2.2 5.5 2.2s5.5-.9 5.5-2.2" />
  </g>
</>)

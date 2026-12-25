import { createIcon } from './NobaIcon'
import { delay, pivot, soft, solid } from './shared'

const calendar = <>
  <path {...soft} d="M3.500 10V7.500A2.500 2.500 0 0 1 6 5h12a2.500 2.500 0 0 1 2.500 2.500V10Z" />
  <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
  <path d="M3.500 10h17M8 3v4M16 3v4" />
</>
const clipboard = <>
  <rect {...soft} x="5" y="5" width="14" height="16" rx="2.5" />
  <path d="M9 5H7.500A2.500 2.500 0 0 0 5 7.500v11A2.500 2.500 0 0 0 7.500 21h9a2.500 2.500 0 0 0 2.500-2.500v-11A2.500 2.500 0 0 0 16.500 5H15" />
  <rect x="9" y="3" width="6" height="4" rx="1.5" />
</>

export const CalendarDays = createIcon('CalendarDays', <>
  {calendar}
  <circle {...solid} className="nb-m nb-pop" cx="8" cy="14" r="1.1" />
  <circle {...solid} className="nb-m nb-pop" style={delay(0.08)} cx="12" cy="14" r="1.1" />
  <circle {...solid} className="nb-m nb-pop" style={delay(0.16)} cx="16" cy="14" r="1.1" />
  <circle {...solid} className="nb-m nb-pop" style={delay(0.24)} cx="8" cy="17.2" r="1.1" />
  <circle {...solid} className="nb-m nb-pop" style={delay(0.32)} cx="12" cy="17.2" r="1.1" />
</>)
export const CalendarCheck = createIcon('CalendarCheck', <>
  {calendar}
  <path className="nb-m nb-draw" pathLength={1} d="m8.500 15 2.400 2.400 4.600-4.600" />
</>)
export const CalendarPlus = createIcon('CalendarPlus', <>
  {calendar}
  <path className="nb-m nb-pop" d="M12 12.500v5.500M9.250 15.250h5.500" />
</>)
export const ClipboardCheck = createIcon('ClipboardCheck', <>
  {clipboard}
  <path className="nb-m nb-draw" pathLength={1} d="m8.500 13.800 2.500 2.500 4.500-4.800" />
</>)
export const ClipboardList = createIcon('ClipboardList', <>
  {clipboard}
  <path className="nb-m nb-draw" pathLength={1} d="M11.500 11.500H16" />
  <path className="nb-m nb-draw" style={delay(0.2)} pathLength={1} d="M11.500 16H16" />
  <circle {...solid} cx="8.5" cy="11.5" r="1.1" />
  <circle {...solid} cx="8.5" cy="16" r="1.1" />
</>)
export const FilePlus2 = createIcon('FilePlus2', <>
  <path {...soft} d="M14 3v3.500A2 2 0 0 0 16 8.500h3.500Z" />
  <path d="M10 21H7.500A2.500 2.500 0 0 1 5 18.500v-13A2.500 2.500 0 0 1 7.500 3H14l5.500 5.500V12M14 3v3.500a2 2 0 0 0 2 2h3.500" />
  <path className="nb-m nb-pop" d="M16.500 14.500v6M13.500 17.500h6" />
</>)
export const ReceiptText = createIcon('ReceiptText', <g className="nb-m nb-feed">
  <path {...soft} d="M5.500 3.500h13v17l-2.200-1.500-2.100 1.500-2.200-1.500-2.200 1.500L7.700 19l-2.200 1.500Z" />
  <path d="M5.500 3.500h13v17l-2.200-1.500-2.100 1.500-2.200-1.500-2.200 1.500L7.700 19l-2.200 1.500Z" />
  <path d="M9 8h6M9 11.500h6M9 15h3" />
</g>)
export const ScrollText = createIcon('ScrollText', <>
  <path {...soft} d="M3 17.500h11v1A2.500 2.500 0 0 1 11.500 21h-6A2.500 2.500 0 0 1 3 18.500Z" />
  <path d="M7 17.500v-12A2.500 2.500 0 0 1 9.500 3h9A2.500 2.500 0 0 1 21 5.500V8h-4" />
  <path d="M17 5.500v13a2.500 2.500 0 0 1-5 0v-1H3v1A2.500 2.500 0 0 0 5.500 21h9" />
  <path className="nb-m nb-draw" pathLength={1} d="M10.500 8h3M10.500 12h3" />
</>)
export const Paperclip = createIcon('Paperclip', <g className="nb-m nb-wiggle">
  <path {...soft} d="M7 8h7v8.500a1.500 1.500 0 0 1-3 0V8Z" />
  <path d="M18 8v8.500a5.500 5.500 0 0 1-11 0v-10a3.500 3.500 0 0 1 7 0v10a1.500 1.500 0 0 1-3 0V8" />
</g>)
export const Pencil = createIcon('Pencil', <>
  <g className="nb-m nb-write" style={pivot(4.5, 19.5)}>
    <path {...soft} d="m14 6 4 4-9.500 9.500L4 20.500l1-4.500Z" />
    <path d="M15.500 4.500a2.100 2.100 0 0 1 3 0l1 1a2.100 2.100 0 0 1 0 3l-11 11L4 20.500l1-4.500ZM13.500 6.500l4 4" />
  </g>
  <path d="M13.500 20.500H20" />
</>)
export const Printer = createIcon('Printer', <>
  <rect {...soft} x="3" y="8.5" width="18" height="9" rx="2.5" />
  <path d="M7 17.500H5.500A2.500 2.500 0 0 1 3 15v-4a2.500 2.500 0 0 1 2.500-2.500h13A2.500 2.500 0 0 1 21 11v4a2.500 2.500 0 0 1-2.500 2.500H17" />
  <path d="M7 8.500v-5h10v5" />
  <path className="nb-m nb-feed" d="M7 14h10v6.500H7Z" />
  <circle {...solid} cx="17.5" cy="11.5" r="1" />
</>)
export const Archive = createIcon('Archive', <>
  <path {...soft} d="M5 9h14v9a2.500 2.500 0 0 1-2.500 2.500h-9A2.500 2.500 0 0 1 5 18Z" />
  <rect className="nb-m nb-down" x="3" y="4" width="18" height="5" rx="1.5" />
  <path d="M5 9v9a2.500 2.500 0 0 0 2.500 2.500h9A2.500 2.500 0 0 0 19 18V9M10 13h4" />
</>)
export const ArchiveRestore = createIcon('ArchiveRestore', <>
  <path {...soft} d="M5 9h14v9a2.500 2.500 0 0 1-2.500 2.500h-9A2.500 2.500 0 0 1 5 18Z" />
  <rect x="3" y="4" width="18" height="5" rx="1.5" />
  <path d="M5 9v9a2.500 2.500 0 0 0 2.500 2.500H8M19 9v9a2.500 2.500 0 0 1-2.500 2.500H16" />
  <path className="nb-m nb-up" d="M12 20.500V13M9 15.500l3-3 3 3" />
</>)
export const Trash2 = createIcon('Trash2', <>
  <path {...soft} d="M5.500 7h13L17.700 18.700A2.500 2.500 0 0 1 15.200 21H8.800a2.500 2.500 0 0 1-2.500-2.300Z" />
  <path d="m5.500 7 .8 11.700A2.500 2.500 0 0 0 8.800 21h6.400a2.500 2.500 0 0 0 2.500-2.300L18.500 7M10 11v6M14 11v6" />
  <path className="nb-m nb-wiggle" d="M3.500 7h17M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
</>)
/* Online booking: a calendar with a confirmation badge. */
export const CalendarCheckIcon = createIcon('CalendarCheckIcon', <>
  <path {...soft} d="M3.5 10V7.5A2.5 2.5 0 0 1 6 5h12a2.5 2.5 0 0 1 2.5 2.5V10Z" />
  <path d="M10.5 20.5H6A2.5 2.5 0 0 1 3.5 18V7.5A2.5 2.5 0 0 1 6 5h12a2.5 2.5 0 0 1 2.5 2.5V11M3.5 10h17M8 3v4M16 3v4" />
  <circle {...soft} cx="17" cy="17" r="4.5" />
  <circle cx="17" cy="17" r="4.5" />
  <path className="nb-m nb-draw" pathLength={1} d="m15 17.1 1.5 1.5 2.7-3" />
</>)
/* Documents and consents: a page with a signature on it. */
export const FileSignatureIcon = createIcon('FileSignatureIcon', <>
  <path {...soft} d="M7.5 3H14l5 5.5v10a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5v-13A2.5 2.5 0 0 1 7.5 3Z" />
  <path d="M7.5 3H14l5 5.5v10a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5v-13A2.5 2.5 0 0 1 7.5 3ZM14 3v3.5a2 2 0 0 0 2 2h3M8.5 9H11" />
  <path className="nb-m nb-draw" pathLength={1} d="M8 17c1-2.5 2.8-5 3.2-3.3.3 1.3-1 3 .2 3.1 1 .1 1.5-1.6 2.4-1.5.8.1.4 1.5 2.2 1.2" />
</>)

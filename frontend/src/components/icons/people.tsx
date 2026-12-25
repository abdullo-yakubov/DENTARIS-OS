import { createIcon } from './NobaIcon'
import { delay, pivot, soft, solid } from './shared'

const person = <>
  <circle {...soft} cx="10" cy="7.5" r="4" />
  <circle cx="10" cy="7.5" r="4" />
  <path d="M3 20.500c0-3.900 3.100-6.500 7-6.500 1.100 0 2.200.2 3.100.6" />
</>

export const User = createIcon('User', <>
  <path {...soft} d="M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5Z" />
  <circle {...soft} cx="12" cy="7.5" r="4" />
  <circle className="nb-m nb-up" cx="12" cy="7.5" r="4" />
  <path d="M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5" />
</>)
export const Users = createIcon('Users', <>
  <circle {...soft} cx="9" cy="8" r="3.8" />
  <g className="nb-m nb-up">
    <circle cx="9" cy="8" r="3.8" />
    <path d="M2.500 20c0-3.700 2.900-6 6.500-6s6.500 2.300 6.500 6" />
  </g>
  <path className="nb-m nb-up" style={delay(0.15)} d="M15.500 4.500a3.600 3.600 0 0 1 0 7M18 14.800c2.100.9 3.500 2.700 3.500 5.200" />
</>)
export const UserPlus = createIcon('UserPlus', <>
  {person}
  <path className="nb-m nb-pop" d="M18 13v7M14.500 16.500h7" />
</>)
export const UserMinus = createIcon('UserMinus', <>
  {person}
  <path className="nb-m nb-left" d="M14.500 16.500h7" />
</>)
export const UserCog = createIcon('UserCog', <>
  {person}
  <g className="nb-m nb-gear" style={pivot(17.5, 17)}>
    <circle cx="17.5" cy="17" r="2.2" />
    <path d="M17.5 13v1.8M17.5 19.2V21M14 15l1.6.9M19.4 18.1l1.6.9M14 19l1.6-.9M19.4 15.9l1.6-.9" />
  </g>
</>)
export const Phone = createIcon('Phone', <g className="nb-m nb-wiggle">
  <path {...soft} d="M6.500 3.500h2L10.500 8 8.300 9.800a12 12 0 0 0 5.900 5.900L16 13.500l4.500 2v2a3 3 0 0 1-3 3C9.800 20.500 3.500 14.200 3.500 6.500a3 3 0 0 1 3-3Z" />
  <path d="M6.500 3.500h2L10.500 8 8.300 9.800a12 12 0 0 0 5.900 5.900L16 13.500l4.500 2v2a3 3 0 0 1-3 3C9.800 20.500 3.500 14.200 3.500 6.500a3 3 0 0 1 3-3Z" />
</g>)
export const BadgeIcon = createIcon('BadgeIcon', <g className="nb-m nb-swing" style={pivot(12, 3)}>
  <rect {...soft} x="4" y="5" width="16" height="16" rx="2.5" />
  <rect x="4" y="5" width="16" height="16" rx="2.5" />
  <path d="M10 3h4v4h-4zM8 18c.5-1.800 2-2.800 4-2.800s3.500 1 4 2.800" />
  <circle cx="12" cy="11.5" r="1.9" />
</g>)
export const KeyIcon = createIcon('KeyIcon', <g className="nb-m nb-wiggle" style={pivot(8, 15)}>
  <circle {...soft} cx="8" cy="15.5" r="4.8" />
  <circle cx="8" cy="15.5" r="4.8" />
  <path d="m11.500 12 8.500-8.500M16.500 7l3 3M14 9.500l2 2" />
  <circle {...solid} cx="7" cy="16.5" r="1.2" />
</g>)

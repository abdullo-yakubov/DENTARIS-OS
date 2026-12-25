// Facial views in a 40 x 72 box: root apex at the top, biting edge at the bottom, mesial towards +x, neck near y = 44.
import type { Template } from './orientation'

export interface ToothPaths {
  root: string
  /** Root that lies behind the others (palatal root of upper molars). */
  back?: string
  crown: string
  /** Cemento-enamel junction. */
  neck: string
  /** Grooves and ridges of the crown. */
  detail: string
  /** Left and right edge of the crown. */
  span: [number, number]
  /** Where a root canal filling is drawn. */
  canals: string
}

const molarCrown = 'M9 45C14 42.5 26 42.5 31 45C35 50 35.5 58 33.5 63.5C31.5 67.5 28 68.5 25.5 66.5Q23 64.5 20.5 65.5Q18 64.5 15 67C11.5 69 8 67 6.5 63C4.8 57 5.5 50 9 45Z'
const molarNeck = 'M9 45C14 42.5 26 42.5 31 45'
const lowerMolarCrown = 'M8.5 45C14 42.8 26 42.8 31.5 45C35.5 50 36 58 34 63C32 67 29.5 67.5 27.5 65.5Q25.5 63.5 23.5 66Q21 68.5 18.5 65.5Q16 63.5 13.5 66C10.5 68.5 7 66.5 5.8 62C4.5 56 5 50 8.5 45Z'
const palatal = 'M15 45C16 30 17.5 14 19 10Q20.5 7.5 22 10C23.5 16 24.5 30 25 45Z'
const premolarCrown = 'M14 44C17 41.5 23 41.5 26 44C29 49 29.5 56 28 62C26 65 23 66 21 68Q20 68.8 19 68C17 66 14 65 12 62C10.5 56 11 49 14 44Z'
const premolarNeck = 'M14 44C17 41.5 23 41.5 26 44'
const oneCanal = 'M20 55V16'
const twoCanals = 'M17 54C14 44 11 30 11 18M23 54C26 44 30 30 30 18'
const premolarDetail = 'M20 66C20 60 20 55 20 50M15 62Q17 62.5 18 64.5M25 62Q23 62.5 22 64.5'
const lowerIncisorRoot = 'M16.6 45C16.8 32 17.6 18 18.8 13Q19.8 11 21 13C22.2 20 23.3 32 23.4 45Z'

export const SHAPES: Record<Template, ToothPaths> = {
  upperCentral: {
    span: [11.3, 29.4], canals: oneCanal,
    root: 'M14.2 45C14.5 32 16 16 18.2 9Q19.5 6 21 9C24 18 25.8 32 25.8 45Z',
    crown: 'M14 44C17 41 23 41 26 44C28 50 29.5 58 29.2 67Q29 68.5 27 68.5L15 68C12 67.6 11.2 65 11.4 62C11.8 55 12.5 49 14 44Z',
    neck: 'M14 44C17 41 23 41 26 44',
    detail: 'M17.5 66C17.3 60 17.6 56 18 52M23 66C23.2 60 23 56 22.6 52',
  },
  upperLateral: {
    span: [13.4, 27.1], canals: oneCanal,
    root: 'M15.7 45C16 33 17 18 17.8 12Q18.8 8.5 20.5 11C22.5 19 24.3 33 24.4 45Z',
    crown: 'M15.5 44C18 41.5 22.5 41.5 24.5 44C26.5 50 27.5 57 27 65Q26.6 67.5 23.5 67.5L17.5 67C14 66.5 13.2 62 13.6 58C14 52 14.5 48 15.5 44Z',
    neck: 'M15.5 44C18 41.5 22.5 41.5 24.5 44',
    detail: 'M18.5 65C18.3 59 18.6 56 19 52M22.5 65C22.7 59 22.4 56 22 52',
  },
  upperCanine: {
    span: [11.5, 28.5], canals: oneCanal,
    root: 'M13.8 44C14.5 28 16 10 18 4Q19.5 1.5 21.2 4C24 14 26.2 30 26.2 44Z',
    crown: 'M13.5 43C17 40 23 40 26.5 43C29 48 29 54 28 59L21.5 68.5Q20.7 69.8 19.8 68.6L12.5 60C11 54 11.5 48 13.5 43Z',
    neck: 'M13.5 43C17 40 23 40 26.5 43',
    detail: 'M20.6 66C20.3 59 20 52 20 47',
  },
  upperPremolar1: {
    span: [11, 29], canals: 'M20 55C20 40 16 28 17 16M20 55C20 40 24 28 24 16',
    root: 'M14.2 45C14 32 14.5 20 15.8 13Q17 10.5 18 13C19 19 19.5 23 20 25C20.5 23 21.5 18 23 13.5Q24.3 11 25 14C26.2 22 26 34 25.8 45Z',
    crown: premolarCrown, neck: premolarNeck, detail: premolarDetail,
  },
  upperPremolar2: {
    span: [11, 29], canals: oneCanal,
    root: 'M14.2 45C14.5 32 16 19 18 13Q19.3 10.5 21 13C23.8 21 25.6 33 25.8 45Z',
    crown: premolarCrown, neck: premolarNeck, detail: premolarDetail,
  },
  upperMolar: {
    span: [5.5, 35], canals: twoCanals,
    back: palatal,
    root: 'M9.5 46C8.5 35 7.5 22 9 15Q10.5 12.5 12 15C13.5 24 15.5 33 20 37C24 33 26 25 28.5 16Q30.2 13 31.5 16C33 25 31.5 37 30.5 46Z',
    crown: molarCrown, neck: molarNeck,
    detail: 'M20.5 65.5C20.5 60 20.3 57 20 54M10 62Q13 61 15 63.5M31 62Q28 61 25.5 63.5',
  },
  lowerCentral: {
    span: [14.3, 25.9], canals: oneCanal,
    root: lowerIncisorRoot,
    crown: 'M16.5 44C18.5 42 21.5 42 23.5 44C25 50 26 58 25.8 66.5Q25.6 67.4 24.5 67.4L15.5 67.2Q14.5 67.2 14.4 66.3C14.2 58 15 50 16.5 44Z',
    neck: 'M16.5 44C18.5 42 21.5 42 23.5 44',
    detail: 'M18.5 65C18.6 60 18.8 56 19 53M21.5 65C21.4 60 21.2 56 21 53',
  },
  lowerLateral: {
    span: [13.9, 27], canals: oneCanal,
    root: lowerIncisorRoot,
    crown: 'M16 44C18 42 22 42 24 44C25.5 50 27 58 26.8 66Q26.3 68 23 67.5L14.8 66.6Q14 66.4 14 65.5C13.8 58 14.5 50 16 44Z',
    neck: 'M16 44C18 42 22 42 24 44',
    detail: 'M18.3 65C18.4 60 18.7 56 19 53M22 65.5C21.9 60 21.6 56 21.3 53',
  },
  lowerCanine: {
    span: [13, 27.6], canals: oneCanal,
    root: 'M15 44C15.5 30 16.8 14 18.5 8Q19.8 5.5 21.2 8C23.4 17 25 30 25 44Z',
    crown: 'M14.5 43.5C17.5 41 22.5 41 25.5 43.5C27.5 49 28 55 27 60L21.5 68Q20.7 69.2 19.8 68.2L14 61C12.8 55 13 49 14.5 43.5Z',
    neck: 'M14.5 43.5C17.5 41 22.5 41 25.5 43.5',
    detail: 'M20.6 66C20.3 59 20 52 20 47',
  },
  lowerPremolar: {
    span: [11, 29], canals: oneCanal,
    root: 'M14.8 45C15.3 32 16.5 20 18.3 14Q19.6 11.5 21.2 14C23.3 22 25 33 25.2 45Z',
    crown: premolarCrown, neck: premolarNeck, detail: premolarDetail,
  },
  lowerMolar: {
    span: [5, 35.6], canals: twoCanals,
    root: 'M9 46C8 34 6 22 8 14Q10 11 12.5 14C14.5 22 15 33 20 37C25 33 25.5 22 28 13.5Q30.2 11 31.8 14C33 24 31.5 36 31 46Z',
    crown: lowerMolarCrown, neck: 'M8.5 45C14 42.8 26 42.8 31.5 45',
    detail: 'M23.5 66C23.5 61 23 58 22.5 55M13.5 66C14 62 14.5 59 15 56M10 60Q20 57 30 60',
  },
  primaryUpperMolar: {
    span: [5.5, 35], canals: twoCanals,
    back: palatal,
    root: 'M10 47C7 38 4 28 6 19Q7.5 16.5 9.5 19C10.5 29 14 37 20 40C26 37 29.5 29 30.5 19Q32.5 16.5 34 19C36 28 33 38 30 47Z',
    crown: molarCrown, neck: molarNeck,
    detail: 'M20.5 65.5C20.5 60 20.3 57 20 54M10 61Q13 60 15 63M31 61Q28 60 25.5 63',
  },
  primaryLowerMolar: {
    span: [5, 35.6], canals: twoCanals,
    root: 'M10 47C7 38 4 27 6 17Q7.5 14.5 10 17C11 28 14 37 20 40C26 37 29 28 30 17Q32.5 14.5 34 17C36 27 33 38 30 47Z',
    crown: lowerMolarCrown, neck: 'M8.5 45C14 42.8 26 42.8 31.5 45',
    detail: 'M23.5 66C23.5 61 23 58 22.5 55M13.5 66C14 62 14.5 59 15 56',
  },
}

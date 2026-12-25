export interface Meta {
  id: string
  seriesId: string
  revision: number
  previousVersionId: string | null
  state: 'Draft' | 'Finalized'
  authorName: string | null
  createdAt: string
  correctionReason: string | null
  finalizedByName: string | null
  finalizedAt: string | null
  version: number
}

export interface PerioSite {
  depth: number | null
  recession: number | null
  bleeding: boolean
  plaque: boolean
  suppuration: boolean
}

/** Sites are ordered MB, B, DB, ML, L, DL. */
export interface PerioTooth {
  tooth: number
  missing: boolean
  implant: boolean
  mobility: number | null
  furcation: number | null
  sites: PerioSite[]
}

export interface PerioTotals {
  teethPresent: number
  sitesProbed: number
  bleedingSites: number
  plaqueSites: number
  suppurationSites: number
  bleedingPercent: number | null
  plaquePercent: number | null
  meanDepth: number | null
  meanAttachmentLevel: number | null
  sitesDepth4: number
  sitesDepth6: number
}

export interface PerioSummary { meta: Meta; examDate: string; totals: PerioTotals }

export interface PerioComparison {
  previousExamId: string
  previousExamDate: string
  previousTotals: PerioTotals
  comparedSites: number
  improvedSites: number
  worsenedSites: number
  changes: { tooth: number; site: number; delta: number }[]
}

export interface PerioExam {
  meta: Meta
  examDate: string
  notes: string | null
  teeth: PerioTooth[]
  totals: PerioTotals
  comparison: PerioComparison | null
}

export interface EndoCanal {
  name: string
  workingLength: number | null
  referencePoint: string | null
  masterFile: number | null
  taper: number | null
  technique: string | null
  material: string | null
  status: string
}

export interface EndoSession { date: string; medicament: string | null; notes: string | null }

export interface EndoData {
  tooth: number
  pulp: string[]
  periapical: string[]
  completed: boolean
  notes: string | null
  canals: EndoCanal[]
  sessions: EndoSession[]
}

export interface EndoRecord { meta: Meta; data: EndoData }

export interface ImplantData {
  tooth: number
  system: string
  diameter: number | null
  length: number | null
  lotNumber: string | null
  insertionTorque: number | null
  notes: string | null
}

export interface ImplantEvent {
  id: string
  stage: string | null
  isq: number | null
  date: string
  note: string | null
  authorName: string | null
  createdAt: string
}

export interface ImplantRecord {
  meta: Meta
  data: ImplantData
  stage: string
  placementDate: string | null
  nextStages: string[]
  acceptsIsq: boolean
  events: ImplantEvent[]
}

export interface OrthoData {
  angleRight: string | null
  angleLeft: string | null
  overjet: number | null
  overbite: number | null
  crowdingUpper: number | null
  crowdingLower: number | null
  appliance: string | null
  startDate: string | null
  plannedEndDate: string | null
  notes: string | null
}

export interface OrthoVisit {
  id: string
  date: string
  upperWire: string | null
  lowerWire: string | null
  notes: string | null
  authorName: string | null
  createdAt: string
}

export interface OrthoRecord { meta: Meta; data: OrthoData; visits: OrthoVisit[] }

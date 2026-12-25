import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Select } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'
import { PerioGraph } from './PerioGraph'
import {
  advance, attachmentLevel, displaySites, entryPath, isMultiRooted, LOWER, parseValue, setMissing, SITE_CODES, surfaceOf, UPPER,
  type Chart, type Cursor, type Field, type Flag, type PathMode, type Surface,
} from './perioMath'
import type { PerioSite, PerioTooth } from './types'

const FLAGS: { flag: Flag; key: string; glyph: string; tone: string }[] = [
  { flag: 'bleeding', key: 'B', glyph: '●', tone: 'text-danger' },
  { flag: 'plaque', key: 'P', glyph: '■', tone: 'text-warning' },
  { flag: 'suppuration', key: 'S', glyph: '◆', tone: 'text-accent' },
]
const LABEL_WIDTH = 104
export const TOOTH_WIDTH = 84

interface EntryRow { arch: number[]; surface: Surface; field: Field }
/** Input rows from top to bottom, as drawn; vertical arrows move through them. */
const ENTRY_ROWS: EntryRow[] = [
  { arch: UPPER, surface: 'buccal', field: 'recession' },
  { arch: UPPER, surface: 'buccal', field: 'depth' },
  { arch: UPPER, surface: 'lingual', field: 'depth' },
  { arch: UPPER, surface: 'lingual', field: 'recession' },
  { arch: LOWER, surface: 'lingual', field: 'recession' },
  { arch: LOWER, surface: 'lingual', field: 'depth' },
  { arch: LOWER, surface: 'buccal', field: 'depth' },
  { arch: LOWER, surface: 'buccal', field: 'recession' },
]

const stored = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const value = window.localStorage.getItem(key) as T | null
    return value && allowed.includes(value) ? value : fallback
  } catch {
    return fallback
  }
}
const valuePatch = (field: Field, value: number | null): Partial<PerioSite> =>
  field === 'depth' ? { depth: value } : { recession: value }

const remember = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage may be unavailable; the preference then lasts for this visit only.
  }
}

export function PerioChart({ chart, editable, changes, onTooth }: {
  chart: Chart
  editable: boolean
  /** Probing depth change since the previous finalized exam, keyed "tooth-site". */
  changes: Map<string, number> | null
  onTooth: (tooth: number, update: (current: PerioTooth) => PerioTooth) => void
}) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<Cursor | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  /** A typed sign waiting for its digit: "+2" is 12, "-2" is a recession of -2. */
  const [prefix, setPrefix] = useState<'+' | '-' | null>(null)
  const [mode, setMode] = useState<PathMode>(() => stored<PathMode>('perio.path', ['surface', 'tooth'], 'surface'))
  const [fields, setFields] = useState<'depth' | 'both'>(() => stored<'depth' | 'both'>('perio.fields', ['depth', 'both'], 'depth'))
  const path = useMemo(() => entryPath(mode, chart), [mode, chart])
  const both = fields === 'both'
  const tabStop: Cursor = cursor ?? { ...(path[0] ?? { tooth: 18, site: 2 }), field: 'depth' }

  const focus = (next: Cursor) => {
    setCursor(next)
    setPrefix(null)
    root.current?.querySelector<HTMLInputElement>(`[data-cell="${next.tooth}-${next.site}-${next.field}"]`)?.focus()
  }

  const setSite = (tooth: number, site: number, patch: Partial<PerioSite>) =>
    onTooth(tooth, (current) => ({ ...current, sites: current.sites.map((s, i) => (i === site ? { ...s, ...patch } : s)) }))

  const toggle = (flag: Flag) => {
    if (!editable || !cursor) return
    const current = chart[cursor.tooth]?.sites[cursor.site]
    if (!current) return
    const patch: Partial<PerioSite> = {}
    patch[flag] = !current[flag]
    setSite(cursor.tooth, cursor.site, patch)
  }

  /** Left/right walk the sites of a row, up/down walk the rows. Missing teeth are passed over. */
  const move = (from: Cursor, key: string) => {
    const surface = surfaceOf(from.site)
    let row = ENTRY_ROWS.findIndex((r) => r.arch.includes(from.tooth) && r.surface === surface && r.field === from.field)
    const current = ENTRY_ROWS[row]
    if (!current) return
    let column = current.arch.indexOf(from.tooth) * 3 + displaySites(from.tooth, surface).indexOf(from.site)
    const rowStep = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0
    const columnStep = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0
    for (;;) {
      row += rowStep
      column += columnStep
      const target = ENTRY_ROWS[row]
      const tooth = target?.arch[Math.floor(column / 3)]
      if (!target || column < 0 || tooth === undefined) return
      if (chart[tooth]?.missing) continue
      const site = displaySites(tooth, target.surface)[column % 3]!
      focus({ tooth, site, field: target.field })
      return
    }
  }

  const enter = (at: Cursor, value: number) => {
    setSite(at.tooth, at.site, valuePatch(at.field, value))
    focus(advance(path, at, both))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, at: Cursor) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      move(at, e.key)
      return
    }
    // Physical key codes keep the shortcuts working on a Cyrillic layout.
    const flag = FLAGS.find((f) => e.code === `Key${f.key}`)
    if (flag) {
      e.preventDefault()
      toggle(flag.flag)
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      focus(advance(path, at, both, e.shiftKey ? -1 : 1))
      return
    }
    if (!editable) return
    if (/^\d$/.test(e.key)) {
      e.preventDefault()
      const digit = Number(e.key)
      const value = parseValue(String(prefix === '+' ? 10 + digit : prefix === '-' ? -digit : digit), at.field)
      setPrefix(null)
      if (value !== null) enter(at, value)
    } else if (e.key === '+' || (e.key === '-' && at.field === 'recession')) {
      e.preventDefault()
      setPrefix(e.key)
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault()
      setPrefix(null)
      setSite(at.tooth, at.site, valuePatch(at.field, null))
    }
  }

  /** Soft keyboards do not report keys, so the typed text is read instead. */
  const onType = (text: string, at: Cursor) => {
    if (!editable) return
    if (text === '') setSite(at.tooth, at.site, valuePatch(at.field, null))
    else if (text === '+' || (text === '-' && at.field === 'recession')) setPrefix(text)
    else {
      const value = parseValue(text.replace('+', '1'), at.field)
      if (value === null) return
      setPrefix(null)
      // "1" may be the start of 10–15: wait for the next digit.
      if (text === '1' || text === '-1') setSite(at.tooth, at.site, valuePatch(at.field, value))
      else enter(at, value)
    }
  }

  const cell = (tooth: PerioTooth, site: number, field: Field) => {
    const value = tooth.sites[site]?.[field] ?? null
    const at: Cursor = { tooth: tooth.tooth, site, field }
    const active = cursor?.tooth === at.tooth && cursor.site === site && cursor.field === field
    return (
      <input
        key={site}
        data-cell={`${at.tooth}-${site}-${field}`}
        data-active={active}
        data-deep={field === 'depth' && value !== null ? (value >= 6 ? '6' : value >= 4 ? '4' : undefined) : undefined}
        className="perio-cell"
        inputMode="numeric"
        autoComplete="off"
        readOnly={!editable}
        disabled={tooth.missing}
        tabIndex={tabStop.tooth === at.tooth && tabStop.site === site && tabStop.field === field ? 0 : -1}
        value={active && prefix ? prefix : (value ?? '')}
        aria-label={t('specialty.perio.cell', { tooth: at.tooth, site: SITE_CODES[site], field: t(`specialty.perio.${field}`) })}
        onFocus={(e) => {
          if (!active) setPrefix(null)
          setCursor(at)
          setSelected(at.tooth)
          e.target.select()
        }}
        onKeyDown={(e) => onKeyDown(e, at)}
        onChange={(e) => onType(e.target.value, at)}
      />
    )
  }

  const toothClass = (tooth: number) => cn('perio-tooth', (tooth === 21 || tooth === 31) && 'perio-midline', selected === tooth && 'bg-accent/10')

  const row = (arch: number[], label: string, render: (tooth: PerioTooth) => ReactNode) => (
    <tr>
      <th scope="row" className="text-xs text-muted">{label}</th>
      {arch.map((n) => <td key={n} className={toothClass(n)}><div className="flex justify-center">{render(chart[n]!)}</div></td>)}
    </tr>
  )

  const valueRow = (arch: number[], surface: Surface, field: Field) =>
    row(arch, t(`specialty.perio.${field}Short`), (tooth) => (
      <div>
        <div className="flex">{displaySites(tooth.tooth, surface).map((s) => cell(tooth, s, field))}</div>
        {field === 'depth' && changes && (
          <div className="flex h-4" aria-live="off">
            {displaySites(tooth.tooth, surface).map((s) => {
              const delta = changes.get(`${tooth.tooth}-${s}`)
              return (
                <span key={s} className={cn('w-7 text-[0.625rem] leading-4', delta && delta > 0 ? 'text-danger' : 'text-success')}
                  title={delta ? t(delta > 0 ? 'specialty.perio.deeper' : 'specialty.perio.shallower', { mm: Math.abs(delta) }) : undefined}>
                  {delta ? `${delta > 0 ? '▲' : '▼'}${Math.abs(delta)}` : ''}
                </span>
              )
            })}
          </div>
        )}
      </div>
    ))

  const levelRow = (arch: number[], surface: Surface) =>
    row(arch, t('specialty.perio.calShort'), (tooth) => displaySites(tooth.tooth, surface).map((s) => {
      const site = tooth.sites[s]
      return <span key={s} className="w-7 text-xs tabular-nums text-muted">{site ? (attachmentLevel(site) ?? '·') : '·'}</span>
    }))

  const flagRow = (arch: number[], surface: Surface) =>
    row(arch, t('specialty.perio.flags'), (tooth) => displaySites(tooth.tooth, surface).map((s) => (
      <span key={s} className="flex h-7 w-7 flex-col items-center justify-center text-[0.5rem] leading-[0.55rem]">
        {FLAGS.map((f) => tooth.sites[s]?.[f.flag] && (
          <span key={f.flag} className={f.tone} title={t(`specialty.perio.${f.flag}`)}>
            <span aria-hidden>{f.glyph}</span><span className="sr-only">{t(`specialty.perio.${f.flag}`)}</span>
          </span>
        ))}
      </span>
    )))

  const graphRow = (arch: number[], surface: Surface, rootsUp: boolean, label: string) => (
    <tr>
      <th scope="row" className="text-xs">{label}</th>
      <td colSpan={arch.length}>
        <PerioGraph chart={chart} arch={arch} surface={surface} rootsUp={rootsUp} label={`${label}: ${t('specialty.perio.graph')}`} />
      </td>
    </tr>
  )

  const headerRow = (arch: number[]) => (
    <tr>
      <th scope="row" className="text-xs text-muted">{t('specialty.perio.tooth')}</th>
      {arch.map((n) => {
        const tooth = chart[n]!
        return (
          <td key={n} className={toothClass(n)}>
            <button type="button" aria-pressed={selected === n} onClick={() => setSelected(n)}
              className="flex min-h-11 w-full flex-col items-center justify-center rounded-md hover:bg-surface-2">
              <span className={cn('font-semibold tabular-nums', tooth.missing && 'text-muted line-through')}>{n}</span>
              <span className="text-[0.625rem] leading-3 text-muted">
                {tooth.missing ? t('specialty.perio.missingShort') : [
                  tooth.implant && t('specialty.perio.implantShort'),
                  tooth.mobility !== null && `${t('specialty.perio.mobilityShort')}${tooth.mobility}`,
                  tooth.furcation !== null && `${t('specialty.perio.furcationShort')}${tooth.furcation}`,
                ].filter(Boolean).join(' ')}
              </span>
            </button>
          </td>
        )
      })}
    </tr>
  )

  const table = (arch: number[], caption: string, body: ReactNode) => (
    <div className="perio-arch">
      <p className="mb-1 text-sm font-semibold">{caption}</p>
      <table className="perio-table" style={{ width: LABEL_WIDTH + arch.length * TOOTH_WIDTH }}>
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          <col style={{ width: LABEL_WIDTH }} />
          {arch.map((n) => <col key={n} style={{ width: TOOTH_WIDTH }} />)}
        </colgroup>
        <tbody>{body}</tbody>
      </table>
    </div>
  )

  const current = selected === null ? null : (chart[selected] ?? null)
  const currentSite = cursor ? chart[cursor.tooth]?.sites[cursor.site] : undefined
  const grade = (value: string) => (value === '' ? null : Number(value))

  return (
    <div ref={root}>
      <div className="mb-3 flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col items-start text-xs text-muted">
          {t('specialty.perio.path')}
          <Select className="mt-1 h-11 w-auto" value={mode} onChange={(e) => { const v = e.target.value as PathMode; setMode(v); remember('perio.path', v) }}>
            <option value="surface">{t('specialty.perio.pathSurface')}</option>
            <option value="tooth">{t('specialty.perio.pathTooth')}</option>
          </Select>
        </label>
        <label className="flex flex-col items-start text-xs text-muted">
          {t('specialty.perio.enter')}
          <Select className="mt-1 h-11 w-auto" value={fields} onChange={(e) => { const v = e.target.value as 'depth' | 'both'; setFields(v); remember('perio.fields', v) }}>
            <option value="depth">{t('specialty.perio.enterDepth')}</option>
            <option value="both">{t('specialty.perio.enterBoth')}</option>
          </Select>
        </label>
        {editable && (
          <div role="group" aria-label={t('specialty.perio.siteFlags')} className="flex flex-wrap gap-2">
            {FLAGS.map((f) => (
              <Button key={f.flag} variant="secondary" className={cn('h-11', currentSite?.[f.flag] && 'border-brand bg-brand/15')}
                aria-pressed={!!currentSite?.[f.flag]} disabled={!cursor}
                onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(f.flag)}>
                <span aria-hidden className={f.tone}>{f.glyph}</span>{t(`specialty.perio.${f.flag}`)}
                <kbd className="rounded border border-line px-1 text-[0.625rem] text-muted">{f.key}</kbd>
              </Button>
            ))}
          </div>
        )}
      </div>
      {editable && <p className="mb-2 text-xs text-muted print:hidden">{t('specialty.perio.keyboardHint')}</p>}

      <div className="perio-scroll overflow-x-auto pb-2" role="region" aria-label={t('specialty.perio.title')}>
        <div className="w-max space-y-6">
          {table(UPPER, t('specialty.perio.upper'), (
            <>
              {headerRow(UPPER)}
              {flagRow(UPPER, 'buccal')}
              {valueRow(UPPER, 'buccal', 'recession')}
              {valueRow(UPPER, 'buccal', 'depth')}
              {levelRow(UPPER, 'buccal')}
              {graphRow(UPPER, 'buccal', true, t('specialty.perio.buccal'))}
              {graphRow(UPPER, 'lingual', true, t('specialty.perio.palatal'))}
              {valueRow(UPPER, 'lingual', 'depth')}
              {valueRow(UPPER, 'lingual', 'recession')}
              {levelRow(UPPER, 'lingual')}
              {flagRow(UPPER, 'lingual')}
            </>
          ))}
          {table(LOWER, t('specialty.perio.lower'), (
            <>
              {flagRow(LOWER, 'lingual')}
              {levelRow(LOWER, 'lingual')}
              {valueRow(LOWER, 'lingual', 'recession')}
              {valueRow(LOWER, 'lingual', 'depth')}
              {graphRow(LOWER, 'lingual', false, t('specialty.perio.lingual'))}
              {graphRow(LOWER, 'buccal', false, t('specialty.perio.buccal'))}
              {valueRow(LOWER, 'buccal', 'depth')}
              {valueRow(LOWER, 'buccal', 'recession')}
              {levelRow(LOWER, 'buccal')}
              {flagRow(LOWER, 'buccal')}
              {headerRow(LOWER)}
            </>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">{t('specialty.perio.sides')}</p>
      <p className="text-xs text-muted">{t('specialty.perio.legend')}</p>

      {current && (
        <div className="mt-3 flex flex-wrap items-end gap-4 rounded-lg border border-line bg-surface-2 p-3 print:hidden">
          <p className="self-center text-sm font-semibold">{t('specialty.perio.toothN', { tooth: current.tooth })}</p>
          {(['missing', 'implant'] as const).map((key) => (
            <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={current[key]} disabled={!editable || (key === 'implant' && current.missing)}
                onChange={(e) => onTooth(current.tooth, (c) => key === 'missing'
                  ? setMissing(c, e.target.checked)
                  : { ...c, implant: e.target.checked, furcation: null })} />
              {t(`specialty.perio.${key}`)}
            </label>
          ))}
          <label className="text-xs text-muted">
            {t('specialty.perio.mobility')}
            <Select className="mt-1 h-11 w-24" value={current.mobility ?? ''} disabled={!editable || current.missing}
              onChange={(e) => onTooth(current.tooth, (c) => ({ ...c, mobility: grade(e.target.value) }))}>
              <option value="">—</option>
              {[0, 1, 2, 3].map((v) => <option key={v} value={v}>{v}</option>)}
            </Select>
          </label>
          {isMultiRooted(current.tooth) && !current.implant && (
            <label className="text-xs text-muted">
              {t('specialty.perio.furcation')}
              <Select className="mt-1 h-11 w-24" value={current.furcation ?? ''} disabled={!editable || current.missing}
                onChange={(e) => onTooth(current.tooth, (c) => ({ ...c, furcation: grade(e.target.value) }))}>
                <option value="">—</option>
                {[0, 1, 2, 3].map((v) => <option key={v} value={v}>{v}</option>)}
              </Select>
            </label>
          )}
          {current.implant && <Badge tone="blue">{t('specialty.perio.implant')}</Badge>}
        </div>
      )}
    </div>
  )
}

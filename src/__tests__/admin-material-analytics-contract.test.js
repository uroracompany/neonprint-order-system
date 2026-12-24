import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

const read = file => readFileSync(resolve(process.cwd(), file), 'utf8')
const dashboard = read('src/pages/dashboard.jsx')

describe('Administración > Materiales analytics contract', () => {
  it('carga el detalle de forma diferida y ofrece actividad para Materiales y Terminaciones', () => {
    expect(dashboard).toContain('lazy(() => import("../components/kpi/MaterialDetailModal"))')
    expect(dashboard).not.toContain('Estadísticas generales')
    expect(dashboard).toContain('setSelectedMaterialAnalytics({ material_id: material.id, name: material.name })')
    expect(dashboard).toContain('setSelectedTerminationAnalytics({')
    expect(dashboard).toContain('<TerminationDetailModal')
  })
})

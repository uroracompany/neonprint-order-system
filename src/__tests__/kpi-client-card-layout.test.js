import { describe, expect, it } from 'vitest'
import { readProjectFile } from '../test-utils/read-project-file.js'

const styles = readProjectFile('src/css-components/page-kpi.css')

describe('modal de estadísticas de un cliente', () => {
  it('mantiene los estados de pago del modal dentro de cada fila', () => {
    expect(styles).toContain('.kpi-payment-item { align-items: center; box-sizing: border-box; display: flex; gap: 12px; min-width: 0; overflow: hidden; padding: 12px 16px; width: 100%; }')
    expect(styles).toContain('.kpi-payment-value { flex: 0 0 auto; padding-left: 12px;')
  })
})

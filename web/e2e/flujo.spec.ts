import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function cargarEjemplo(page: Page, nombre: string) {
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Cargar ejemplo' }).click()
  await page.getByRole('option', { name: new RegExp(nombre) }).click()
  await expect(page.getByText('Datos de demostración').first()).toBeVisible()
}

test('flujo principal: ejemplo → calcular → tabla → binario → CSV', async ({ page }) => {
  await cargarEjemplo(page, 'Empresa')
  await page.getByRole('button', { name: 'Calcular plan' }).click()

  const tabla = page.getByRole('table').filter({ hasText: 'Broadcast' })
  await expect(tabla).toBeVisible()
  // Valores que vienen del motor real (contracts/fixtures/empresa.response.json).
  await expect(tabla.getByRole('row', { name: /Ventas/ })).toContainText('192.168.50.0/25')
  await expect(tabla.getByRole('row', { name: /Gerencia/ })).toContainText('192.168.50.215')

  await page.getByRole('button', { name: 'Ver binario de Gerencia' }).click()
  await expect(page.getByText('11000000.10101000.00110010.11010').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ocultar binario de Gerencia' })).toHaveAttribute('aria-expanded', 'true')

  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Exportar CSV/ }).click(),
  ])
  expect(descarga.suggestedFilename()).toMatch(/\.csv$/)
  const csv = readFileSync(await descarga.path(), 'utf8')
  expect(csv).toContain('Ventas')
  expect(csv).toContain('192.168.50.0/25')
  expect(csv.split(/\r?\n/).filter(Boolean).length).toBeGreaterThanOrEqual(8)
})

test('no-cabe muestra DOES_NOT_FIT y marca el requerimiento', async ({ page }) => {
  await cargarEjemplo(page, 'No cabe')
  await page.getByRole('button', { name: 'Calcular plan' }).click()

  const alerta = page.getByRole('alert').filter({ hasText: 'no cabe' })
  await expect(alerta.first()).toBeVisible()
  await expect(page.getByText('No cabe "Bodega": necesita un /27 (32 direcciones) y ya no quedan direcciones libres').first()).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Nombre del requerimiento 4' })).toHaveAttribute('aria-invalid', 'true')
})

test('CSV neutraliza fórmulas en nombres', async ({ page }) => {
  await cargarEjemplo(page, 'Empresa')
  const nombre = page.getByRole('textbox', { name: 'Nombre del requerimiento 1' })
  await nombre.fill('=HYPERLINK("http://x")')
  await page.getByRole('button', { name: 'Calcular plan' }).click()
  await expect(page.getByRole('table').filter({ hasText: 'Broadcast' })).toBeVisible()
  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Exportar CSV/ }).click(),
  ])
  const csv = readFileSync(await descarga.path(), 'utf8')
  expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m)
  expect(csv).toContain("'=HYPERLINK")
})

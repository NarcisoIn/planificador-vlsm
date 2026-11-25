import { expect, test } from '@playwright/test'

// Capturas en modo claro de los 3 casos para docs/img. Solo corre con CAPTURAS=1.
test.skip(!process.env.CAPTURAS, 'Capturas solo con CAPTURAS=1')

for (const [nombre, archivo] of [['Empresa', 'empresa'], ['Crecimiento', 'crecimiento'], ['No cabe', 'no-cabe']] as const) {
  test(`captura ${archivo}`, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('combobox', { name: 'Cargar ejemplo' }).click()
    await page.getByRole('option', { name: new RegExp(nombre) }).click()
    await page.getByRole('button', { name: 'Calcular plan' }).click()
    await expect(page.getByRole('table').filter({ hasText: 'Broadcast' }).or(page.getByRole('alert').first())).toBeVisible()
    await page.mouse.move(0, 0)
    await page.screenshot({ path: `../docs/img/${archivo}.png`, fullPage: true })
  })
}

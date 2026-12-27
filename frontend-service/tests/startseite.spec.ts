import { test, expect } from '@playwright/test';
import { navigateToHome } from './helpers';

/**
 * Kachel-Navigation der Startseite (Specs/Startseite.md, FR-5). Nur lesend: Die Tests legen nichts an
 * und schalten kein Feature-Flag - die Kachel «Einspeisesteuerung» hängt am Flag des Mandanten und
 * wird deshalb hier nicht vorausgesetzt (Unit-Tests: startseite.component.spec.ts).
 *
 * Die Kacheln werden über ihr Ziel gefunden, nicht über den Text: Übersetzungen lassen sich im
 * Editor ändern.
 */
const kachel = (page: import('@playwright/test').Page, ziel: string) =>
    page.locator(`.startseite__funktionen a.zev-tile[href$="${ziel}"]`);

test.describe('Startseite - Kachel-Navigation', () => {
    test('should show the tiles Messwerte-Grafik and Statistik and open Statistik via its tile', async ({ page }) => {
        await navigateToHome(page);

        // Nach dem Login steht die Startseite (Specs/Startseite.md, FR-1.2)
        await expect(page).toHaveURL(/\/startseite$/);
        await expect(kachel(page, '/chart')).toBeVisible();
        await expect(kachel(page, '/chart').locator('.zev-tile__label')).not.toBeEmpty();
        await expect(kachel(page, '/statistik')).toBeVisible();

        await kachel(page, '/statistik').click();

        await expect(page).toHaveURL(/\/statistik$/);
    });

    test('should close the hamburger menu when a tile is used', async ({ page }) => {
        await navigateToHome(page);
        await kachel(page, '/statistik').click();
        await expect(page).toHaveURL(/\/statistik$/);

        // Zurück auf die Startseite - eine Navigation, kein Laden: Das Menü klappt auf.
        await page.goBack();
        await expect(page).toHaveURL(/\/startseite$/);
        await expect(page.locator('.zev-navbar__menu--open')).toHaveCount(1);

        // Per Tastatur, damit das offene Menü den Klick nicht abfängt.
        await kachel(page, '/chart').press('Enter');

        await expect(page).toHaveURL(/\/chart$/);
        await expect(page.locator('.zev-navbar__menu--open')).toHaveCount(0);
    });

    test('should wrap the tiles within the viewport on a narrow screen', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await navigateToHome(page);

        const kacheln = page.locator('.startseite__funktionen a.zev-tile');
        await expect(kacheln.first()).toBeVisible();
        for (const eine of await kacheln.all()) {
            const box = await eine.boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(390);
        }
    });
});

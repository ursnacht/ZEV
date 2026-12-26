import { test, expect } from '@playwright/test';
import { navigateToHome, openHamburgerMenu } from './helpers';

/**
 * Kopfzeile: Schliessen des Menüs durch Klick daneben und Titel als Link auf die Startseite
 * (Specs/Hamburgermenü.md, FR-3 und FR-4). Nur lesend - die Tests legen nichts an.
 */
test.describe('Navigation - Menü und Titel', () => {
    test('should close the open menu on a click next to it', async ({ page }) => {
        await navigateToHome(page);
        const offen = page.locator('.zev-navbar__menu--open');

        await openHamburgerMenu(page);
        await expect(offen).toHaveCount(1);

        // Links oben im Seiteninhalt - das Menü hängt rechts an der Kopfzeile
        await page.locator('.zev-container').first().click({ position: { x: 5, y: 5 } });

        await expect(offen).toHaveCount(0);

        // Der Hamburger-Knopf öffnet danach wieder
        await openHamburgerMenu(page);
        await expect(offen).toHaveCount(1);
    });

    test('should lead to the start page via the title and via its icon', async ({ page }) => {
        await navigateToHome(page);
        const titel = page.locator('.zev-navbar__title a');

        await page.locator('.startseite__funktionen a.zev-tile[href$="/statistik"]').click();
        await expect(page).toHaveURL(/\/statistik$/);
        await titel.click();
        await expect(page).toHaveURL(/\/startseite$/);

        // Per Tastatur: Nach der Rückkehr auf die Startseite steht das Menü offen (FR-4.3) und
        // könnte einen Klick auf die Kachel abfangen.
        await page.locator('.startseite__funktionen a.zev-tile[href$="/chart"]').press('Enter');
        await expect(page).toHaveURL(/\/chart$/);
        await titel.locator('app-icon').click();
        await expect(page).toHaveURL(/\/startseite$/);
    });
});

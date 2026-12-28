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

    /**
     * Specs/Hamburgermenü.md, FR-5. Bei 390px Breite braucht der Titel hoch mehr Zeilen als schmal,
     * die Kopfzeile verliert beim Schmalwerden rund 86px. Mit festen Schwellen wechselte sie auf
     * einer Seite, die nur wenig ueber die Anzeige hinausreicht, 60-mal je Sekunde. jsdom kennt
     * kein Layout - das laesst sich nur im Browser pruefen. Nur lesend.
     */
    test('should not flicker between tall and compact on a narrow screen', async ({ page }) => {
        const BREITE = 390;
        await page.setViewportSize({ width: BREITE, height: 844 });
        await navigateToHome(page);
        const ueberhang = () => page.evaluate(() => {
            window.scrollTo(0, 0);
            return document.documentElement.scrollHeight - document.documentElement.clientHeight;
        });
        // Wie weit die Seite von sich aus ueber die Anzeige hinausreicht (Kopfzeile hoch).
        await page.waitForTimeout(400);
        const natuerlich = await ueberhang();

        // Der Ueberhang wird ueber die FENSTERHOEHE eingestellt - ein `min-height` am body wirkte
        // nicht, weil die Seite ohnehin laenger ist. 80-130px ist der Bereich, in dem die Kopfzeile
        // mit festen Schwellen zitterte; 140 und 150 liegen knapp ueber der neuen Schwelle (137).
        for (const soll of [80, 100, 130, 140, 150, 200]) {
            await page.setViewportSize({ width: BREITE, height: 844 + natuerlich - soll });
            await page.waitForTimeout(400);
            expect(Math.abs(await ueberhang() - soll), `eingestellter Ueberhang ${soll}px`).toBeLessThanOrEqual(3);

            const wechsel = await page.evaluate(async () => {
                const warte = (ms: number) => new Promise(fertig => setTimeout(fertig, ms));
                const kopf = document.querySelector('.zev-navbar')!;
                let anzahl = 0;
                const beobachter = new MutationObserver(() => anzahl++);
                beobachter.observe(kopf, { attributes: true, attributeFilter: ['class'] });
                window.scrollTo(0, document.documentElement.scrollHeight);
                await warte(1200);
                const hinunter = anzahl;
                window.scrollTo(0, 0);
                await warte(1200);
                beobachter.disconnect();
                return { hinunter, hinauf: anzahl - hinunter, schmal: kopf.classList.contains('zev-navbar--compact') };
            });

            // Je Richtung hoechstens ein Wechsel - kein Dauerwechsel -, und oben ist sie wieder hoch.
            expect(wechsel.hinunter, `Ueberhang ${soll}px, hinunter`).toBeLessThanOrEqual(1);
            expect(wechsel.hinauf, `Ueberhang ${soll}px, hinauf`).toBeLessThanOrEqual(1);
            expect(wechsel.schmal, `Ueberhang ${soll}px, oben`).toBe(false);
        }
    });
});

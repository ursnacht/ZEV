import { expect, Page } from '@playwright/test';

/**
 * tests / helpers.ts
 * Shared helper functions for E2E tests
 */

/**
 * Mietende der Fixture-Mieter dieser Suite — bewusst gesetzt und bewusst **vor** dem Zeitraum der
 * Nebenkosten-Testabrechnung (2087).
 *
 * <p>Eine Nebenkostenabrechnung erfasst jeden Mieter, dessen Mietverhaeltnis in ihren Zeitraum
 * faellt, und schreibt dafuer Zeilen in `nk_akonto`, `nk_verbrauch` und `nk_zusatz` — alle mit
 * `ON DELETE RESTRICT` auf `mieter_id`. Ein **offenes** Mietverhaeltnis reicht bis in jede Zukunft:
 * Solange ein NK-Test lief, war jeder frisch angelegte Testmieter nicht loeschbar (der Server
 * meldet zu Recht "er kommt in einer Nebenkostenabrechnung vor"), und das Aufraeumen liess ihn
 * liegen. Genau daran blieben ueber mehrere Laeufe Mieter und Einheiten in der Datenbank.
 *
 * <p>Die Kopplung wirkte in **beide** Richtungen: Die NK-Maske traegt jeden Mieter des Zeitraums,
 * also auch die einer parallel laufenden Suite. Loeschte diese ihren Mieter, waehrend die NK-Maske
 * speicherte, verletzte der Schreibvorgang den Fremdschluessel — der Server antwortete mit `500`
 * und die Maske zeigte `[object Object]` (belegt im Lauf vom 27.08.:
 * `500 PUT /api/nebenkosten/abrechnungen/801`).
 *
 * <p>Das Datum liegt weit nach den Rechnungszeitraeumen der Tests (2026) und weit vor 2087.
 * `mieter-verwaltung.spec.ts` erreicht dasselbe seit je mit seinen 2099er-Daten.
 */
export const E2E_MIETENDE = '2030-12-31';

/**
 * Handle Keycloak login if redirected to login page.
 * @param username Keycloak-Benutzername (Default: testuser / zev_admin)
 * @param password Passwort (Default: testpassword)
 */
export async function handleKeycloakLogin(
    page: Page,
    username: string = 'testuser',
    password: string = 'testpassword'
): Promise<void> {
    // Wait for either the app to load or the login page to appear
    const loginFormLocator = page.locator('input[name="username"]');
    const navbarLocator = page.locator('.zev-navbar');

    // Wait for page to stabilize - either login form or app navbar should appear
    const maxWaitTime = 30000; // Increased timeout for slower environments
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitTime) {
        const isLoginFormVisible = await loginFormLocator.isVisible().catch(() => false);
        const isNavbarVisible = await navbarLocator.isVisible().catch(() => false);

        if (isNavbarVisible) {
            // Already logged in, nothing to do
            return;
        }

        if (isLoginFormVisible) {
            // Keycloak 26+ uses a multi-step login: first username, then password
            // Step 1: Enter username and submit
            await loginFormLocator.fill(username);
            await page.click('button[type="submit"], input[type="submit"]');

            // Step 2: Wait for password field (multi-step) or check if already redirected
            const passwordLocator = page.locator('input[name="password"]');
            try {
                await passwordLocator.waitFor({ state: 'visible', timeout: 5000 });
                // Password field appeared - enter password and submit
                await passwordLocator.fill(password);
                await page.click('button[type="submit"], input[type="submit"]');
            } catch {
                // Password field didn't appear - might be single-step login or error
                // Check if we're already redirected to the app
                const navbarVisible = await navbarLocator.isVisible().catch(() => false);
                if (navbarVisible) {
                    return;
                }
                // Check for any error message or unexpected state
                const errorLocator = page.locator('.kc-feedback-text, .alert, [role="alert"]');
                const hasError = await errorLocator.isVisible().catch(() => false);
                if (hasError) {
                    const errorText = await errorLocator.textContent().catch(() => 'Unknown error');
                    throw new Error(`Login failed: ${errorText}`);
                }
            }

            // Warten, bis der Browser Keycloak verlassen hat - bewusst OHNE feste Basis-URL:
            // Die Anwendung laeuft je nach Umgebung unter :8000 (Reverse-Proxy) oder :4200
            // (Dev-Server). Eine hartcodierte URL wuerde hier nicht matchen, in den Timeout
            // laufen und JEDEN Test um die volle Wartezeit verlaengern (der catch-Zweig unten
            // faengt das stillschweigend ab - Symptom: alles ist langsam, nichts schlaegt fehl).
            try {
                await page.waitForURL((url) => !url.pathname.includes('/realms/'), { timeout: 15000 });
                // Wait for navbar to appear after login
                await navbarLocator.waitFor({ state: 'visible', timeout: 10000 });
            } catch {
                // If URL redirect fails, check if we're already on the app
                const navbarVisible = await navbarLocator.isVisible().catch(() => false);
                if (!navbarVisible) {
                    throw new Error('Login failed: App did not load after login');
                }
            }
            return;
        }

        // Neither visible yet, wait a bit and try again
        await page.waitForTimeout(300);
    }

    // Timeout - check final state
    const finalNavbarVisible = await navbarLocator.isVisible().catch(() => false);
    if (!finalNavbarVisible) {
        throw new Error('Login timeout: Neither login form nor navbar appeared');
    }
}

/**
 * Navigate to home page and handle login
 */
export async function navigateToHome(page: Page): Promise<void> {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await handleKeycloakLogin(page);
    await waitForAppReady(page);
}

/**
 * Wartet auf einen **deterministischen** Bereitschafts-Zustand der App: Navbar sichtbar und
 * Hamburger-Button bedienbar. Ersetzt das frühere `waitForLoadState('networkidle')`, das
 * unzuverlässig ist (Playwright rät davon ab), in Firefox anders greift als in Chromium und
 * dessen Timeout hier zudem verschluckt wurde – der Helper kehrte dann zurück, bevor die Seite
 * bereit war, und der Test lief in die Assertion (Hauptquelle der Flakiness).
 */
export async function waitForAppReady(page: Page): Promise<void> {
    await page.locator('.zev-navbar').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('.zev-hamburger[aria-label="Menu"]').waitFor({ state: 'visible', timeout: 15000 });
}

/**
 * Navigate to home page and log in as a specific user (für Rollen-/Permission-Tests).
 * Jeder Playwright-Test läuft in einem frischen Context (keine geteilte SSO-Session),
 * daher kann pro Test ein anderer Benutzer angemeldet werden.
 */
export async function loginAs(page: Page, username: string, password: string): Promise<void> {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await handleKeycloakLogin(page, username, password);
    await waitForAppReady(page);
}

/**
 * Open hamburger menu
 */
export async function openHamburgerMenu(page: Page): Promise<void> {
    const hamburger = page.locator('.zev-hamburger[aria-label="Menu"]');
    await hamburger.waitFor({ state: 'visible', timeout: 5000 });
    await hamburger.click();
    // Wait for menu animation
    await page.waitForTimeout(150);
}

/**
 * Klappt das Untermenü auf, in dem der Eintrag liegt (z.B. Admin).
 *
 * Zwingend VOR dem Klick auf den Eintrag: Ein eingeklapptes Untermenü ist `visibility: hidden`
 * (Design System, `.zev-navbar__submenu`), sein Eintrag also weder sichtbar noch klickbar.
 *
 * Tut nichts, wenn der Eintrag nicht in einem Untermenü liegt oder es bereits offen ist.
 */
async function oeffneUntermenue(page: Page, href: string): Promise<void> {
    const submenu = page.locator(`.zev-navbar__submenu:has(a[href="${href}"])`).first();
    if (await submenu.count() === 0) {
        return;
    }
    const istOffen = await submenu.evaluate(
        el => el.classList.contains('zev-navbar__submenu--open')).catch(() => true);
    if (istOffen) {
        return;
    }

    await page.locator(`li:has(a[href="${href}"]) .zev-navbar__submenu-toggle`).first().click();
    // Auf die Klasse warten, nicht auf eine feste Zeit: Die Aufklapp-Animation laeuft ueber
    // max-height und ist je nach Umgebung verschieden schnell.
    await submenu.locator('xpath=.').waitFor({ state: 'visible', timeout: 5000 });
    for (let i = 0; i < 25; i++) {
        if (await submenu.evaluate(el => el.classList.contains('zev-navbar__submenu--open'))) {
            break;
        }
        await page.waitForTimeout(100);
    }
}

/**
 * Navigate to a specific page via hamburger menu
 */
export async function navigateViaMenu(page: Page, href: string): Promise<void> {
    await navigateToHome(page);
    await openHamburgerMenu(page);
    // Auf das Menü beschränkt: Dasselbe Ziel haben auch die Kacheln der Startseite (/chart,
    // /statistik, /einspeisesteuerung) und der Titel der Kopfzeile (/startseite) - ohne die
    // Einschränkung träfe der Locator zwei Elemente und scheiterte im Strict Mode.
    const menuLink = page.locator(`.zev-navbar__menu a[href="${href}"]`);
    // Erst aufklappen: Ein zugeklapptes Untermenue ist unsichtbar (visibility: hidden), das
    // Warten auf den sichtbaren Link liefe sonst in den Timeout.
    await menuLink.waitFor({ state: 'attached', timeout: 5000 });
    await oeffneUntermenue(page, href);
    await menuLink.waitFor({ state: 'visible', timeout: 5000 });
    // Das Hamburger-Menü kann bei vielen Einträgen scrollen -> Eintrag zuerst in den
    // Sichtbereich bringen. Falls das Overlay in headless zeitweise nicht klickbar ist
    // (z.B. Cold-Start-Layout), sauber auf direkte Navigation zurückfallen.
    await menuLink.scrollIntoViewIfNeeded().catch(() => {});
    try {
        await menuLink.click({ timeout: 5000 });
    } catch {
        try {
            await menuLink.click({ force: true, timeout: 5000 });
        } catch {
            await page.goto(href, { waitUntil: 'domcontentloaded' });
        }
    }
    // Auf die tatsächliche Route warten (statt auf 'networkidle'): deterministisch, gilt auch
    // nach dem goto-Fallback oben und schlägt bei ausbleibender Navigation ehrlich fehl,
    // statt den Test stillschweigend zu früh weiterlaufen zu lassen.
    await page.waitForURL((url) => url.pathname === href, { timeout: 15000 });
}

/**
 * Click on a kebab menu item within a table row
 * @param page - The Playwright page object
 * @param row - The table row locator containing the kebab menu
 * @param action - The action to click ('edit' or 'delete')
 */
export async function clickKebabMenuItem(page: Page, row: ReturnType<Page['locator']>, action: 'edit' | 'delete'): Promise<void> {
    // Click the kebab button to open the menu
    const kebabButton = row.locator('.zev-kebab-button');
    await kebabButton.click();

    // Wait for menu to be visible
    const menu = row.locator('.zev-kebab-menu--open');
    await menu.waitFor({ state: 'visible', timeout: 2000 });

    // Click the appropriate menu item
    if (action === 'delete') {
        const deleteItem = row.locator('.zev-kebab-menu__item--danger');
        await deleteItem.click();
    } else {
        // 'edit' - click the first non-danger item
        const editItem = row.locator('.zev-kebab-menu__item:not(.zev-kebab-menu__item--danger)').first();
        await editItem.click();
    }
}

/**
 * Open a kebab menu within a table row
 * @param page - The Playwright page object
 * @param row - The table row locator containing the kebab menu
 */
export async function openKebabMenu(page: Page, row: ReturnType<Page['locator']>): Promise<void> {
    const kebabButton = row.locator('.zev-kebab-button');
    await kebabButton.click();

    // Wait for menu to be visible
    const menu = row.locator('.zev-kebab-menu--open');
    await menu.waitFor({ state: 'visible', timeout: 2000 });
}

/**
 * Close an open kebab menu by clicking outside
 * @param page - The Playwright page object
 */
export async function closeKebabMenu(page: Page): Promise<void> {
    // Click on the body to close any open menus
    await page.locator('body').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(200);
}

/**
 * Close an open kebab menu by pressing ESC
 * @param page - The Playwright page object
 */
export async function closeKebabMenuWithEsc(page: Page): Promise<void> {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
}

/**
 * Wait for a form submission result (success or error message)
 * Returns true if success, false if error, throws if timeout
 */
export async function waitForFormResult(page: Page, timeout: number = 15000): Promise<boolean> {
    // `.first()`, weil `isVisible()` auf einem mehrdeutigen Locator eine Strict-Mode-Verletzung
    // wirft - die das `catch` unten stillschweigend als "nicht sichtbar" wertet. Aus zwei
    // gleichzeitigen Meldungen wuerde so "gar keine Meldung", und der Test liefe in den Timeout
    // statt den eigentlichen Befund zu nennen.
    const successMessage = page.locator('.zev-message--success').first();
    const errorMessage = page.locator('.zev-message--error').first();

    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
        const isSuccess = await successMessage.isVisible().catch(() => false);
        const isError = await errorMessage.isVisible().catch(() => false);

        if (isSuccess) return true;
        if (isError) return false;

        await page.waitForTimeout(200);
    }

    // One final check
    const finalSuccess = await successMessage.isVisible().catch(() => false);
    if (finalSuccess) return true;

    throw new Error('Form submission timeout: No success or error message appeared');
}

/**
 * Wait for table to be visible and have data
 */
export async function waitForTableWithData(page: Page, timeout: number = 10000): Promise<boolean> {
    // .first(): Seiten mit mehreren Tabellen (Tarifverwaltung: ein Panel je Zeitraum) verletzten
    // sonst den Strict Mode - waitFor warf, und der Helfer lieferte still false, ohne zu warten.
    const table = page.locator('.zev-table').first();
    try {
        await table.waitFor({ state: 'visible', timeout });
        // Wait for at least one row
        const rows = page.locator('.zev-table tbody tr');
        const count = await rows.count();
        return count > 0;
    } catch {
        return false;
    }
}

/**
 * Calculates the previous quarter relative to today
 * (mirrors the default period selection on /rechnungen, /debitoren and /chart).
 */
export function getPreviousQuarter(): { label: string; von: string; bis: string } {
    const now = new Date();
    let year = now.getFullYear();
    let quarter = Math.ceil((now.getMonth() + 1) / 3) - 1;
    if (quarter < 1) {
        quarter = 4;
        year--;
    }
    const startMonth = (quarter - 1) * 3;
    const format = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
        label: `Q${quarter}/${year}`,
        von: format(new Date(year, startMonth, 1)),
        bis: format(new Date(year, startMonth + 3, 0))
    };
}

/**
 * Loescht die Zeile, die den Text enthaelt, ueber das Kebab-Menue. Erwartet die geoeffnete,
 * geladene Liste.
 *
 * <p>Liefert `true`, wenn danach keine solche Zeile mehr steht — auch dann, wenn von Anfang an
 * keine da war. `false` heisst: Der Datensatz steht noch, das Aufraeumen ist gescheitert. Der
 * Aufrufer soll das im `afterEach` **melden**, nicht auf die Konsole schreiben: Ein Rueckstand ist
 * ein Befund, und eine gruene Suite ueber einer volllaufenden Datenbank ist schlimmer als ein
 * roter Test.
 *
 * <p>Die Existenzpruefung **wartet**. `isVisible()` fragt ohne zu warten, und die Zeile erscheint
 * erst mit der Antwort der Listenabfrage; zu frueh gefragt hiess "nicht vorhanden", und der
 * Datensatz blieb stillschweigend liegen. Genau so entstanden die Rueckstaende, die zuerst in der
 * Nebenkosten- und dann in der Tarifpositionen-Suite aufgefallen sind.
 *
 * @param page    Seite mit der geoeffneten Liste
 * @param text    Text, den die zu loeschende Zeile enthaelt (typischerweise der Name)
 * @param timeout Wartezeit je Schritt
 */
export async function loescheZeileMitText(page: Page, text: string,
                                          timeout: number = 10000): Promise<boolean> {
    page.removeAllListeners('dialog');
    try {
        const zeile = page.locator(`tr:has-text("${text}")`);

        const vorhanden = await zeile.first().waitFor({ state: 'visible', timeout })
            .then(() => true).catch(() => false);
        if (!vorhanden) {
            return true;
        }

        page.once('dialog', async dialog => { await dialog.accept(); });

        // Bewusst der **letzte** gefaehrliche Eintrag und nicht `clickKebabMenuItem`: Eine Zeile
        // kann mehrere davon tragen - eine bezahlte Forderung bietet "Zahldatum loeschen" UND
        // "Loeschen", beide als `--danger`. Ein mehrdeutiger Locator wirft im Strict Mode, und der
        // Datensatz blieb liegen. "Loeschen" steht ueberall zuletzt.
        const erste = zeile.first();
        await erste.locator('.zev-kebab-button').click();
        await erste.locator('.zev-kebab-menu--open').waitFor({ state: 'visible', timeout: 5000 });
        await erste.locator('.zev-kebab-menu__item--danger').last().click();

        await expect(zeile).toHaveCount(0, { timeout });
        return true;
    } catch (error) {
        // Die Meldung des Servers mitschreiben: Bleibt die Zeile stehen, hat das Loeschen einen
        // Grund - und der stand bisher nirgends. Zwei Aufraeum-Runden gingen dafuer drauf, den
        // Grund aus dem Verhalten zu erschliessen ("Mieter kann nicht geloescht werden: er kommt
        // in einer Nebenkostenabrechnung vor").
        const meldung = await page.locator('.zev-message--error').first().textContent()
            .catch(() => null);
        const grund = meldung ? ` - Server: "${meldung.trim()}"` : '';
        console.error(`CLEANUP FEHLGESCHLAGEN: "${text}"${grund} - ${error}`);
        return false;
    } finally {
        page.removeAllListeners('dialog');
    }
}

/**
 * Wiederholt einen Aufraeumschritt mit Pause, bis er gelingt.
 *
 * <p>Ein Loeschen kann **voruebergehend** zu Recht abgewiesen werden: Laeuft parallel ein Test der
 * Nebenkostenabrechnung, erfasst dessen Abrechnung jeden Mieter mit Mietverhaeltnis im
 * Abrechnungszeitraum (`nk_akonto`, `nk_verbrauch`, `nk_zusatz` - alle mit
 * `ON DELETE RESTRICT` auf `mieter_id`). Solange diese Abrechnung existiert, antwortet der Server
 * korrekt mit "Mieter kann nicht geloescht werden: er kommt in einer Nebenkostenabrechnung vor".
 * Der parallele Test loescht seine Abrechnung am Ende selbst - ein spaeterer Versuch gelingt.
 *
 * <p>Deshalb wird gewartet und nicht sofort aufgegeben. Gelingt es nach allen Versuchen nicht,
 * bleibt es ein echter Rueckstand und der Test soll rot werden.
 *
 * @param schritt   Aufraeumschritt, `true` = erledigt
 * @param versuche  Anzahl Versuche
 * @param pauseMs   Pause zwischen den Versuchen
 */
export async function raeumeMitWiederholung(schritt: () => Promise<boolean>,
                                            versuche: number = 3,
                                            pauseMs: number = 6000): Promise<boolean> {
    for (let i = 1; i <= versuche; i++) {
        if (await schritt()) {
            return true;
        }
        if (i < versuche) {
            console.error(`Aufraeumen: Versuch ${i}/${versuche} gescheitert, warte ${pauseMs} ms`);
            await new Promise(resolve => setTimeout(resolve, pauseMs));
        }
    }
    return false;
}

/**
 * Klappt auf der Statistik-Seite die Monats-Panels auf.
 *
 * <p>Die Monate starten **zugeklappt** (`Specs/Statistik.md`, FR "Monats-Panels aufklappbar"):
 * Balken-Tabelle, Kennzahlen, Vergleiche und "Summen pro Einheit" liegen dann nicht im DOM. Jeder
 * Test, der diese Inhalte prueft, muss vorher aufklappen - sonst laeuft er nicht rot, sondern
 * findet stillschweigend nichts.
 *
 * @param page    Seite mit geladener Statistik
 * @param anzahl  Wie viele Monate aufgeklappt werden sollen (Default: nur der erste)
 * @returns       Anzahl tatsaechlich aufgeklappter Monate (0 = keine Monatsdaten geladen)
 */
export async function klappeMonateAuf(page: Page, anzahl: number = 1): Promise<number> {
    // Direkte Kinder: Ein aufgeklappter Monat enthaelt mit "Details anzeigen" eine zweite
    // .zev-collapsible__header - die darf hier nicht mitgezaehlt werden.
    // Nur MONATE (aria-controls="monat-i"): Davor steht das Gesamt-Panel (aria-controls="gesamt"),
    // das bereits offen ist. Mitgezaehlt, oeffnete dieser Helfer nur es - die Tests praeften dann
    // unbemerkt das Gesamt-Panel statt eines Monats.
    const schalter = page.locator(
        '.zev-panel--month > .zev-collapsible > .zev-collapsible__header[aria-controls^="monat-"]');
    const vorhanden = await schalter.count();
    const zuOeffnen = Math.min(anzahl, vorhanden);
    for (let i = 0; i < zuOeffnen; i++) {
        const knopf = schalter.nth(i);
        if (await knopf.getAttribute('aria-expanded') === 'false') {
            await knopf.click();
        }
        await expect(knopf).toHaveAttribute('aria-expanded', 'true');
    }
    return zuOeffnen;
}

/**
 * Klappt in der Tarifverwaltung alle Panels auf (Specs/Tarifverwaltung.md, FR-4). Beim Aufruf
 * ist nur das aktuelle Jahr offen - die Tarife der E2E-Tests liegen aber in fernen Zukunftsjahren
 * und waeren sonst unsichtbar. Ohne Tarife gibt es keine Panels; dann kehrt der Helfer zurueck.
 */
export async function oeffneTarifPanels(page: Page): Promise<void> {
    const kopf = page.locator('.zev-collapsible__header');
    await kopf.first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined);
    const zu = page.locator('.zev-collapsible__header[aria-expanded="false"]');
    for (let i = 0; i < 3 && (await zu.count()) > 0; i++) {
        await zu.first().click();
    }
}

/**
 * Oeffnet die Tarifverwaltung mit allen Panels und wartet auf die Tabelle.
 *
 * <p>Vorher stand diese Funktion in fuenf Spec-Dateien als Kopie - und jede musste einzeln um
 * {@link oeffneTarifPanels} ergaenzt werden, als die Panels kamen.
 */
export async function navigateToTarife(page: Page): Promise<void> {
    await navigateViaMenu(page, '/tarife');
    await page.locator('.zev-container h1').waitFor({ state: 'visible', timeout: 15000 });
    await oeffneTarifPanels(page);
    await waitForTableWithData(page, 10000);
}

/** Oeffnet die Einheitenverwaltung und wartet auf die Tabelle. */
export async function navigateToEinheiten(page: Page): Promise<void> {
    await navigateViaMenu(page, '/einheiten');
    await page.locator('.zev-container h1').waitFor({ state: 'visible', timeout: 15000 });
    await waitForTableWithData(page, 10000);
}

/** Oeffnet die Mieterverwaltung und wartet auf die Tabelle. */
export async function navigateToMieter(page: Page): Promise<void> {
    await navigateViaMenu(page, '/mieter');
    await page.locator('.zev-container h1').waitFor({ state: 'visible', timeout: 15000 });
    await waitForTableWithData(page, 10000);
}

/**
 * Oeffnet die Tarifpositionen und wartet auf die Einheiten-Auswahl - eine Tabelle gibt es erst,
 * wenn eine Einheit gewaehlt ist.
 */
export async function navigateToTarifpositionen(page: Page): Promise<void> {
    await navigateViaMenu(page, '/tarifpositionen');
    await page.locator('.zev-container h1').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('#einheitAuswahl').waitFor({ state: 'visible', timeout: 15000 });
}

/**
 * Ob die Einheit in der Auswahl der Tarifpositionen steht - mit Warten.
 *
 * <p>Die Auswahl ist sichtbar, bevor die Einheiten geladen sind. Ein sofortiges {@code count()}
 * lieferte deshalb 0: Das Aufraeumen hielt die Einheit fuer geloescht, liess ihre Positionen
 * stehen, und die sperrten danach Mieter, Einheiten und Tarif.
 */
export async function einheitInAuswahl(page: Page, einheitName: string): Promise<boolean> {
    return page.locator('#einheitAuswahl option').filter({ hasText: einheitName }).first()
        .waitFor({ state: 'attached', timeout: 10000 })
        .then(() => true).catch(() => false);
}

/**
 * Oeffnet die Einstellungen und wartet, bis sie geladen sind (der Ladetext "..." verschwindet).
 */
export async function navigateToEinstellungen(page: Page): Promise<void> {
    await navigateViaMenu(page, '/einstellungen');
    await page.locator('.zev-container h1').waitFor({ state: 'visible', timeout: 15000 });
    // Kann schon fertig sein - dann ist "hidden" sofort erfuellt oder der Text nie erschienen
    await page.locator('p:has-text("...")').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => undefined);
}

/**
 * Klickt die Checkbox eines Feature-Flags auf der **bereits offenen** Einstellungsseite, sofern
 * sie nicht schon `aktiv` ist, und wartet auf das `PUT` **und** das anschliessende Nachladen der
 * effektiven Flags - erst danach kennt die reaktive Navigation den neuen Stand.
 *
 * @returns Ergebnis der Meldung (`waitForFormResult`), oder `null`, wenn nichts zu tun war
 */
export async function klickeFeatureFlag(page: Page, flag: string, aktiv: boolean): Promise<boolean | null> {
    const checkbox = page.locator(`#flag-${flag}`);
    if ((await checkbox.isChecked()) === aktiv) {
        return null;
    }
    const put = page.waitForResponse(
        r => r.url().includes(`/api/feature-flags/${flag}`) && r.request().method() === 'PUT',
        { timeout: 15000 });
    const nachladen = page.waitForResponse(
        r => r.url().endsWith('/api/feature-flags') && r.request().method() === 'GET',
        { timeout: 15000 });
    await checkbox.click();
    await put;
    await nachladen.catch(() => console.log(`klickeFeatureFlag(${flag}): kein Nachladen der Flags erkannt`));
    return waitForFormResult(page);
}

/**
 * Oeffnet die Einstellungen und schaltet ein Feature-Flag auf `aktiv`.
 *
 * Fuer Suiten, die ein Flag als Vorbedingung brauchen: Den Rueckgabewert merken und im
 * `afterAll` wiederherstellen.
 *
 * @returns Zustand des Flags **vor** dem Aufruf
 */
export async function setzeFeatureFlag(page: Page, flag: string, aktiv: boolean): Promise<boolean> {
    await navigateToEinstellungen(page);
    const checkbox = page.locator(`#flag-${flag}`);
    await checkbox.waitFor({ state: 'visible', timeout: 15000 });
    const vorher = await checkbox.isChecked();
    await klickeFeatureFlag(page, flag, aktiv);
    return vorher;
}

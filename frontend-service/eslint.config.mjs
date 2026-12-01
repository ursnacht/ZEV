// @ts-check
/**
 * ESLint: Projekt-Konventionen als prüfbare Regeln (statt nur als Text in .claude/commands).
 * Jede Meldung sagt, was zu tun ist. Ausführen: `npm run lint` (auch Teil von scripts/verify.mjs).
 *
 * Verstösse nicht mit `eslint-disable` unterdrücken; für die Fehleranzeige gibt es
 * `utils/backend-fehler.ts` (docs/Harness.md).
 *
 * Bewusst schlank: nur Regeln, die eine Projekt-Konvention abbilden. Die allgemeinen
 * Empfehlungen (angular.configs.tsRecommended) können später schrittweise dazukommen.
 */
import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts'],
    extends: [tseslint.configs.base],
    processor: angular.processInlineTemplates,
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          // .claude/commands/2_umsetzung.md, Frontend: subscribe({ next, error }) statt subscribe(data => ...)
          selector: "CallExpression[callee.property.name='subscribe'] > :matches(ArrowFunctionExpression, FunctionExpression).arguments:first-child",
          message: 'subscribe({ next: …, error: … }) verwenden statt einer Callback-Funktion – so wird der Fehlerfall nicht vergessen (Konvention List-Component).',
        },
        {
          // .claude/commands/2_umsetzung.md, Frontend: Fehler zuerst als Backend-Meldung, dann als Fallback-Key
          selector: "MemberExpression[object.name='error'][property.name='message']",
          message: "Backend-Meldung anzeigen, nicht error.message: backendMeldung(error) bzw. fehlerMitBackendMeldung(…) aus utils/backend-fehler.ts, oder error.error?.error || error.error || 'FALLBACK_KEY' (Konvention Error-Handling).",
        },
      ],
    },
  },
  {
    files: ['src/**/*.html'],
    languageOptions: { parser: angular.templateParser },
    plugins: { '@angular-eslint/template': angular.templatePlugin },
    rules: {
      // Konvention Angular-Templates: @if / @for / @switch statt *ngIf / *ngFor / *ngSwitch
      '@angular-eslint/template/prefer-control-flow': 'error',
    },
  },
);

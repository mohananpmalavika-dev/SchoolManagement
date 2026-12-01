# Multi-brand education workspace

The web app has four presentation identities: Krypton (violet), Aster (blue), Verdant (emerald), and Sol (copper). The brand menu is available on sign-in and in every authenticated workspace header. Each identity has its own monogram, accent palette, navigation treatment, and orbital artwork.

Brand selection is a browser appearance preference, saved as `krypton:visual-brand` in local storage. It synchronizes across tabs and falls back to Krypton for invalid or unavailable preferences. It does not select a school or change accounts, tenant access, permissions, or records. This release does not add server-managed tenant branding, logo uploads, custom domains, or separate branded PWA installations; document metadata and the installed app remain Krypton.

## Implementation

- `apps/web/src/lib/brands.ts`: identity names, palettes, and storage-key validation.
- `apps/web/src/contexts/BrandContext.tsx`: shared state, persistence, cross-tab updates, and CSS custom properties.
- `apps/web/src/components/BrandIdentity.tsx`: brand monograms, name, and accessible native-dialog selector.
- `apps/web/src/components/OrbitArtwork.tsx`: decorative artwork built with CSS and SVG, following the selected palette.
- `apps/web/src/app/future.css`: final shared style layer for navigation, dashboards, directories, forms, records, learning, family, public admissions, and account recovery. Existing domain behavior stays in its original components.

Add identities to the `brands` configuration and the monogram paths in `BrandIdentity.tsx`. Keep financial/status colors independent of decorative brand accents. The mobile navigation breakpoint is 1100px, matching `AppShell`'s media query. Reduced-motion preferences disable transitions and animation; print styles remove navigation and decorative artwork.

## Verification

Run the app with an isolated output directory and the authentication mode used by the regression fixture:

```powershell
$env:WEB_BUILD_DIR='.next-future'
$env:NEXT_PUBLIC_AUTH_STORAGE='cookie'
pnpm --filter @krypton/web dev --webpack -p 3112
```

Then run:

```powershell
$env:UI_BASE_URL='http://localhost:3112'
node scripts/test-multibrand-ui.mjs
node scripts/test-ui-redesign.mjs
```

The brand checks cover all four identities, all five role-based shells, storage persistence, cross-tab synchronization, invalid saved values, keyboard dialog behavior, and viewport widths from 320px to 1440px. Screenshots and reports are written to ignored `qa/multibrand/` and `qa/redesign/` directories. Tests use mocked API responses and do not change live school records.

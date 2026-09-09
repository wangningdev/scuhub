# Design QA

## Comparison target

- Source visual truth: `C:\Users\子凌\AppData\Local\Temp\scu24h-current-desktop.png`, `C:\Users\子凌\AppData\Local\Temp\scu24h-current-mobile.png`, and the approved product map at `C:\Users\子凌\AppData\Local\Temp\codex-clipboard-3de05037-4f3a-4e30-b0ad-913a71c44023.png`.
- Implementation: `E:\SCUhub\artifacts\design-qa\implementation-desktop-final-02.png` and `E:\SCUhub\artifacts\design-qa\implementation-mobile-final-03.png`.
- Side-by-side evidence: `E:\SCUhub\artifacts\design-qa\comparison-desktop-final.png` and `E:\SCUhub\artifacts\design-qa\comparison-mobile-final.png`.
- Additional state evidence: `E:\SCUhub\artifacts\design-qa\onboarding-mobile.png`, `E:\SCUhub\artifacts\design-qa\sections-mobile-final.png`, and `E:\SCUhub\artifacts\design-qa\sites-desktop-final.png`.
- Viewports: desktop 1440 × 1024 CSS px; mobile 390 × 844 CSS px; device scale factor 1.
- Source pixels: desktop 1440 × 1696 and mobile 390 × 2260. Both were top-cropped to the matching viewport before comparison.
- Implementation pixels: desktop 1440 × 1024 and mobile 390 × 844. No density resampling was required.
- State: light theme, undergraduate identity, all campuses, timeline as default route. First-visit onboarding was checked separately.

## Findings

No actionable P0, P1, or P2 findings remain.

- Information architecture: the approved redesign intentionally replaces the former card dashboard with a 236 px fixed sidebar, timeline-first main column, and restrained deadline/ranking rail. The burgundy brand, light neutral background, thin borders, and dense campus-information character remain visibly continuous with the source.
- Fonts and typography: Microsoft YaHei/PingFang/system fallbacks match the existing Chinese product tone. Heading, source label, metadata, summary, and utility text weights remain distinct at both sizes; long titles wrap without clipping.
- Spacing and layout rhythm: desktop content tracks align consistently with the toolbar and sidebar. Timeline separators and sticky date bands create the requested AIHOT-like rhythm. Mobile spacing leaves all persistent controls visible and uses a stable 44 px minimum target for primary controls.
- Colors and tokens: the existing `#981f37` Sichuan University burgundy remains the only strong accent. White surfaces, `#f7f7f8` canvas, muted gray metadata, deadline amber, and success green retain sufficient visual hierarchy without introducing a dark theme or decorative gradients.
- Image quality and asset fidelity: the source brand mark is reused as a real raster asset at `public/scu24h-mark.png`, not recreated as CSS or an inline drawing. The target contains no other content imagery that requires reproduction; Lucide icons are consistent in stroke weight and sizing.
- Copy and content: identity privacy language, restricted-source notices, ranking empty state, search hint, and official-site actions are self-contained and accurately describe actual behavior.
- Responsiveness: the 1440 × 1024 and 390 × 844 captures show no horizontal overflow, overlapping navigation, clipped headings, or inaccessible persistent controls. Sections collapse to one column and the site directory to one card per row on phones.
- Accessibility: keyboard focus styling, semantic buttons/links, modal labels, reduced-motion handling, and minimum touch targets are present. The required identity choice cannot be dismissed before selection.

## Focused comparison evidence

Focused inspection was applied to the desktop sidebar/search/timeline header, mobile timeline rows and bottom navigation, first-visit identity modal, mobile section column, and desktop capability-tag site cards. These regions are readable at native scale in the listed captures, so no additional magnified crop was required.

## Comparison history

- Pass 1: P2 mobile typography issue — a long notification title could push its trailing external-link icon onto a separate line, creating an orphan glyph. Fix: hide the redundant title-level external-link icon below 600 px while preserving the link affordance and external behavior. Post-fix evidence: `implementation-mobile-final-03.png` and `comparison-mobile-final.png` show clean title wrapping.
- Pass 2: no remaining P0/P1/P2 issues. The original source brand mark was also extracted into a true image asset and verified in the final desktop capture.

## Primary interactions tested

- Mandatory first-visit undergraduate/graduate selection and local preference persistence.
- Desktop navigation from timeline to sections.
- Exact alias search opening the official library site in a new tab.
- Mobile identity/campus settings drawer open and close.
- Browser page errors checked during the interaction run: none observed.

## Implementation checklist

- [x] Desktop timeline composition and fixed navigation.
- [x] Mobile top bar, bottom mode navigation, and settings drawer.
- [x] First-visit identity onboarding.
- [x] Sections and sites responsive layouts.
- [x] Exact-search direct open and fuzzy result panel.
- [x] Empty ranking and deadline states without fake data.
- [x] Final browser captures and comparison pass.

## Follow-up polish

- P3: once the click database has accumulated real usage, re-check visual balance in the populated ranking rail and Top 20 view.

final result: passed

# PBI Theme Generator AI

Generate Power BI Desktop theme JSON files from a text description or brand image. Runs **100% locally in your browser by default** — no AI, no account, no network request. An optional AI mode is available with your own API key (Mistral or Anthropic), sent directly from your browser to the provider.

[Français](#fr)

---

## Features

- **Local by default, zero network** — a deterministic engine (HSL color math + WCAG contrast + curated typography presets) builds a complete theme entirely in your browser. No data ever leaves your device in this mode.
- **Optional AI mode (BYOK)** — bring your own Mistral or Anthropic API key for richer, more nuanced results, especially for open-ended text descriptions. The key is sent directly to the provider from your browser and stored only in that tab's session storage — never on any server.
- **Text or image input**. Local mode extracts dominant colors and uses optional style keywords to choose fonts. AI mode sends the image and your context to the selected provider. PNG, JPEG, WebP and single-frame GIF files keep their format. The browser converts other decodable images to PNG.
- **WCAG contrast**. The preview checks chart colors at 3:1 against the shared visual background when explicitly enabled, opaque and resolvable. Otherwise it uses the theme’s structural background or white if omitted. If an AI theme omits series colors, the preview uses the first eight Power BI colors. These defaults stay out of the downloaded JSON. The displayed hex code identifies the color used. Individual visuals can override it. Local mode adjusts slicer text to 4.5:1 and selection icons to 3:1 against their backgrounds.
- **Live preview**. Review the final colors and JSON before downloading. If AI validation fails, the app checks the revised theme once more. A missing, unchanged or rejected correction blocks the download. The theme must have a name.
- **9 Languages** — FR, EN, ES, IT, PT, DE, ZH, AR, HI (including full RTL support for Arabic)
- **Fully static** — the whole app builds to static HTML/JS/CSS (`next.config.mjs` → `output: 'export'`); it can be hosted on any static file server, no Node runtime required in production

## Architecture

Both pipelines return a `PowerBITheme`, a `PreviewPalette` and a localized explanation. The slicer header background, header text and selection icon colors are optional in the preview. The app omits swatches it cannot resolve from the default slicer style.

```mermaid
graph TD
    A[User Input<br/>Text or Image] --> M{Mode}
    M -->|Local, default| L1[textMatch / imageColors<br/>keyword or Canvas color extraction]
    L1 --> L2[palette.ts<br/>HSL color math + WCAG auto-correction]
    L2 --> L3[themeBuilder.ts<br/>JSON templating]
    L3 --> H[Download .json]

    M -->|AI, opt-in with your key| B[InputAnalyzerAgent]
    B --> C[ColorPaletteAgent]
    B --> D[TypographyAgent]
    C --> E[ThemeBuilderAgent]
    D --> E
    E --> F[ValidatorAgent]
    F --> G[ExplainerAgent]
    G --> H

    style A fill:#6C63FF,color:#fff
    style H fill:#22c55e,color:#fff
```

**Local mode** (`lib/local/`) uses HSL calculations (`palette.ts`), relative luminance for contrast checks (`contrast.ts`) and a JSON template (`themeBuilder.ts`). Slicer header and selection colors are stored in `visualStyles.slicer`.

**AI mode** (`lib/agents/` + `lib/ai/`) runs six agents in the browser through a shared `AIExecutor` interface. Mistral uses `mistral-small-2603` for every step. Anthropic uses the Haiku and Sonnet models configured in `lib/agents/models.ts`.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router, Turbopack, static export) |
| UI | React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS v4 (CSS-first `@theme`) |
| Local engine | Pure TypeScript — no dependencies (`lib/local/`) |
| Optional AI | Mistral (`mistral-small-2603`, default) or Anthropic (Haiku/Sonnet, alternative) — both called directly from the browser with a user-supplied key |
| i18n | next-intl v4 (9 languages), static export compatible |
| Testing | Vitest + Testing Library |

## Quick Start

### Prerequisites

- **Node.js 20.9+** — [download here](https://nodejs.org/) (required by Next.js 16)
- That's it. No API key, no account, no `.env` file needed to run the app in its default mode.

### Installation

```bash
git clone https://github.com/CustomDigitalServices-Kevin/PBI-Theme-Generator-AI.git
cd PBI-Theme-Generator-AI
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — Local mode works immediately, no setup required.

### Using AI mode (optional)

Click the mode badge in the top-right corner, choose "AI", pick a provider, and paste your own API key:

- **Mistral** — get a key at [console.mistral.ai](https://console.mistral.ai/)
- **Anthropic** — get a key at [console.anthropic.com](https://console.anthropic.com/)

Switching providers clears the input. If you already saved a key for that provider, you can reuse it by clicking Apply. Each key is sent only to its own provider and stays in this tab’s session storage until you close the tab.

### Build (static export)

```bash
npm run build
```

Produces a fully static site in `out/` — every locale is prerendered as its own HTML file (`out/en.html`, `out/fr.html`, ...). Preview it locally with any static server, e.g.:

```bash
npx serve out
# or
python -m http.server 8080 --directory out
```

### Tests

```bash
npm test        # run once
npm run test:watch
```

### Deployment

The build output (`out/`) is plain static files — deploy it to any static host (nginx on a VPS, Vercel static export, Netlify, GitHub Pages, S3 + CloudFront, ...). No Node.js runtime, no server process, and no environment variables are required in production, since:

- Local mode never leaves the browser.
- AI mode calls the provider's API directly from the browser using a key the user supplies at runtime — there is nothing for a server to hold or proxy.

## Local mode limitations (be honest about this)

Local mode matches whole words for colors and styles. Industry keywords of at least five letters also match word beginnings, such as `store` in `storefront`. Use AI mode for free-form descriptions. Local image analysis ignores transparent and near-white pixels, but keeps a white or off-white logo on a transparent background if no other color remains. It stops if no usable color is found.

## Project Structure

```
pbi-theme-generator/
├── app/
│   ├── [locale]/
│   │   ├── layout.tsx           # Localized layout, self-hosted fonts, setRequestLocale
│   │   └── page.tsx             # Main single-page UI — mode dispatch, no fetch/SSE
│   ├── page.tsx                 # Root '/' — static-export-compatible redirect to defaultLocale
│   ├── fonts.ts                 # next/font/google (Inter, JetBrains Mono)
│   ├── layout.tsx               # Root layout (passthrough)
│   └── globals.css              # Tailwind v4 @theme + global styles
├── components/
│   ├── LanguageSelector.tsx     # 9-language dropdown
│   ├── ModeSelector.tsx         # Local / AI (BYOK) mode + provider + key panel
│   ├── InputZone.tsx            # Text/image input toggle
│   ├── PipelineTracker.tsx      # Real-time 6-step progress (either pipeline)
│   ├── ColorPreview.tsx         # Color swatch grid
│   └── JsonPreview.tsx          # Collapsible JSON viewer
├── lib/local/                    # Deterministic, no-AI generation engine
│   ├── color.ts                 # hex/RGB/HSL conversions
│   ├── contrast.ts               # W3C relative luminance + WCAG auto-correction
│   ├── textMatch.ts              # Keyword/preset matching (text mode)
│   ├── imageColors.ts            # Canvas dominant-color extraction (image mode)
│   ├── typography.ts             # Curated font presets per tone
│   ├── themeBuilder.ts           # PowerBITheme JSON assembly
│   ├── generateLocalTheme.ts     # Orchestrator (async generator)
│   └── __tests__/                # Local Vitest tests
├── lib/agents/                    # AI pipeline (provider-agnostic prompts)
│   ├── types.ts                 # Shared TypeScript types (both pipelines)
│   ├── models.ts                # Per-provider, per-agent model selection
│   ├── schemas.ts                # JSON Schemas for Mistral structured output
│   ├── orchestrator.ts          # AI pipeline (async generator)
│   └── {inputAnalyzer,colorPalette,typography,themeBuilder,validator,explainer}.ts
├── lib/ai/                        # Browser-side AI provider clients (BYOK)
│   ├── types.ts                 # AIExecutor interface
│   ├── mistralClient.ts          # Default provider
│   ├── anthropicClient.ts        # Alternative provider
│   ├── createExecutor.ts         # Per-agent executor factory
│   └── storage.ts                # sessionStorage-only credential storage
├── i18n/
│   ├── routing.ts               # Locale routing config (localePrefix: always)
│   └── request.ts               # Locale resolution
├── messages/                    # Translation files (9 languages)
├── eslint.config.mjs             # ESLint flat config
├── vitest.config.ts
├── vercel.json
└── LICENSE (MIT)
```

---

<a id="fr"></a>

## FR — Documentation en français

Génère des fichiers de thème Power BI Desktop à partir d'une description texte ou d'une image de marque. Tourne **100 % localement dans votre navigateur par défaut** — aucune IA, aucun compte, aucune requête réseau. Un mode IA optionnel est disponible avec votre propre clé API (Mistral ou Anthropic), envoyée directement depuis votre navigateur au fournisseur.

### Fonctionnalités

- **Local par défaut, zéro réseau** — un moteur déterministe (mathématiques de couleur HSL + contraste WCAG + presets typographiques curés) construit un thème complet entièrement dans votre navigateur. Aucune donnée ne quitte votre appareil dans ce mode.
- **Mode IA optionnel (BYOK)** — apportez votre propre clé API Mistral ou Anthropic pour des résultats plus riches, notamment pour les descriptions textuelles libres. La clé est envoyée directement au fournisseur depuis votre navigateur et stockée uniquement dans la session de cet onglet — jamais sur un serveur.
- **Texte ou image**. Le mode Local extrait les couleurs dominantes et utilise les indications de style pour choisir les polices. En mode IA, le fournisseur reçoit l’image et votre contexte. Le navigateur conserve les fichiers PNG, JPEG, WebP et les GIF à une seule image. Il convertit les autres images lisibles en PNG.
- **Contraste WCAG**. L’aperçu vérifie le seuil de 3:1 sur le fond commun des visuels s’il est explicitement activé, opaque et de couleur déterminable. Sinon, il utilise le fond structurel du thème ou le blanc si ce fond est absent. Si un thème IA omet les couleurs de série, l’aperçu utilise les huit premières couleurs de Power BI. Ces valeurs par défaut restent absentes du JSON téléchargé. Le code hexadécimal affiché indique la couleur utilisée. Chaque visuel peut avoir son propre fond. Le mode Local ajuste le texte des segments à 4,5:1 et les icônes de sélection à 3:1 sur leur fond.
- **Aperçu**. Consultez les couleurs finales et le JSON avant le téléchargement. Si la validation IA échoue, l’application vérifie le thème modifié une seconde fois. Une correction absente, identique à l’original ou rejetée bloque le téléchargement. Le thème doit avoir un nom.
- **9 langues** — FR, EN, ES, IT, PT, DE, ZH, AR, HI (support RTL complet pour l'arabe)
- **Entièrement statique** — l'application se compile en HTML/JS/CSS statique, hébergeable sur n'importe quel serveur de fichiers statiques

Les deux modes renvoient un `PowerBITheme`, une `PreviewPalette` et une explication traduite. La palette peut omettre les couleurs du fond et du texte de l’en-tête du segment ainsi que celle de l’icône de sélection si le style par défaut ne permet pas de les déterminer.

### Stack technique

| Couche | Technologie |
|--------|-------------|
| Framework | Next.js 16 (App Router, Turbopack, export statique) |
| UI | React 19 |
| Style | Tailwind CSS v4 (`@theme` CSS-first) |
| Moteur local | TypeScript pur — zéro dépendance (`lib/local/`) |
| IA optionnelle | Mistral (`mistral-small-2603`, défaut) ou Anthropic (Haiku/Sonnet, alternatif) — appelés directement depuis le navigateur |
| i18n | next-intl v4 (9 langues), compatible export statique |
| Tests | Vitest + Testing Library |

### Prérequis

- **Node.js 20.9+** (requis par Next.js 16)
- C'est tout. Aucune clé API, aucun compte, aucun fichier `.env` requis pour lancer l'application en mode par défaut.

### Installation

```bash
git clone https://github.com/CustomDigitalServices-Kevin/PBI-Theme-Generator-AI.git
cd PBI-Theme-Generator-AI
npm install
npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000) — le mode Local fonctionne immédiatement, sans configuration.

### Utiliser le mode IA (optionnel)

Cliquez sur le badge de mode en haut à droite, choisissez « IA », sélectionnez un fournisseur et collez votre clé API.

- **Mistral** — obtenez une clé sur [console.mistral.ai](https://console.mistral.ai/)
- **Anthropic** — obtenez une clé sur [console.anthropic.com](https://console.anthropic.com/)

Changer de fournisseur vide le champ. Si vous avez déjà enregistré une clé pour ce fournisseur, cliquez sur « Appliquer » pour la réutiliser. Chaque clé est envoyée uniquement à son fournisseur et reste dans la session de cet onglet jusqu’à sa fermeture.

### Build (export statique)

```bash
npm run build
```

Produit un site entièrement statique dans `out/` — chaque langue est prégénérée en fichier HTML dédié (`out/en.html`, `out/fr.html`, ...).

### Tests

```bash
npm test
```

### Limites du mode Local

Le mode Local reconnaît les couleurs et les styles par mots entiers. Pour les secteurs, un mot-clé d’au moins cinq lettres peut aussi figurer en début de mot, comme `pharma` dans `pharmacy`. Utilisez le mode IA pour les descriptions libres. L’analyse locale ignore les pixels transparents ou presque blancs, mais conserve un logo blanc ou blanc cassé sur fond transparent si aucune autre couleur ne reste. Elle s’arrête si aucune couleur n’est exploitable.

---

MIT License

## About

Built and maintained by [Kevin Tomas](https://www.custom-digital-services.com/?utm_source=github&utm_medium=readme&utm_campaign=pbi-theme-generator-ai), freelance Power Platform and Microsoft AI consultant (Custom Digital Services).
Try it online: [pbi-theme.custom-digital-services.fr](https://pbi-theme.custom-digital-services.fr/?utm_source=github&utm_medium=readme&utm_campaign=pbi-theme-generator-ai). More free tools: [www.custom-digital-services.com/outils](https://www.custom-digital-services.com/outils/?utm_source=github&utm_medium=readme&utm_campaign=pbi-theme-generator-ai)

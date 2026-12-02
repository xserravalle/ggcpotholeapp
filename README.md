# 🚗 GGC SansPotholes — Smart-Commute & Road Hazard Hub
### Georgia Gwinnett College (GGC) Campus Pilot & Atlanta / Gwinnett County Coverage

**Live Production App:** [https://sanspotholes.pages.dev](https://sanspotholes.pages.dev)  
**Repository:** [https://github.com/xserravalle/ggcpotholeapp](https://github.com/xserravalle/ggcpotholeapp)

Developed by students at **Georgia Gwinnett College** (**Tina Ly**, **Hina Luna**, **Erick Vale**, **Peyton Holland**) under **Dr. Tacksoo Im** as part of the **ITEC 4860 Software Development Capstone** with Google Antigravity.

**GGC SansPotholes** is a unified **smart-commute and civic infrastructure hub** that pairs hands-free, privacy-preserving in-vehicle road hazard detection with simulated campus parking forecasting and cross-jurisdictional municipal work order routing across GGC Facilities, Gwinnett County DOT, GDOT District 1, City of Atlanta / Fix-It ATL workflows, and 8 Gwinnett municipal public works departments.

---

## 🎯 Problem Statement, Validation & Target Users

* **The Problem:** Road hazards threaten driver safety and cause costly vehicle damage (flat tires, bent wheels, suspension repairs), yet manual reporting takes time and creates dangerous driver distraction.
* **User Validation Finding:** In our capstone validation study, **10 of 12 participants did not report their last pothole encounter**—even though timestamped GPS and shock documentation helps road authorities prioritize repairs and helps drivers support municipal damage reimbursement claims (such as City of Atlanta / Atlanta City Council claim forms).
* **Primary Users & Stakeholders:**
  * **Commuters:** GGC students, faculty, staff, and metro Atlanta / Gwinnett drivers.
  * **Campus Operations:** GGC Facilities, Parking Services, and Campus Police.
  * **Road Maintenance Authorities:** Gwinnett County DOT, Georgia DOT (GDOT District 1), City of Atlanta, and 8 Gwinnett municipal public works teams.

---

## 📱 Core User Scenarios

1. **Pothole Strike & Reimbursement / Corroboration Documentation:** A driver hits a severe pothole, generates a timestamped hazard record with GPS coordinates and shock magnitude, flags severity so other commuters can corroborate it, and exports a formatted PDF docket for municipal reporting or repair reimbursement claims.
2. **Drive-Time Mapping with Shock Detection:** The driver opens **Drive-Time** mode to trace an ephemeral in-memory GPS route while motion sensors listen silently for shocks; hits are logged with coordinates, $G$-force, and severity for post-drive review.
3. **Manual Pothole Report & Authority Routing:** A commuter taps the map (anchoring GPS to the nearest physical street address), selects severity, surface category, damage risk, and nearby landmarks, and routes/exports the work order to the responsible jurisdiction as a PDF docket or email draft.
4. **Simulated Parking Conditions:** Commuters check simulated occupancy across GGC campus decks/lots and nearby regional retail hubs modeled by time of day, day of week, traffic/rush periods, and weather conditions.

---

## 🏗️ Current Architecture & Deployment State

* **Frontend SPA & PWA**: Built with **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS**. Supports desktop tab navigation, a dedicated mobile bottom navigation bar (`MobileNavBar`), and installable Progressive Web App (`manifest.json`) support.
* **Production Hosting**: Deployed on **Cloudflare Pages** at [sanspotholes.pages.dev](https://sanspotholes.pages.dev) with Node 20 (`.node-version` / `.nvmrc`) and SPA rewrite rules (`public/_redirects`). Merging into `main` automatically triggers a production build (`npm run build`).
* **Supabase Auth & Schema Foundation**:
  * `src/services/supabaseClient.ts`, `src/context/AuthContext.tsx`, and `src/components/common/AuthModal.tsx` integrate **Supabase Authentication** (commuter sign-in and account registration with affiliation metadata) when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured, falling back gracefully to offline demo mode when unset.
  * A Postgres + Row-Level Security (RLS) migration is ready in `supabase/migrations/20261030000000_schema_and_rls.sql`.
  * Hazard reports, tracked sensor clusters, and verification tallies currently persist client-side in browser `localStorage` (`src/services/storageService.ts`).
* **Role-Based Admin Gating**: Sensitive agency views (**Municipal Dispatch Hub** and **Pavement Analytics**) are gated behind staff passcode authentication in `AuthContext`.
* **Mobile Sensor Client**: Uses the browser's HTML5 `DeviceMotionEvent` accelerometer API to sample vertical $G$-forces in real time over HTTPS, plus built-in simulation controls for desktop and non-HTTPS evaluation.
* **Mapping, Geocoding & Exports**: Interactive OpenStreetMap mapping via Leaflet (`react-leaflet`), reverse geocoding via OpenStreetMap Nominatim with offline campus fallback, client-side PDF incident dockets (`jspdf`), sanitized CSV exports, and `mailto:` agency dispatch templates.

---

## 🌟 Key Highlights & System Features

### 1. ⚡ Silent Drive-Time Mapping & 3x Spot Hit Detection
* **Zero Driver Distraction**: Runs silently with **zero popups, zero sounds/chimes, and zero phone vibrations** while driving.
* **Ephemeral Privacy-by-Design Routes**: Live GPS route polylines drawn during **Drive-Time** sessions stay strictly in browser memory (`DriveRouteMap` / `driveSessionService`) and are discarded when the session ends or the tab closes. Only isolated point-source hazard coordinates (`[lat, lng, G-force]`) are extracted on impact.
* **3-Hit Proximity Clustering**: Single bumps or speed tables do not create instant public tickets. Shocks are clustered within a **~115-foot radius (`0.022` miles)**; strikes 1 and 2 increment the strike counter quietly, and the **3rd strike** promotes the hazard to a report.
* **10-Second Cooldown & GPS Serialization**: Prevents multi-axle bounces from a single pothole from double-counting (`impactCooldown.ts`) and limits GPS lookups to one in-flight request at a time.
* **"Possible Road Hazard" Labeling & Sensor Evidence**: Sensor-created reports are labeled *"Possible Road Hazard"* and attach a `SensorEvidence` record (impact count, peak $G$-force, first/latest detection timestamps) shown in `PotholeDetailDrawer`.
* **100 Hz Real-Time Waveform & Simulator**: Canvas visualizer graphing vertical acceleration ($G$), 3.0G threshold, and 1.0G baseline, paired with *"Simulate Hit on Same Spot"* controls for instant testing.

### 2. 📋 "My Reports" Tracking & In-Place Edit/Review
* **Full Reports Inventory**: Lists user-submitted and 3x-verified sensor reports with status lifecycle tracking and compact cards.
* **In-Place Review & Editing (`EditReportModal`)**: Edit report titles, landmark notes, severity levels (`minor`, `moderate`, `severe`, `critical axle-risk`), pavement surface types, dimensions, and compressed JPEG site photos (~30–50 KB), or discard false alarms.

### 3. 🗺️ GGC Campus & 8 Gwinnett Municipalities Mapping
* **Dual View Scope Switcher**:
  * `🎓 GGC Campus Focus`: Centered on Georgia Gwinnett College (`33.9798, -84.0017`) with a 1-mile campus radius overlay and exact distance calculations from the GGC Student Center.
  * `🗺️ Full Gwinnett County`: Expands across 8 Gwinnett municipalities, unincorporated Gwinnett County DOT roads, and GDOT District 1 highways (GA-316, I-85, US-78).
* **Municipal Quick-Jump Presets & Tap-to-Pin**: Jump to GGC Campus, Downtown Lawrenceville, Suwanee, Duluth, Peachtree Corners, Norcross, Snellville, Buford, and GA-316/I-85, or tap the map to reverse-geocode an address.

### 4. 🏛️ Automated Multi-Agency Jurisdiction Routing
When a hazard is reported, `jurisdictionClassifier.ts` routes it across 11 jurisdictions using polygon containment, bounding boxes, and roadway keywords:

| Agency / Tier | Coverage Area | Department / Contact | SLA Turnaround |
| :--- | :--- | :--- | :--- |
| **GGC Facilities** | GGC campus roads, parking decks/lots, Lonnie Harvel Way | Campus Operations (`facilities@ggc.edu`) | 24 to 48 hours |
| **Gwinnett County DOT** | Unincorporated county roads & bridges | Road Maintenance (`dotcustomerservice@gwinnettcounty.com`) | 3 to 5 days |
| **GDOT District 1** | I-85, I-985, GA-316, US-78, GA-120, GA-20 | Highway Maintenance (`District1Dispatch@dot.ga.gov` / 511) | 3 to 5 days |
| **Lawrenceville Public Works** | City of Lawrenceville municipal streets & square | Public Works (`publicworks@lawrencevillega.org`) | 48 to 72 hours |
| **Duluth Public Works** | City of Duluth municipal roads & Main St | Public Works (`publicworks@duluthga.net`) | 48 to 72 hours |
| **Suwanee Public Works** | City of Suwanee municipal roads & Town Center | Public Works (`publicworks@suwanee.com`) | 48 to 72 hours |
| **Peachtree Corners Public Works**| Town Center & Curiosity Lab corridor | Public Works (`publicworks@peachtreecornersga.gov`) | 48 to 72 hours |
| **Norcross Public Works** | Historic Norcross & Buford Hwy corridors | Public Works (`publicworks@norcrossga.net`) | 48 to 72 hours |
| **Snellville Public Works** | City of Snellville municipal roads & Scenic Hwy | Public Works (`publicworks@snellville.org`) | 48 to 72 hours |
| **Lilburn Public Works** | City of Lilburn municipal streets & Main St | Public Works (`publicworks@cityoflilburn.com`) | 48 to 72 hours |
| **Buford Public Works** | City of Buford municipal roadways & Mall of GA | Public Works (`publicworks@cityofbuford.com`) | 48 to 72 hours |

### 5. 📄 Incident Dockets & Work Order Dispatch
* **PDF Incident & Drive Dockets**: Client-side PDF work orders (`pdfGenerator.ts` / `drivePdfGenerator.ts`) with tracking codes (`GAP-2026-XXXXXXXX`), GPS coordinates, jurisdiction routing, and sign-off blocks.
* **Sanitized CSV & Email Dispatch**: `mailto:` agency dispatch links and CSV exports protected against spreadsheet formula injection (`=`, `+`, `-`, `@` escaping), backed by `crypto.randomUUID()` tracking IDs.

### 6. 🚗 Simulated Campus Parking & Accessibility Controls
* **Parking Forecaster (`UnifiedDashboard` / `ParkingDashboard`)**: Models occupancy curves across GGC campus lots/decks (Deck 1, Lot A, Lot B, Lonnie Harvel) and regional hubs using time-of-day, weekend, weather, and GGC class-change turnover parameters.
* **Accessibility & Themes (`AccessibilityContext` / `SettingsModal`)**: Live preview and persistent controls for font size (`small`, `normal`, `large`, `huge`), font family (`Sans` / `Comic Sans MS`), four visual themes (**Colorblind-Safe**, **High Contrast**, **Standard GGC**, **Dark Modern**), and Web Speech API text-to-speech readouts.

---

## 🧭 Navigation & Tab Guide

### Public Commuter Views
1. **Map (`PotholeMapView`)**: Default landing view featuring the interactive Leaflet hazard map, scope toggle, municipal quick-jump presets, and compact popups linking to `PotholeDetailDrawer`.
2. **Drive-Time (`DriveSensorView`)**: Live in-vehicle route map (`DriveRouteMap`), 100 Hz accelerometer waveform, 3x spot clustering, demo hit simulator, and drive report PDF export.
3. **Parking (`UnifiedDashboard`)**: Simulated campus parking deck and regional lot load forecasting.
4. **My Reports (`MyReportsView`)**: User-submitted and 3x-verified hazard list with in-place edit/review and compressed photo attachments.
5. **About GGC SansPotholes (`AboutHelpView`)**: App guide and project overview (accessible from the header menu).

### Header Menu & Role-Gated Views
* **Sign In / Role Access (`AuthModal`)**: Commuter cloud sign-in/registration (Supabase Auth with offline fallback) and Staff Admin passcode login.
* **Settings & Accessibility (`SettingsModal`)**: Font size, Comic Sans / Sans toggle, colorblind/high-contrast/dark/standard themes, audio readouts, and local data controls.
* **Municipal Dispatch Hub (`AuthorityHubView`, Admin-only)**: Filter work orders by municipality/agency, update repair status lifecycles, and export CSV/PDF dockets.
* **Pavement Analytics (`PotholeAnalyticsView`, Admin-only)**: Corridor Pavement Condition Index (PCI) and road-risk analytics.

---

## 🚀 Quickstart & Setup Guide

### Prerequisites
* **Node.js**: v20 recommended (matches `.node-version`, `.nvmrc`, and Cloudflare Pages)
* **npm**: v9.0.0 or higher
* Modern web browser (Chrome, Edge, Safari, Firefox)

### 1. Install Dependencies
```bash
npm install
```

### 2. Optional: Configure Supabase Environment Variables
Copy `.env.example` to `.env.local` and supply your Supabase project credentials if you want live cloud authentication instead of offline demo fallback:
```bash
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-or-publishable-key
```

### 3. Launch Local Development Server
```bash
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

### 4. Phone Testing & HTTPS Sensor Requirements
* Modern mobile browsers (iOS Safari and Android Chrome) **require `HTTPS` (or `localhost`) for `DeviceMotionEvent` accelerometer access**.
* To test physical motion sensors on a phone, either use the live deployment at [https://sanspotholes.pages.dev](https://sanspotholes.pages.dev) or expose your local Vite server over an HTTPS tunnel (e.g., `ngrok http 5173`).
* For desktop or non-HTTPS testing, use the built-in **"Simulate Hit on Same Spot"** controls inside the **Drive-Time** tab.

### 5. Run Tests, Linter & Production Build
```bash
npm test -- --run   # Run Vitest unit & component tests
npm run lint        # Run oxlint static analysis
npm run build       # Type-check (tsc -b) and build production bundle to dist/
```

---

## 📦 Presentations, Docs & Deliverables

* [GGC Sans Potholes Presentation - Final - V4.pptx](./GGC%20Sans%20Potholes%20Presentation%20-%20Final%20-%20V4.pptx) — Final project presentation deck.
* [GGC_SansPotholes_Branch_Evolution_Presentation.pptx](./GGC_SansPotholes_Branch_Evolution_Presentation.pptx) — 12-slide Capstone Evaluation deck in Comic Sans MS (also downloadable from the app header menu).
* [GGC_SansPotholes_Press_Release.pptx](./GGC_SansPotholes_Press_Release.pptx) — 3-slide Press Release deck (also downloadable from the app header menu).
* [MAINTENANCE_AND_NEXT_STEPS.md](./MAINTENANCE_AND_NEXT_STEPS.md) & `public/GGC_SansPotholes_Maintenance_and_Operations_Guide.docx` — Post-deployment operations, Cloudflare/GitHub pipeline, privacy architecture, and testing guide.

---

## ⚠️ Current Limitations

* **Cloud Report Sync In Progress**: Supabase Auth and the Postgres/RLS schema migration (`supabase/migrations/20261030000000_schema_and_rls.sql`) are merged on `main`, while hazard reports, sensor clusters, and confirmations still persist locally in browser `localStorage` until the cloud report repository sync is integrated.
* **No Real Municipal CAD/311 API Integration**: Generates client-side PDF dockets, `mailto:` templates, and sanitized CSV exports rather than dispatching directly into live municipal CAD or 311 systems.
* **Sensor Field Calibration**: Physical `DeviceMotionEvent` accuracy and the 3.0G impact threshold depend on vehicle suspension, phone mount stability, and road surface conditions and require controlled on-road calibration.
* **Simulated Parking Data**: Parking occupancy and rush curves are simulated algorithmic models rather than live deck sensor feeds.

---

## 🧪 Testing Status

* **Automated Unit & Component Suite (`npm test -- --run`)**: **6 test files / 24 tests passing** with Vitest and React Testing Library (`App.test.tsx`, `Auth.test.tsx`, `Header.test.tsx`, `MyReportsView.test.tsx`, `ReportingAndPins.test.tsx`, `SettingsModal.test.tsx`).
* **Static Analysis & Type Checking**: `npm run lint` (`oxlint`) and `npm run build` (`tsc -b && vite build`) pass with 0 errors.
* **E2E Tooling Configured**: Playwright (`@playwright/test` and `playwright.config.ts`) is configured in `package.json` (`npm run test:e2e`).

---

## 🔄 Project Evolution, Decisions & Tradeoffs

Across five major iterations, the team deliberately narrowed scope from an overly broad prototype into a focused mobile-friendly pothole detection and civic reporting app:

1. **Iteration 1 — Combined Ideation Prototype:** Aggregated team ideas produced a feature-heavy civic dashboard and parking simulator with too wide a scope.
2. **Iteration 2 — Scope Narrowing:** Trimmed redundant dashboard clutter to focus squarely on core pothole detection, mapping, and reporting workflows.
3. **Iteration 3 — Motion/Shock Detection & Mobile-First UX:** Introduced accelerometer-based shock logging, Drive-Time route mapping, and streamlined mobile navigation.
4. **Iteration 4 — GGC SansPotholes Look, Feel & Brand:** Adopted the signature **GGC SansPotholes** identity (including Comic Sans accessibility typography, GGC green themes, and compact drawers/cards).
5. **Iteration 5 — Cloud Deployment & Auth Integration:** Shipped automated **Cloudflare Pages** production hosting (`sanspotholes.pages.dev`) and integrated **Supabase** authentication and Postgres/RLS schema foundations.

### Lessons Learned (What Went Right & What Went Wrong)
* **What Went Right:** Strong team collaboration, rapid ideation-to-deployment with Google Antigravity, turning Comic Sans into a memorable brand, shipping Cloudflare Pages + Supabase auth, and indexing 1,900+ team decisions with Discord **ProjectBot** so context was never lost.
* **What Went Wrong / Tradeoffs:** Early ideation produced too many features and dashboard overload; parking/traffic models remain synthetic; web-native motion sensors require HTTPS and lack native background service guarantees compared to a native mobile app; and GPS/map precision plus self-reported confirmation edge cases required extra hardening.

---

## 🤖 AI Design Iteration Case Study

During development, our team used AI assistants (Google Antigravity and Claude) for rapid prototyping and caught a critical driver-safety flaw early:

1. **Initial Mistake**: The first prototype opened an interactive popup modal on every bump while driving—an immediate distraction hazard at road speed.
2. **Flawed Correction Attempt**: Asking for background chimes/vibrations and a post-drive modal queue traded in-drive distraction for alert fatigue, battery drain, and forced morning review popups.
3. **Final Solution**: Eliminated all driving chimes/vibrations, added **3-hit proximity clustering (~115 ft)** with a **10-second cooldown** and serialized GPS lookups, labeled auto-detected hits as *"Possible Road Hazard"* with `SensorEvidence`, and moved optional review/editing into **My Reports**.

---

## 👥 Development Team & Key Contributions

Developed by the **Georgia Gwinnett College** Capstone Team (School of Science and Technology &bull; ITEC 4860 &bull; Advisor: **Dr. Tacksoo Im**):

| Team Member | Role & Core Focus | Key Git Commits / Deliverables |
| :--- | :--- | :--- |
| **Tina Ly** | **User Experience Engineer**<br>• Crowdsourced pothole detection & accessibility features<br>• Impact cooldown, GPS request serialization & `SensorEvidence`<br>• Metadata reporting, filtering & parking density simulator | `8543a77` fix(sensor): limit repeated impacts with GPS cooldown<br>`60f7b2f` Add impact cooldown logic for event recording<br>`fe13d7d` Enhance PotholeDetailDrawer with sensor evidence details<br>`2599ab6` Add SensorEvidence interface for pothole reports |
| **Hina Luna** | **User Interface Engineer & Cross-Platform Testing Lead**<br>• Drive co-pilot, motion/gyroscope shock detection & 3-hit confirmation<br>• "My Reports" inventory, in-place edit & compressed photo storage<br>• Admin role gating, mobile navigation, UUIDs & CSV sanitization | `21fc735` feat: silent 3x spot hit detection<br>`e1e8816` feat: MyReportsView edit/review modal<br>`0c1664e` fix: CSV formula injection security<br>`c2d2a8b` feat(auth): gate municipal dispatch and analytics behind admin login<br>`8498534` fix(ui): streamline mobile nav, green shades & internal scrolling |
| **Erick Vale** | **Security & Architecture Admin**<br>• Project documentation via Discord **ProjectBot** (1,900+ indexed messages)<br>• Civic repair workflow, OpenStreetMap tiles & dialog hook safety<br>• Role-based auth, OWASP security headers, testing framework & CI/CD | `4265e76` Make quickstart work on any machine<br>`12d4149` Use OpenStreetMap tiles (no API key needed)<br>`7de1c8c` Call dialog hooks unconditionally (22 lints to 0)<br>`7275829` framework: Add multi-phase reliability framework |
| **Peyton Holland** | **Project Manager & Antigravity Driver**<br>• Project foundation & Leaflet multi-agency routing engine<br>• Cloudflare Pages production deployment & operations docs<br>• Supabase cloud login integration & Postgres/RLS schema<br>• Capstone presentations & stakeholder deliverables | `ed0573d` Initial commit: Unified GGC & Gwinnett Hub<br>`0272a8c` / `6e2ab29` Cloudflare Pages deployment & Node 20 setup<br>`52265ad` / `57559a7` Post-deployment operations & maintenance guides<br>`0b72817` feat(auth): integrate Supabase cloud auth<br>`97c9991` docs: add final project presentation (V4) |

---

*Georgia Gwinnett College &bull; School of Science and Technology &bull; ITEC 4860 Software Development Capstone &bull; Dr. Tacksoo Im*

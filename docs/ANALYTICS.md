# Analytics (Behavior Block 2 & Vomiting/Intolerance Block 1)

Technical specification for `app/analytics_behavior.py`, `app/analytics_intolerance.py`, `app/analytics.py`, `app/report.py`, and `app/static/views/analytics.js`.

> **Disclaimer:** Statistical correlations and vomiting rates are decision aids for household tracking and veterinary discussions — not a medical diagnosis.

---

## Part A: Vomiting & Intolerance Analytics (Block 1)

### Endpoint & Query Model

All 5 vomiting & intolerance modules are computed in a single server call:

```http
GET /api/analytics/intolerance?kind=food&animal_id=1&days=30&hide_deleted=false&include_non_relevant=false&min_samples=5&fasting_threshold_hours=10&correlation_window_hours=12&tz=Europe/Berlin
```

| Parameter | Values / Default | Behavior |
|---|---|---|
| `kind` | `food` \| `snack` \| `drink` \| `all` (default: `food`) | Filters feedings (`400` on invalid value). When `kind=all`, drinks are excluded from food-vomit correlation so plain water does not pollute triggers. |
| `animal_id` | Optional integer (`cats.id`) | Filters to a single active animal (`404` if not found). |
| `cat_name` | Optional string | Filters by exact `cat_name` (supports historical/deleted animals when `animal_id` is omitted). |
| `days` | `1..3650` or `all` (default: `all`) | Filters Modules 1–4 to `[now - days, now]`. Module 5 (Rolling-Window Trend) always evaluates fixed 7/30/90-day windows on full history. |
| `hide_deleted` | `true` \| `false` (default: `false`) | Excludes historical entries of pets no longer in `cats` (mirrors `PREFS.hd`) when no single pet filter is active. |
| `include_non_relevant` | `true` \| `false` (default: `false`) | When `false`, Modules 1, 2, and 4 include only `vomit_types.relevant = 1` categories (exposed as a UI toggle in *Analytics → Analytics*). Module 3 (Fasting Detector) always evaluates `bile_grass`. |
| `min_samples` | `1..1000` (default: `5`) | Feedings below `min_samples` are flagged `low_sample: true` (*"Geringe Fallzahl"*) in Modules 1 and 4. |
| `fasting_threshold_hours` | `1..72` (default: `10.0`) | Minimum hours since the last primary meal (`kind = 'food'`) for flagging a `bile_grass` incident as fasting vomiting. |
| `correlation_window_hours` | `1..48` (default: `12.0`) | Maximum lookback window $\Delta t = t_{\text{vomit}} - t_{\text{feeding}}$ for feeding-to-vomit correlation. |
| `tz` | Optional IANA name or minute offset (`-720..840`) | Controls local wall-time boundaries and converts offset-aware ISO timestamps (`400` on invalid value). |

### Module Specifications (Block 1)

#### 1. Ingredient & Protein Trigger Analysis (`ingredients`)
- Normalizes `food_name` (lowercase, German umlaut/ß normalization `ä→ae`, `ö→oe`, `ü→ue`, `ß→ss`, punctuation stripped) and matches against an extensible canonical protein/ingredient dictionary (`INGREDIENT_DEFINITIONS`, optional `custom_synonyms`).
- Multi-protein names (e.g. `"Lachs & Huhn"`) count for **every** matched token. Unmapped/empty names are filtered and counted in `unmatched_feeding_count`.
- Deduplicates correlated vomiting events per `(vomit_id, token)` within `0..correlation_window_hours`.
- Computes `feeding_count`, `vomit_count`, `vomit_rate_pct = vomit_count / feeding_count * 100`, household `baseline_rate_pct`, `lift = vomit_rate_pct / baseline_rate_pct`, 95% Wilson lower bound (`wilson_lower_pct`), and `low_sample = feeding_count < min_samples`.

#### 2. Latency Distribution (`latency`)
- For each evaluated vomiting event, finds the **most recent** preceding correlated feeding (smallest $\Delta t \ge 0$ within `0..correlation_window_hours`, matching `cat_name` or `Unbekannt`/`Unknown`).
- Groups deltas into configurable buckets (default):
  - `0_1h` (`0.0 <= Δt <= 1.0 h`): gulping / too cold / acute overload
  - `1_4h` (`1.0 < Δt <= 4.0 h`): stomach irritation / intolerance
  - `4_12h` (`4.0 < Δt <= 12.0 h`): delayed reaction
- Reports per-bucket `count` and `share_pct`, `median_hours`, `avg_hours`, `dominant_bucket`, `excluded_non_relevant_count`, and `negative_delta_count` (data-quality counter for negative timestamp deltas within `-1 h <= Δt < 0` with no prior feeding; never included in buckets).

#### 3. Fasting Vomiting Detector (`fasting`)
- Evaluates vomiting events of type `bile_grass` (configurable via `fasting_keys`), independent of `include_non_relevant`.
- Computes $\Delta t_{\text{last}}$ against the most recent prior **primary meal** (`kind = 'food'`, full history) for the matching pet.
- Events with no prior meal are explicitly recorded as `status: "no_prior_feeding"` (`hours_since_last_feeding: null`) and never misclassified as fasting.
- Events with $\Delta t_{\text{last}} \ge \text{fasting\_threshold\_hours}$ (default `10 h`) increment `fasting_count`; reports `fasting_share_pct`, `avg_gap_hours`, `median_gap_hours`, `typical_hours`, `typical_weekdays`, `typical_slots`, and raises `alert: true` + `hint` when `fasting_count >= 2` and evaluated share `>= 40%`.

#### 4. Relative Risk / Normalized Vomiting Rate (`relative_risk`)
- Computes normalized rates per variety (`by_food`) and per manufacturer (`by_brand`), guarded against division by zero (`null` rates when `feeding_count == 0`):
  - `rate_per_feeding = vomit_count / feeding_count`
  - `rate_per_10_feedings = (vomit_count / feeding_count) * 10`
  - `rate_pct = (vomit_count / feeding_count) * 100`
  - `wilson_lower_pct`: 95% confidence Wilson lower bound (`z = 1.96`), preventing `1/1 = 100%` from being mistaken for a confirmed trigger.
  - `low_sample = feeding_count < min_samples` (`reliability: "low_sample" | "sufficient"`).
- Displayed as its own collapsible card in *Analytics → Analytics*, separate from the client-side *Intolerance Radar* raw-count card.

#### 5. Rolling-Window Trend / Vet Early-Warning System (`rolling_trends`)
- Evaluates per pet (`per_pet`) and household (`overall`) on full history anchored at local `now` across fixed **7-day**, **30-day**, and **90-day** windows (normalized to both per-7d and per-30d rates).
- Exposes both `relevant` (food-relevant) and `all` (all vomiting types) sub-objects; top-level active fields follow `include_non_relevant`.
- Classifies against the pet's own 90-day baseline (`ratio_7d_vs_90d` / `ratio_30d_vs_90d`):
  - `spike`: (`count_7d >= 2` and `ratio >= 2.0`) or (`count_30d >= 3` and `ratio >= 2.0`)
  - `elevated`: (`count_7d >= 2` and `ratio >= 1.4`) or (`count_30d >= 2` and `ratio >= 1.4`)
  - `normal`: `count_90d >= 2` below thresholds, or `count_90d == 0` with feeding history
  - `insufficient_data`: empty history or single isolated event (`count_90d == 1`)

### Vet Report Export Integration (`app/report.py` & `app/static/local/report.js`)
- Whenever `vomit` is included in `/api/export/report` or `/api/export/report.pdf` (both `split` and `mixed` modes, DE and EN, server and local Android mode), users can select which of the 5 modules to include (`analyses=trend,latency,fasting,ingredients,risk`, default: all enabled) directly in the report builder UI. Each selected module is rendered with a concise 1–2 line explanation (`.intol-help`) plus the medical disclaimer.
- Additionally, `GET /api/export/vet-summary` and `/api/export/vet-summary.pdf` generate a dedicated **1-page A4 vet briefing per pet** (30/90 days) combining weight delta, active meds/vaccines, Top-3 suspects with `n` & confidence label, 7/30/90-day vomiting/stool frequencies, `hours_since_last_stool`, red-flag alerts, and context events (including read-only vaccinations & treatments). *(Note: porting the 1-page summary & red-flag engine to `app/static/local/report.js` for local-only Android mode is tracked as a clean follow-up.)*

---

## Part C: Data Quality, Confidence Traffic Light & Red-Flag Engine (`app/analytics_quality.py`)

### 1. Confidence Traffic Light (`compute_confidence`)
- `low` (`niedrig`): `n < 5` or unassigned (`Unbekannt`)
- `medium` (`mittel`): `5 <= n < 15`
- `high` (`hoch`): `n >= 15`
- Returned on every item in `ingredients.items`, `relative_risk.by_food`, and `relative_risk.by_brand` (alongside backwards-compatible `low_sample` and `reliability`), plus as `data_quality.overall_confidence`.

### 2. Data-Quality Flags (`compute_data_quality`)
Tracks `unknown_cat_share_pct` (vomit/finding entries without animal assignment), `invalid_timestamp_count`, and `negative_latency_deltas` (vomiting logged before a meal within the lookahead check).

### 3. Deterministic Red-Flag Rules (`GET /api/analytics/health-signals`)
Non-diagnostic, individually unit-tested rules that transparently cite their triggering entry:
1. **Blood / Foreign Body (7-day window):** `vomits.has_blood == 1`, `vomits.has_foreign_body == 1`, or `findings` (`kind = 'stool'`) with `blood` in `details`.
2. **Frequent Vomiting (`≥ 3` in 24 h, configurable):** Evaluates **all** vomiting categories for a pet within 24 hours.
3. **Food Refusal (`> 24 h`, configurable):** Triggers if no `food`/`snack` entry with `rating > 1` occurred within 24 h, guarded by a 7-day activity check (at least 1 feeding in the last 7 days) to avoid false alarms.
4. **No Logged Stool (`> 48 h`, configurable):** Computed via `hours_since_last_stool` on `findings` (`kind = 'stool'`); triggers **only** if stool logging is active for that pet (`≥ 2` stool entries in the last 14 days).

---

## Part B: Behavior & Acceptance Analytics (Block 2)

## Endpoint & Query Model

All 6 analytics modules are computed in a single server call:

```http
GET /api/analytics/behavior?kind=food&animal_id=1&days=30&hide_deleted=false&overdue_days=14&tz=Europe/Berlin
```

| Parameter | Values / Default | Behavior |
|---|---|---|
| `kind` | `food` \| `snack` \| `drink` \| `all` (default: `food`) | Filters feedings and catalog coverage (`400` on invalid value). |
| `animal_id` | Optional integer (`cats.id`) | Filters to a single active animal (`404` if not found). Forces single-pet mode for Harmony Score. |
| `days` | `1..3650` or `all` (default: `all`) | Filters the analysis window `[now - days, now]` for Heatmap, Fatigue, Harmony, Brands, and Rotation usage, and sets the Trend comparison window length (when `all`, Trend defaults to 30 days). |
| `hide_deleted` | `true` \| `false` (default: `false`) | When `true` (and `animal_id` omitted), excludes historical entries of pets no longer in `cats` (mirrors `PREFS.hd`). |
| `overdue_days` | `1..3650` (default: `14`) | Threshold in days for listing overdue varieties in Rotation Compliance. |
| `tz` | Optional IANA name (e.g. `Europe/Berlin`) or integer minute offset (`-720..840`) | Controls local "now" boundaries and converts offset-aware ISO timestamps into local wall time (`400` on invalid value). Stored naive local timestamps (`YYYY-MM-DDTHH:MM`) are evaluated directly as local wall time. |

## Rating Scale Normalization (2–7 Levels)

Because MeowMetrics supports configurable 2 to 7 rating levels (`rating_levels`), all calculations normalize raw integer scores against the active scale (`min_score = MIN(score)`, `max_score = MAX(score)`, `span = max(1, max_score - min_score)`):

$$\text{norm}(r) = \operatorname{clamp}\left(\frac{r - \text{min\_score}}{\text{span}},\; 0.0,\; 1.0\right)$$

- **Refusal definition:** `rating <= min_score` (the lowest configured level, normally `1`).
- **Response payload** includes `scale: {min_score, max_score, span, levels[]}` plus both normalized (`*_norm` in `[0, 1]`) and current-scale (`*_score`) averages.

## 12-Hour Vomiting Correlation

Food-relevant vomiting categories (`vomit_types.relevant = 1`) are correlated with non-drink feedings (`kind != 'drink'`) where `0 <= (vomit_dt - feeding_dt) <= 12 hours` and either `vomit.cat_name == feeding.cat_name` or `vomit.cat_name IN ('Unbekannt', 'Unknown')`.

---

## Module Specifications

### 1. Time-of-Day & Weekday Heatmap (`heatmap`)
- **Grid:** 7 weekdays (`0 = Mon` .. `6 = Sun`) × 4 time blocks:
  - `night`: `00:00–05:59`
  - `morning`: `06:00–11:59`
  - `afternoon`: `12:00–17:59`
  - `evening`: `18:00–23:59`
- **Cell fields:** `weekday`, `slot`, `count`, `avg_norm`, `avg_score`, `refusal_rate`, `low_sample`.
- **Sample thresholds:** `count == 0` emits `null` metrics (`low_sample: false`); `0 < count < 3` sets `low_sample: true` (rendered with dashed border and dot indicator in the UI).

### 2. Fatigue / Variety Streak Score (`fatigue`)
- Groups feedings within the window by `(cat_name, kind)` and sorts chronologically by `(timestamp, id)`.
- Assigns consecutive repetition streaks (`1`, `2`, `3`, `4+`) per variety `(manufacturer_name, food_name)` and separately per brand (`fatigue.by_brand`).
- **Delta:** Compares fresh servings (`streak == 1`) against repeated servings (`streak >= 2`, plus optional `streak >= 3`):
  - `fatigue_delta = avg_score(streak >= 2) - avg_score(streak == 1)` (negative = acceptance drops on repeats).
  - `fatigue_delta_norm = avg_norm(streak >= 2) - avg_norm(streak == 1)`.
- **Edge case:** If `count(streak == 1) < 3` or `count(streak >= 2) < 3`, sets `insufficient_data: true` and `fatigue_delta: null`.

### 3. Group Harmony Score (`harmony`, embedded in `food_ranking`)
Evaluated per meal round (`batch_id`, falling back to `single_<id>`). Let $n_1 \dots n_k \in [0, 1]$ be the normalized ratings of the $k$ participating pets in a round, $\text{spread} = \max(n_i) - \min(n_i)$, and $\text{refusal\_ratio} = \frac{\text{refusals}}{k}$:

- **Single-pet round ($k = 1$):**
  $$\text{harmony} = \operatorname{round}(100 \cdot \bar{n},\; 1), \quad \text{single\_pet} = \text{true}$$
- **Multi-pet round ($k \ge 2$):**
  $$\text{harmony} = \operatorname{round}\left(100 \cdot \operatorname{clamp}\big(0.55\,\bar{n} + 0.30\,\min(n_i) + 0.15\,(1 - \text{spread}) - 0.35\,\text{refusal\_ratio},\; 0,\; 1\big),\; 1\right)$$
  *Example (5-level scale):* Ratings `5, 5, 1` ($\bar{n}=0.667, \min=0, \text{spread}=1, \text{refusal\_ratio}=0.333$) score **25.0**, whereas consensus ratings `4, 4, 4` score **78.8**.
- Per-variety ranking aggregates batch harmonies, `min_rating`, `spread`, `refusal_count`, `refusal_rate`, `participant_count`, `vomit_hits`, and `trend`, allowing the UI to toggle sorting between **Avg Score** and **Harmony Score**.

### 4. Manufacturer & Brand Benchmark (`brands`)
- Groups window feedings by `manufacturer_name`.
- Reports `food_count` (fed varieties), `catalog_food_count`, `feeding_count`, `avg_norm`, `avg_score`, population `std_dev` (normalized) and `std_dev_score`, `refusal_rate`, and 12h `vomit_hits`.
- **Consistency classification:** `insufficient` (`feeding_count < 3`), `high` (`std_dev <= 0.15`), `medium` (`std_dev <= 0.30`), `low` (`std_dev > 0.30`).

### 5. Taste Trend (`trends`, embedded in `food_ranking[].trend`)
- Let $W = \text{days}$ (or `30` when `days=all`). Compares current period `[now - W, now]` against immediately preceding period `[now - 2W, now - W)` using full feeding history.
- **Classification (`min_n = 3`, tolerance `±0.075` normalized ≈ `±0.15` on a 3-level scale):**
  - `current_count >= 1` and `previous_count == 0` -> `direction: "new"`, `symbol: null`, `insufficient_data: true`
  - `current_count < 3` or `previous_count < 3` -> `direction: "insufficient_data"`, `symbol: null`, `insufficient_data: true`
  - `delta_norm >= +0.075` -> `direction: "up"`, `symbol: "↑"`
  - `delta_norm <= -0.075` -> `direction: "down"`, `symbol: "↓"`
  - Otherwise -> `direction: "stable"`, `symbol: "→"`

### 6. Rotation Compliance & Variety Index (`rotation`)
- **Catalog coverage:** `coverage_ratio = catalog_foods_used / total_catalog_foods` (or `null` when catalog is empty).
- **Variety / Monotony Index (0–100):** Based on the Herfindahl-Hirschman Index $\text{HHI} = \sum p_i^2$ of variety shares in the window:
  $$\text{variety\_index} = \operatorname{round}((1 - \text{HHI}) \cdot 100,\; 1)$$
  `0.0` indicates only a single variety was fed; higher scores indicate balanced rotation (`null` if 0 feedings).
- **Overdue varieties (`overdue_foods`):** Evaluated across **all** historical feedings (regardless of `days` window) where `days_since_last_fed >= overdue_days`. Sorted with zero-vomit, in-catalog, high-rated, longest-overdue varieties first.

---

## Collapsible UI, Offline PWA Caching & Local Mode

- **Collapsible Cards (Default Collapsed):** Every analytics card under *History → Analytics → Analytics* (all 5 Block-1 cards, all 6 Block-2 cards, Acceptance Matrix, and Intolerance Radar) is individually collapsible via a keyboard-accessible header toggle (`button.an-coll-tog`, `aria-expanded`, `aria-controls`) styled with the app's Dark/Light CSS tokens and accompanied by compact header summary pills. All cards default to **collapsed** on load, with an *Expand all / Collapse all* toggle in the section header.
- **Per-User Feature Toggles (*More → Features* & Onboarding Wizard):** Every individual analytics module (`an_intol_trend`, `an_intol_risk`, `an_intol_ingredients`, `an_intol_latency`, `an_intol_fasting`, `an_ranking`, `an_heatmap`, `an_fatigue`, `an_brands`, `an_rotation`, `an_matrix`, `an_radar`) can be enabled or disabled per user in both *More → Features* and the first-run wizard. All feature categories are collapsible (default collapsed), and every multi-item category provides a header master switch labeled *"Alles an"* / *"All on"* (automatically switching off with label *"Individuell"* / *"Custom"* whenever a partial selection is active).
- **Non-Relevant Vomiting Toggle:** When vomiting tracking is enabled in server mode, a filter toggle (*"Auch nicht-futterrelevante Spuck-Typen einbeziehen"*) controls `include_non_relevant` directly from the UI (default `false`).
- **IndexedDB Snapshot Cache (`views/analytics.js`):** Successful responses from both `/api/analytics/behavior` (`an:<filterKey>`) and `/api/analytics/intolerance` (`an:int:<filterKey>`) are cached in IndexedDB (`kv` store) with `generated_at` and `cachedAt`. Offline views render cached snapshots with an **`Offline-Stand (vom …)`** status banner; uncached filter combinations display a non-crashing notice; reconnect or data mutations trigger automatic refresh (`anInvalidate` / `anReconnect`).
- **Accessible `i` Info Popups:** Every analytics card (Block 1, Block 2, Matrix, Radar, Variety Detail) includes a circular `i` button (`data-a="aninfo"`) opening a localized DE/EN explanation dialog (`showInfo` in `views/common.js`), including formulas and the non-diagnostic disclaimer.
- **Cross-View Integrations:**
  - **Feeding Sheet (`views/sheet.js`):** Collapsible (default closed) **Rotation Impulse** box listing up to 3 overdue, tolerated, in-catalog varieties; updates `#feed-rot-box` in place without disturbing sheet animations or input focus, and pre-selects manufacturer + variety on tap.
  - **Catalog (`views/more.js`):** Read-only manufacturer summary bar (`Ø`, refusal %, rating count) sourced from the cached brand benchmark plus a jump button that navigates to `#an-brands` and expands the Brand Benchmark card automatically.
- **Android Local Mode (`BACKEND.local`):** Server-only analytics (Block 1 and Block 2) display a clear server-required notice with a link to `https://github.com/GrosserLacher/MeowMetrics` while keeping local basic analytics (variety ranking, acceptance matrix, intolerance radar, variety detail view) and the vet HTML report intolerance summary functional.

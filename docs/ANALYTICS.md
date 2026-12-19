# Behavior & Acceptance Analytics (Block 2)

Technical specification for `app/analytics_behavior.py`, `app/analytics.py`, and `app/static/views/analytics.js`.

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

## Offline PWA Caching, UI Integration & Local Mode

- **IndexedDB snapshot cache (`views/analytics.js`):** Each successful response is cached in IndexedDB (`kv` store) under key `an:<kind>|<animalId>|<days>|<hideDeleted>` with `generated_at` and `cachedAt`. When offline, cached filter views render normally with an **`Offline-Stand (vom …)`** status banner; uncached filter combinations display a non-crashing info notice. On `online` reconnect or after new data saves (`anInvalidate` / `anReconnect`), live data is refreshed automatically.
- **Accessible `i` Info Popups:** Every analytics card includes a circular `i` button (`data-a="aninfo"`) opening a localized DE/EN explanation dialog (`showInfo` in `views/common.js`), including the Harmony Score formula.
- **Cross-view integrations:**
  - **Feeding Sheet (`views/sheet.js`):** Collapsible (default closed) **Rotation Impulse** box listing up to 3 overdue, tolerated, in-catalog varieties; updates `#feed-rot-box` in place without disturbing sheet animations or input focus, and pre-selects manufacturer + variety on tap.
  - **Catalog (`views/more.js`):** Read-only manufacturer summary bar (`Ø`, refusal %, rating count) sourced from the cached brand benchmark plus a jump button to `#an-brands` in Analytics.
- **Android Local Mode (`BACKEND.local`):** Server-only design avoids duplicating analytics formulas across Python and JS. Local mode displays a clear server-required notice with a link to `https://github.com/GrosserLacher/MeowMetrics` while keeping local basic analytics (variety ranking, acceptance matrix, intolerance radar, variety detail view) functional.

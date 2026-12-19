# Pantry Inventory Management

Technical reference for `app/inventory.py`, `app/static/views/inventory.js`, and the local-mode parity mirror in `app/static/local/localapi.js`.

## Core Design Principles

1. **Exact Decimal Arithmetic (Integer Hundredths):**
   All stock levels, minimum thresholds, and portions are measured in single pouches/packs (`Stk.` / `pcs`) and stored internally as scaled integers (`× 100`, suffix `_h`). Examples: `0.25` -> `25`, `0.5` -> `50`, `0.75` -> `75`, `1.0` -> `100`. Parsing uses `decimal.Decimal` (`ROUND_HALF_UP`) on the server (`to_hundredths` / `to_signed_hundredths`) and string-based hundredths parsing (`parseDecH`) on the client, eliminating floating-point drift (e.g., `1.0 - 0.1 - 0.1 - 0.1 == 0.7` exactly).
2. **Hard Floor at Zero (Never Blocks Feeding):**
   `foods.stock_h` can never drop below `0`. If a feeding requests more stock than available, stock is capped at `0`, `inventory_deducted_h` records the actual deducted amount, `inventory_requested_h` records the requested amount, and the API flags `capped: true` so the UI informs the user without blocking the meal entry.
3. **Independent Household Category Toggles:**
   Stored in `settings` (`inventory_enabled_food`, `inventory_enabled_snacks`, both default `'0'` / off). Drinks are never inventory-tracked. Disabling a category hides inventory UI and stops new deductions without deleting existing stock or movement history.

## 3-Level Default Portion Inheritance

Each feeding round determines the default portion per pet by walking three levels:

1. **Variety (`foods.default_amount_h`):** If non-null, overrides manufacturer and global defaults (`source: "food"`).
2. **Manufacturer (`manufacturers.default_amount_h`):** If non-null, overrides global default (`source: "manufacturer"`).
3. **Category Global Default (`settings`):** Separate keys `inventory_default_amount_food_h` and `inventory_default_amount_snacks_h` (fallback `inventory_default_amount_h`, default `100` = `1.00 pcs`, `source: "global"`).

During feeding, users may leave any pet's portion blank (uses effective default) or enter individual per-pet amounts (`cat_portions: {cat_name: float | null}`).

## Atomic Feeding Lifecycle

All stock mutations execute inside the same SQLite transaction as the feeding write in `app/main.py`:

- **Create (`POST /api/feedings`):** When tracking is active for `kind`, deducts total requested portion (capped at `stock_h`), records `portion_per_pet_h`, `inventory_requested_h`, `inventory_deducted_h`, `inventory_tracked = 1` on each row in `feedings`, and inserts a `feeding` entry into `inventory_movements`.
- **Edit (`PUT /api/feedings/batch/{batch_id}`):**
  - For tracked batches, reverses the old `inventory_deducted_h` (never inflating stock on older `inventory_tracked = 0` batches unless explicitly opted in), applies the new deduction (even if the variety changed), and logs corresponding `reversal` / `feeding` movement rows.
- **Delete (`DELETE /api/feedings/batch/{batch_id}`):**
  - If `inventory_tracked = 1`, credits back `inventory_deducted_h` (the actual deducted amount, not the uncapped request) and logs a `reversal` movement. Untracked legacy feedings never alter stock on delete.

## Batch Purchase Booking & Dynamic Shopping List

- **Batch Purchases (`POST /api/inventory/purchases`):** Accepts `{items: [{food_id, quantity}], note?}`, adds each positive quantity atomically to `foods.stock_h`, updates `inventory_updated_at`, and appends `purchase` entries to `inventory_movements`.
- **Manual Adjustments (`PATCH /api/inventory/{food_id}`):** Supports either absolute target (`stock`) or signed relative change (`stock_delta`, clamped at `0`), logged as `adjustment`.
- **Dynamic Shopping List (`GET /api/inventory/shopping-list`):** Pure query — no manual checklist state. Lists all tracked items where `min_stock_h IS NOT NULL` and `stock_h <= min_stock_h`, sorted empty items (`stock_h == 0`) first.
- **Today Banner (`GET /api/inventory/alerts/summary`):** Displays a compact low/empty stock card on the Today dashboard with direct navigation to the shopping list (`/#inventory-shopping`).

## Stock Alert Trigger Matrix

Stock alerts fire via `push.send_inventory_alert` (Web Push) and Android local notifications only on downward threshold transitions for enabled categories with `min_stock_h IS NOT NULL`:

| Before | After | Min Stock | Alert Triggered? |
|---:|---:|---:|:---:|
| `> min` | `<= min` | set | Yes (crossed threshold) |
| `<= min` (`> 0`) | lower (`>= 0`) | set | Yes (further drop or hit empty) |
| `0` | `0` | set | No (prevents repeat spam when already empty) |
| any | `>= before` | set | No (stock increased or unchanged) |
| any | any | `NULL` | No (item not monitored) |

## Database Columns & Audit Table

- `manufacturers`: `default_amount_h INTEGER`
- `foods`: `stock_h INTEGER NOT NULL DEFAULT 0`, `min_stock_h INTEGER`, `default_amount_h INTEGER`, `inventory_updated_at TEXT`
- `feedings`: `portion_per_pet_h INTEGER`, `inventory_requested_h INTEGER NOT NULL DEFAULT 0`, `inventory_deducted_h INTEGER NOT NULL DEFAULT 0`, `inventory_tracked INTEGER NOT NULL DEFAULT 0`
- `inventory_movements`: Audit log preserving `manufacturer_name`, `food_name`, `kind`, `movement_type` (`purchase`, `feeding`, `reversal`, `adjustment`), `delta_requested_h`, `delta_actual_h`, `stock_before_h`, `stock_after_h`, `feeding_batch_id`, `note`, `created_at`, `created_by`, `created_by_name`. Intentionally has no `ON DELETE CASCADE` on `food_id` so deleting a catalog variety never wipes historical stock movements.

All inventory tables, columns, and settings keys are registered in `app/sync.py` (`REGISTRY`) and mirrored in `app/static/local/localapi.js`.

# Spec: Base list with saved views

- **Status:** Approved by the owner 2026-12-24
- **Slice / Roadmap Ref:** Cross-cutting, after the gap fixes and before Slice 2 adds more lists
- **Branch:** `feature/base-list`
- **Related ADRs:** 0007, 0008, 0011; new ADR-0015 when phase 1 starts
- **Companion:** [inventory-gap-fixes.md](inventory-gap-fixes.md)

---

## 1. Goal
One reusable table that every list in the platform, present and future, is built on. Each user can set page size, build filters, shape columns, and save and tag views, private or shared, as in Jira. Lists stay correct and fast after years of data.

## 2. What is there today

| List | Paging | Search / filter / sort | Problem at scale |
|---|---|---|---|
| Ingredients | Server | Server, kept in the URL | Best base to start from |
| Categories, Brands | Server | Server | |
| Stock | First 200 | Status filter and alert counts computed in the browser | Rows missing, counts wrong |
| Receipts, Waste | Previous/next | None | |
| Counts | First page only | None | Older counts unreachable |
| History, Lots, Packages (dialogs) | First 50 to 200 | None | Older rows unreachable |
| Customers, Orders, Tables, Reports, Dashboard, POS | Preview data | | Built on the base when their backend exists |

## 3. One base, shared by every table (DRY)

| Layer | Base | Each list only declares |
|---|---|---|
| Table UI | `<DataList>`: header, rows, mobile cards, loading/empty/error, pagination | Columns and row actions |
| State | `useListState`: URL ⇄ search, filters, sort, page, size, columns | Defaults |
| Saved views | `<ViewBar>` | A list key |
| API | `BaseListMixin`: pagination, allow-listed filters, search, stable ordering | Filter fields and operators, searchable and sortable columns |
| Record select | `<EntityPicker>` with the "+" slot | Endpoint and permission |

Features are switches, because lists differ:
- **Full list:** search, filters, saved views, column chooser, sort, pagination.
- **Dialog list** (history, lots, packages): sort and pagination; search or one quick filter where useful.
- **Entry grid** (purchase lines, count sheet): shares table markup and styles only. It is a form, so it is not paged.

A test fails if a new real-data screen renders a bare `<table>` outside the base.
The same rule applies to other repeated code this work touches. A project-wide cleanup is a separate, later task.

## 4. Filters and saved views (Jira's basic model, all recommendations)

- **Filter bar:** add by field, choose an operator suited to the type, shown as removable chips.
  Text: contains, equals, is empty. Choice or record: is any of, is none of. Number: equals, range. Date: range and presets (today, this week, this month, last 30 days). Yes/no.
- Filters combine with AND; several values of one field with OR.
- **Columns:** show, hide, reorder. **Sort:** up to 3 columns.
- **Pagination:** first, previous, numbers, next, last; total; page size 25 / 50 / 100 / 200.
- **Saved views:** save, save as, rename, update, delete, set as my default, reset, unsaved-changes mark.
- **Tags:** free-form labels on a view; filter the view picker by tag and by name.
- **Favourites:** star a view to pin it.
- **Visibility:** private, shared with chosen roles, or everyone.
- The URL holds the current state; an explicit URL wins over the default view.
- Not included: JQL, grouping, bulk actions, export.

### Permissions (ADR-0007)

| Action | Who |
|---|---|
| Create and manage own private views | Any signed-in user with access to that list |
| Share with roles or everyone | `views.publish_view`; by default Administrador and both Gerente roles |
| Clean up other users' views (archive, delete, reassign) | SuperAdmin only (Django superuser). Private views: metadata only, never opened or edited |

A shared view shares **settings, never data**: rows still depend on the reader's own permissions. A view that filters a column the reader may not see (cost, for example) drops that filter and says so.

Nobody sees or applies someone else's private view.

### Cleaning up unused views
- Limit: 20 private views per user per list. Only an explicit "Save" creates one.
- "Active days" are days the owner used the app, so the off-season does not count.

| Stage | When | Effect |
|---|---|---|
| Warning | Not opened in the owner's last 60 active days | Owner sees "will be archived" with "Keep" |
| Archived | 14 more active days | Hidden; owner can restore |
| Deleted | 12 months after archiving | Removed |

- Favourites and default views are exempt. A deactivated user's private views are archived at once.
- Shared views are never removed automatically; long-unused ones are flagged to the owner and the SuperAdmin.
- SuperAdmin screen: owner, name, list, last used, status; archive, delete, reassign.
- Limits are settings. A daily management command does the work (phase 3).

`SavedView`: owner, list key, name, visibility, roles, tags, definition (filters, sort, columns, page size). Favourites and defaults are per user. The definition is validated against the list's allow-list and size-limited.

## 5. Search: substring, indexed

**Decision: PostgreSQL trigram indexes (`pg_trgm`), ignoring case and accents.** It is the substring match the owner asked for, so no alternative engine is needed.

Measured on the development PostgreSQL 18.7, 500,000 throwaway rows, rolled back afterwards:

| Query | Time |
|---|---|
| Rare 5-character substring, no index | 727 ms |
| Same, trigram index | 0.2 ms |
| Common word, "jalapeno" matching "jalapeño" | 0.8 ms |
| 2 characters | 896 ms |

The index was 20 MB against a 31 MB table. Trigram indexes cost a little more on insert, which does not matter at this shop's volume.

### PostgreSQL trigram index against Elasticsearch

| | `pg_trgm` GIN index | Elasticsearch (`elasticsearch` Python client) |
|---|---|---|
| What runs | Nothing new, it is inside PostgreSQL | A separate Java server; the Python package is only its client |
| Memory | About 20 MB of index per 500,000 names (measured) | Typically 2 to 4 GB for the server (general guidance, not measured) |
| Substring match | Native | Not its default; needs n-gram or wildcard setup |
| Freshness | Same transaction as the data | Must be synced; can lag or drift |
| Permissions and filters | Same query | Duplicated in the search index |
| Backups and upgrades | Already covered | A second system to run and restore |
| Better at | Exact substring over short fields | Relevance ranking, typo tolerance, long-document search |

**Chosen: `pg_trgm` GIN.** Elasticsearch would outgrow the single small instance of ADR-0006 and add the always-on service ADR-0004 avoids, for features these lists do not use. GIN rather than GiST because lists are read far more than written. Revisit only if ranked, typo-tolerant search over long text is needed.

Rules:
1. Search starts at **3 characters**. Two cannot use the index. Short codes are found with the exact-match filter.
2. Each searchable column gets a GIN index over `lower(unaccent(column))`, with an immutable SQL wrapper and a matching Django lookup. Plain `icontains` would not use it.
3. Keystrokes are debounced (existing `SearchInput`).
4. Searching across related names (waste by ingredient) joins to the indexed column.

## 6. Built to last: indexing and volume

| Concern | Rule |
|---|---|
| Filter and sort columns | B-tree per column used; composite for common pairs, ending in the primary key |
| Status subsets | Partial indexes (open counts, non-void receipts) |
| Proof | Seeded-volume tests check `EXPLAIN` for index use and a time budget |
| New indexes on live data | `AddIndexConcurrently`, so tables are not locked |
| Totals | Exact up to 10,000 matches, then "10,000+" (2 ms against 34 ms at 500,000 rows) |
| Deep pages | Offset paging costs more the deeper it goes (55 ms at row 400,000). The movement history and other ever-growing logs use cursor paging (0.07 ms): next and previous, no page numbers |
| Stock balance | Still summed from movements. Volume tests set a budget; if it is exceeded, a cached balance needs its own decision |
| Watching it | `pg_stat_statements` and slow-query logging, reviewed periodically |

## 7. Phases

| Phase | Content | Done when |
|---|---|---|
| 1 | Base API and table, URL state, paging, sort, indexed search. Pilot: Stock, with server-side status and alert summary | Correct with 10,000 ingredients |
| 2 | Filter bar and column chooser. Stock and Ingredients | Every filter type works |
| 3 | Saved views: tags, favourites, sharing, permissions | Views work for two roles on two devices |
| 4 | Categories, Brands, Receipts, Waste, Counts, dialog lists, in that order | No hand-built table on real data |
| 5 | `<EntityPicker>` in every record select | No select depends on a first page |

### Estimated time
Claude's own working time, not counting the owner's review. Phase 1 took about
20 minutes; the rest are rough estimates from it.

| Phase | Estimate | Owner stop |
|---|---|---|
| 1 | done | Approved 2026-12-24 |
| 2 | done | |
| 3 | 60 min | Approve on the running app |
| 4 | 45 min | |
| 5 | 20 min | |

Total remaining: about 2 hours.

Each phase keeps the app working: one list moves at a time, its existing tests must still pass, and the old code goes only after the new one is verified. The owner approves on the running app after phases 1 and 3.

## 8. Acceptance

| ID | Scenario | Verification |
|---|---|---|
| B-01 | With 10,000 ingredients and 500,000 movements, every row is reachable; list and search responses under 500 ms locally | Django test, seeded |
| B-02 | A filtered, sorted URL reopens identically | Vitest |
| B-03 | A default view applies on the next visit; an explicit URL wins | Vitest |
| B-04 | A private view can be opened only by its owner; the SuperAdmin sees metadata only | Django test |
| B-09 | Stale private views are warned, archived and deleted on schedule; exempt ones are not | Django test with fixed dates |
| B-05 | A field or operator outside the allow-list is rejected | Django test |
| B-06 | A shared view never reveals a column the reader may not see | Django test |
| B-07 | "jal", "jalapeno" and "PEÑO" all find "Jalapeño" using the index | Django test with `EXPLAIN` |
| B-08 | Desktop, tablet, mobile, light and dark, `es` and `en`: no overflow, 44 px targets, no console errors | Browser walkthrough |

## 9. Decisions (2026-12-24)
1. Unused views are cleaned up automatically; the SuperAdmin handles exceptions.
2. Search needs at least 3 characters.
3. Search uses `pg_trgm` GIN indexes, not Elasticsearch.

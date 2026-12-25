# ADR-0015: One base for every list

- **Status:** Accepted (spec approved 2026-12-24)
- **Spec:** [base-list.md](../specs/base-list.md)

## Context
Each screen built its own table. Stock loaded the first 200 rows and filtered
and counted them in the browser, so past 200 ingredients rows went missing.

## Decision
- One table (`DataList`), one URL state shape (`lib/listState.ts`) and one API
  mixin (`BaseListMixin`). A list declares its columns, filters and sort fields.
- Filtering, searching, sorting and paging happen on the server, with the
  primary key breaking ties.
- A filter is one string, `field:operator:value`, repeated as `?filter=`. The
  page URL and the API use the same one, and saved views will store it. Each
  view lists what may be filtered (`filter_fields`); anything else is a 400.
- Substring search uses PostgreSQL `pg_trgm` GIN indexes over
  `lower(f_unaccent(column))` (`__fold` lookup), from 3 characters. No
  Elasticsearch: see the spec, section 5.

## Consequences
- Lists move to the base one at a time; the others keep their own tables until
  their phase.
- Balances are still summed from movements. At 10,000 ingredients and 500,000
  movements the unfiltered Stock page took 0.53 to 0.59 s in the test database,
  over the 0.5 s target. A cached balance needs its own decision.

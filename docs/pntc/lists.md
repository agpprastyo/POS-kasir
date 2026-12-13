# PNTC: List pages (web)

Covers #332: list routes (`activity-logs`, `customers`, `users`, `product`) refetch in place with `useQuery` + `placeholderData: keepPreviousData`; the loader only awaits the first entry. While refetching the list area is dimmed with `aria-busy`. Automated in `web/tests/e2e/list-refetch.spec.ts`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| LIST-P01 | Positive | Page change refetches in place | As `admin`, open `/id/activity-logs?page=1&limit=20`, click Selanjutnya while the `page=2` request is held | Header and filter inputs stay the same DOM nodes; old rows stay visible, list area has `aria-busy="true"` and is dimmed; after the response new rows show and `aria-busy` goes away |
| LIST-P02 | Positive | Search keeps header and filter | On `/id/customers` type a name in the search box | URL gets `search=`; table shows only matches; header and search box stay mounted |
| LIST-N01 | Negative | Failed refetch | `GET /activity-logs?page=2` answers `500` after page 1 loaded | Error shows inside the table area (`role="alert"`); header stays; no error page |
| LIST-N02 | Negative | Failed first load | First `GET /activity-logs` answers `500` | Header stays, list area shows the error, never a blank screen or error page |

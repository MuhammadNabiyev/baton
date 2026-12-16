# shelfwise

A small catalog of books, shelves and loans for a neighbourhood library.

## Layout

- `schema/catalog.json` describes the entities (shelves, books, loans).
- `src/books.ts`, `src/shelves.ts`, `src/loans.ts` hold the catalog operations.
- `src/lib/` has shared helpers for ids, time and errors.
- `src/store.ts` loads the catalog data into memory.
- `tests/` has the unit tests.

## Setup

```
npm install
```

## Example

```ts
import { listBooks, checkout } from "./src";

const books = listBooks({ author: "Ursula K. Le Guin" });
const loan = checkout(books[0].id, 14);
```

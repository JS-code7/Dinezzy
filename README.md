This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Table seating (walk-in, QR and admin)

Diners can pick a party size and a table on the home page, or scan a table QR (`/q/[token]`). Staff manage the same tables at `/admin/tables`. All three read and write one store: `lib/data/table-store.ts`.

### Demo mode (current default)

`MENU_DATA_SOURCE` is unset, so the app runs in **Demo mode** and a visible badge says so.

- Table state lives in the server process's memory. It survives page refreshes and is shared by everyone using the same running server.
- It resets when the server restarts or redeploys, and it is **not** shared between serverless instances. Don't treat it as live seating.
- Within one process, claiming a table is atomic, so two diners can't both get the same table.
- Staff actions on `/admin/tables` are refused on production deployments until staff sign-in exists.

### Moving to a persistent backend (Supabase)

1. Run `supabase/migrations/20261230000000_table_sessions.sql`. It creates `restaurants`, `restaurant_tables` and `table_sessions` with foreign keys and indexes. It also enables RLS with no public policies, adds a unique index for one active session per table, and creates the row-locked `allocate_table` RPC. Only the service role can run that RPC.
2. Set the following server-only environment variables. Never expose the service-role key to the browser:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Add a Supabase adapter with the same methods as `tableStore`. It should call `allocate_table` and store `sha256(token)`, never the raw token.
4. Implement every `backendRepository` method in `lib/data/repository.ts`. Only after that, set `MENU_DATA_SOURCE=backend`.

These operations require that backend before they're truly live: claiming a table, QR sessions, staff open/close/move/merge, and table edits.

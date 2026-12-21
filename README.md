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

### Database setup

Set `DATABASE_URL` (or `POSTGRES_URL`), then run `npm run db:migrate` to create the schema and
`npm run pipeline` to populate it with leads. Without a configured database, the dashboard
shows a friendly "temporarily unavailable" message instead of the leads table.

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

## Cron

The weekly digest runs from `vercel.json` (`0 13 * * 1`, `GET /api/cron`): Mondays 13:00 UTC, i.e. 8am EST / 9am EDT. Do not add a second cron for daylight saving.

The cadence can't be increased (or sources added) without updating `SOURCE_POLICIES` in `src/lib/sources/policy.ts` and `docs/SOURCE_TOS_REVIEW.md`; `npm test` enforces this.

- Vercel runs crons **only on the Production deployment**.
- `CRON_SECRET` must be set for the **Production** environment, with no trailing newline:
  `printf %s "$SECRET" | vercel env add CRON_SECRET production`. **Redeploy** after setting it. (If unset in production the route returns 500; a wrong secret returns 401.)
- To verify: Vercel dashboard → Settings → Cron Jobs → **Run**, then check the logs for a 200 on `/api/cron`.

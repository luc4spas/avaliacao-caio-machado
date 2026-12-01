# Avaliacao

## Development

You need Node.js 22.12 or newer and npm.

```sh
npm install
npm run dev
```

## Deploy to Netlify

Import the repository in Netlify. The build command and publish directory are
configured in `netlify.toml`.

Add these environment variables in the Netlify site settings before deploying:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

Use the Supabase project URL and publishable key for both pairs. The `VITE_`
variables are included in the browser build. No secret key is required in
Netlify: privileged team-management operations run in the Supabase Edge
Function using the managed secret key. Never put a secret key in Netlify or in
a `VITE_` variable.

## Set up a new Supabase project

Create a new Supabase project and configure the local and Netlify environment
variables above with that project's URL and publishable key. The old Drizzle
migration contains an administrator email and is intentionally excluded; the
safe initial schema is provided in `supabase/migrations` without personal data.

Install the Supabase CLI, then link the new project and apply the migrations:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase functions deploy manage-team-users
```

The function keeps JWT verification enabled and reads the managed secret key
from Supabase's Edge Function environment. Do not copy that key to Netlify or
include it in the browser build.

Before creating an admin account, add its email to the private
`admin_email_allowlist` table using the Supabase SQL Editor:

```sql
insert into public.admin_email_allowlist (email)
values (lower('admin@example.com'))
on conflict do nothing;
```

The app allows participants to create accounts at `/cadastro`; these accounts
receive no team roles. The database only grants `admin` to a confirmed account
whose email is on the private allowlist. Add the allowlist entry before
creating or inviting the first administrator. If the Auth user already exists,
add the allowlist entry and grant the role explicitly through `public.user_roles`.

In **Authentication → Providers**, enable email/password and Google, configure
the Google OAuth credentials, and keep email confirmation enabled. Set the
Auth Site URL and add these paths for both local development and the Netlify
site under **Authentication → URL Configuration → Redirect URLs**:

- `/auth/callback` for Google sign-in and email confirmation.
- `/reset-password` for password recovery.

The participant flow is separate from the team login: `/acesso` and
`/cadastro` are for participants, while `/login` remains the team login.
Participants can read published assessments and create their own triage
responses, but RLS does not grant them access to triages, team roles, or other
participants' profiles. The clinic CRM can view consented, confirmed participant
contacts.

Apply migrations in timestamp order. In particular, apply
`20261201103000_assessment_catalog_order_and_categories.sql`,
`20261201104000_assessment_category_registry.sql`, then
`20261201113700_participant_accounts_and_rls.sql` before enabling the
participant flow in production.

This setup starts with an empty database; it does not copy triagens or user
accounts from Lovable Cloud.

If the initial Auth user already exists before the allowlist entry is added,
grant the role explicitly in the SQL Editor:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where lower(email) = lower('admin@example.com')
on conflict (user_id, role) do nothing;
```

## Manage assessments

The assessment catalog is available at `/`; published assessments have a
shareable `/avaliacoes/<slug>` URL. Administrators can create and maintain
assessments from **Painel → Avaliações**. Each assessment stores its questions,
answer values, scoring method, result bands, and configurable participant fields.
Each response stores the submitted participant data with a versioned snapshot.
Scores are normalized to 0–100; review every instrument's scoring rules and
interpretation bands with the clinical team before publishing. Use the
`sem_classificacao` result category when an assessment has no defensible cutoff;
apply `20261127133000_neutral_assessment_category.sql` before accepting responses
with that category. Assessments configured for two-decimal scores also require
`20261127134500_decimal_assessment_scores.sql` before accepting responses.
The assessment editor groups settings into collapsible sections. Its **Página de
resultado** section controls the post-submission title, additional text, notice,
and ordered action buttons, including external product links using `https://` or
`http://` URLs.
Catalog categories are managed separately with **Gerenciar categorias** and must
be selected from the registered list when editing an assessment. Renaming a
category updates its assessments; categories still in use cannot be deleted.
Apply `20261201103000_assessment_catalog_order_and_categories.sql` and
`20261201104000_assessment_category_registry.sql` before using catalog categories.
Each editor section also includes a live preview of the corresponding respondent
screen so changes can be reviewed before publishing.

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

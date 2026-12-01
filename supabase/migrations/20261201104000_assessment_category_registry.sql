create table public.assessment_categories (
  name text primary key
    check (name = btrim(name) and length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create unique index assessment_categories_name_case_insensitive_key
  on public.assessment_categories (lower(name));

alter table public.assessment_categories enable row level security;
grant select, insert, update, delete on public.assessment_categories to authenticated;

create policy "admin manages assessment categories"
  on public.assessment_categories
  for all
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

insert into public.assessment_categories (name)
values ('Outras avaliações')
on conflict do nothing;

insert into public.assessment_categories (name)
select min(btrim(category))
from public.assessments
where nullif(btrim(category), '') is not null
group by lower(btrim(category))
on conflict do nothing;

update public.assessments as assessment
set category = category_row.name
from public.assessment_categories as category_row
where lower(btrim(assessment.category)) = lower(category_row.name);

update public.assessments
set category = 'Outras avaliações'
where nullif(btrim(category), '') is null;

alter table public.assessments
  alter column category set default 'Outras avaliações',
  add constraint assessments_category_fkey
    foreign key (category)
    references public.assessment_categories (name)
    on update cascade
    on delete restrict;

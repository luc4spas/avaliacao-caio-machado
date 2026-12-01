alter table public.assessments
  add column category text not null default ''
    check (length(category) <= 80),
  add column display_order integer not null default 0
    check (display_order >= 0);

with ordered_assessments as (
  select id, row_number() over (order by title, id) * 1000 as display_order
  from public.assessments
)
update public.assessments as assessment
set display_order = ordered_assessments.display_order
from ordered_assessments
where assessment.id = ordered_assessments.id;

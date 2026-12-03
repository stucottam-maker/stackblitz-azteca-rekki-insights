alter table public.organisation_members
  add column if not exists is_staff boolean not null default true;

alter table public.site_memberships
  add column if not exists is_staff boolean not null default true;

comment on column public.organisation_members.is_staff is
  'Whether this access membership represents an operational team/staff member. False keeps platform/support access without listing the user as restaurant staff.';

comment on column public.site_memberships.is_staff is
  'Whether this site access membership represents operational staff for people/rota surfaces.';

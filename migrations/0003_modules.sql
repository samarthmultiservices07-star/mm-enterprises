alter table memberships add column if not exists modules text not null default '';
alter table invitations add column if not exists modules text not null default '';

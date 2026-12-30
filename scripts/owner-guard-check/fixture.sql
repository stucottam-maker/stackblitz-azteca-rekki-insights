-- Disposable PostgreSQL only; no deployed project is contacted.
CREATE SCHEMA private;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE TABLE public.organisations(id int PRIMARY KEY,name text NOT NULL);
CREATE TABLE public.organisation_members(id int PRIMARY KEY,organisation_id int NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,role text NOT NULL);
INSERT INTO public.organisations VALUES (1,'fixture sole'),(2,'fixture concurrent'),(3,'fixture repeatable'),(4,'fixture delete');
INSERT INTO public.organisation_members VALUES (11,1,'owner'),(21,2,'owner'),(22,2,'owner'),(31,3,'owner'),(32,3,'owner'),(41,4,'owner');

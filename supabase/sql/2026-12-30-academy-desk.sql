-- Befalia OS instructor desk reads Input Data (BTC-78, 30 Dec 2026)
-- ---------------------------------------------------------------------------
-- Adds action 'desk' to portal.befalia_academy, behind the same feed key.
-- Returns Input Data rows and OS_SCHEDULE rows from divearts.sheet_raw, plus
-- mirror freshness. Read only. No new secret: BIZ_FEED_KEY already opens this
-- door. The Vercel route prefers a live Sheets read when the existing Google
-- OAuth token can see the ADMIN sheet; this action is the fallback.
-- ---------------------------------------------------------------------------

create or replace function portal.befalia_academy(p_key text, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a text := coalesce(p->>'action', '');
  r jsonb;
  item jsonb;
  v_pid uuid;
  v_url text;
  v_prof record;
  n_new int := 0;
  n_dup int := 0;
  n_noemail int := 0;
  bad jsonb := '[]'::jsonb;
  v_loaded timestamptz;
  v_sched_loaded timestamptz;
begin
  if not seadiva._befalia_key_ok(p_key) then
    return jsonb_build_object('ok', false, 'error', 'unauthorised');
  end if;

  if a = 'desk' then
    select max(loaded_at) into v_loaded from divearts.sheet_raw where source = 'Input Data';
    select max(loaded_at) into v_sched_loaded from divearts.sheet_raw where source = 'OS_SCHEDULE';
    select coalesce(jsonb_agg(jsonb_build_object(
             'row_no', r.row_no,
             'A', divearts.c(r.data, 'A'),
             'B', divearts.c(r.data, 'B'),
             'D', divearts.c(r.data, 'D'),
             'E', divearts.c(r.data, 'E'),
             'F', divearts.c(r.data, 'F'),
             'J', divearts.c(r.data, 'J'),
             'K', divearts.c(r.data, 'K'),
             'L', divearts.c(r.data, 'L'),
             'M', divearts.c(r.data, 'M'),
             'S', divearts.c(r.data, 'S'),
             'T', divearts.c(r.data, 'T'),
             'U', divearts.c(r.data, 'U'),
             'V', divearts.c(r.data, 'V'),
             'AA', divearts.c(r.data, 'AA'),
             'AB', divearts.c(r.data, 'AB'),
             'AC', divearts.c(r.data, 'AC'),
             'AD', divearts.c(r.data, 'AD'),
             'AI', divearts.c(r.data, 'AI'),
             'AJ', divearts.c(r.data, 'AJ'),
             'AK', divearts.c(r.data, 'AK'),
             'AL', divearts.c(r.data, 'AL'),
             'EQ', divearts.c(r.data, 'EQ')
           ) order by r.row_no), '[]'::jsonb)
      into r
      from divearts.sheet_raw r
     where r.source = 'Input Data' and r.row_no > 4;
    return jsonb_build_object(
      'ok', true,
      'source', 'Input Data',
      'via', 'divearts.sheet_raw',
      'loaded_at', v_loaded,
      'schedule_loaded_at', v_sched_loaded,
      'input_rows', r,
      'schedule_rows', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'row_no', s.row_no,
                 'A', divearts.c(s.data, 'A'),
                 'B', divearts.c(s.data, 'B'),
                 'F', divearts.c(s.data, 'F'),
                 'G', divearts.c(s.data, 'G'),
                 'H', divearts.c(s.data, 'H'),
                 'I', divearts.c(s.data, 'I'),
                 'K', divearts.c(s.data, 'K'),
                 'L', divearts.c(s.data, 'L'),
                 'M', divearts.c(s.data, 'M'),
                 'N', divearts.c(s.data, 'N'),
                 'O', divearts.c(s.data, 'O')
               ) order by s.row_no), '[]'::jsonb)
          from divearts.sheet_raw s
         where s.source = 'OS_SCHEDULE' and s.row_no > 2
      ),
      'freshness', (
        select jsonb_build_object('source', f.source, 'last_loaded', f.last_loaded,
                                  'hours_old', f.hours_old, 'stale', f.stale)
          from divearts.v_mirror_freshness f
         where f.source = 'Input Data'
      )
    );
  end if;

  if a = 'match' then
    if jsonb_typeof(p->'names') <> 'array' or jsonb_array_length(p->'names') > 20 then
      return jsonb_build_object('ok', false, 'error', 'names must be a list of at most 20');
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('q', q.q, 'candidates', coalesce(c.list, '[]'::jsonb)) order by q.ord), '[]'::jsonb)
      into r
      from jsonb_array_elements_text(p->'names') with ordinality as q(q, ord)
      left join lateral (
        select jsonb_agg(jsonb_build_object('profile_id', s.profile_id, 'name', s.display_name,
                 'has_email', s.reachable_by_email, 'classes', s.classes_taken, 'score', s.score)
                 order by s.score desc, s.classes_taken desc) as list
          from (
            select v.profile_id, v.display_name, coalesce(v.reachable_by_email, false) as reachable_by_email,
                   coalesce(v.classes_taken, 0) as classes_taken,
                   case
                     when portal.name_key(v.display_name) = portal.name_key(q.q) then 100
                     when portal.name_key(q.q) is not null
                          and not exists (select 1 from unnest(string_to_array(portal.name_key(q.q), ' ')) w
                                           where position(w in coalesce(portal.name_key(v.display_name), '')) = 0) then 80
                     else (extensions.similarity(lower(v.display_name), lower(btrim(q.q))) * 70)::int
                   end as score
              from portal.v_student_picker v
             where length(btrim(q.q)) >= 2
               and (v.display_name ilike '%' || btrim(q.q) || '%'
                    or extensions.similarity(lower(v.display_name), lower(btrim(q.q))) > 0.35
                    or portal.name_key(v.display_name) = portal.name_key(q.q))
             order by 5 desc, 4 desc
             limit 4
          ) s
         where s.score >= 40
      ) c on true;
    return jsonb_build_object('ok', true, 'matches', r);

  elsif a = 'video' then
    if jsonb_typeof(p->'rows') <> 'array' or jsonb_array_length(p->'rows') = 0 or jsonb_array_length(p->'rows') > 20 then
      return jsonb_build_object('ok', false, 'error', 'rows must be a list of 1 to 20');
    end if;
    for item in select * from jsonb_array_elements(p->'rows') loop
      begin
        v_pid := (item->>'profile_id')::uuid;
      exception when others then
        bad := bad || jsonb_build_object('profile_id', item->>'profile_id', 'why', 'not a student id');
        continue;
      end;
      v_url := btrim(coalesce(item->>'drive_url', ''));
      if v_url !~ '^https://(drive|docs)\.google\.com/' then
        bad := bad || jsonb_build_object('profile_id', v_pid, 'why', 'not a Google Drive link');
        continue;
      end if;
      select v.profile_id, v.master_persona_id, v.display_name, v.email into v_prof
        from portal.v_student_picker v where v.profile_id = v_pid;
      if not found then
        bad := bad || jsonb_build_object('profile_id', v_pid, 'why', 'no such student in the portal');
        continue;
      end if;
      insert into portal.class_video (profile_id, master_persona_id, student_name, drive_url, kind, lang,
                                      class_date, class_label, note, email_to, send_email, send_whatsapp, created_by)
      values (v_prof.profile_id, v_prof.master_persona_id, v_prof.display_name, v_url,
              case when item->>'kind' = 'session' then 'session' else 'personal' end,
              case when item->>'lang' = 'en' then 'en' else 'id' end,
              coalesce(nullif(item->>'class_date', '')::date, (now() at time zone 'Asia/Makassar')::date),
              nullif(left(btrim(coalesce(item->>'class_label', '')), 150), ''),
              nullif(left(btrim(coalesce(item->>'note', '')), 300), ''),
              v_prof.email, true, false, 'befalia-os')
      on conflict do nothing;
      if found then
        n_new := n_new + 1;
        if v_prof.email is null then n_noemail := n_noemail + 1; end if;
      else
        n_dup := n_dup + 1;
      end if;
    end loop;
    return jsonb_build_object('ok', true, 'queued', n_new, 'already', n_dup, 'no_email', n_noemail, 'refused', bad);
  end if;

  return jsonb_build_object('ok', false, 'error', 'unknown action');
end $$;

revoke all on function portal.befalia_academy(text, jsonb) from public, anon, authenticated;
revoke all on function portal.befalia_academy(text, jsonb) from service_role;

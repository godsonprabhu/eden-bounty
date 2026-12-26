-- Admin-only, atomic portal account status/role management.
-- This migration is additive and must be reviewed and applied through the normal
-- database approval process; it is not executed by CI or this repair branch.
CREATE OR REPLACE FUNCTION public.admin_manage_portal_user(
  p_user_id uuid,
  p_role text DEFAULT NULL,
  p_is_active boolean DEFAULT NULL,
  p_archive_action text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_current public.portal_users%ROWTYPE;
  v_new_role text;
  v_new_active boolean;
  v_archived_at timestamptz;
  v_archived_by uuid;
BEGIN
  IF v_actor IS NULL OR v_actor_role NOT IN ('ADMIN', 'SUPER_ADMIN') OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF p_role IS NOT NULL AND p_role NOT IN ('CUSTOMER', 'INVESTOR') THEN
    RAISE EXCEPTION 'Invalid portal role' USING ERRCODE = '22023';
  END IF;
  IF p_archive_action IS NOT NULL AND p_archive_action NOT IN ('ARCHIVE', 'RESTORE') THEN
    RAISE EXCEPTION 'Invalid archive action' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_current
  FROM public.portal_users
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Portal user not found' USING ERRCODE = 'P0002';
  END IF;

  IF (v_current.role = 'INVESTOR' OR p_role = 'INVESTOR' OR p_archive_action IS NOT NULL)
     AND v_actor_role <> 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Super administrator required' USING ERRCODE = '42501';
  END IF;

  v_new_role := COALESCE(p_role, v_current.role);
  v_new_active := COALESCE(p_is_active, v_current.is_active);
  v_archived_at := v_current.archived_at;
  v_archived_by := v_current.archived_by_admin_id;

  IF p_archive_action = 'ARCHIVE' THEN
    v_archived_at := now();
    v_archived_by := v_actor;
    v_new_active := false;
  ELSIF p_archive_action = 'RESTORE' THEN
    v_archived_at := NULL;
    v_archived_by := NULL;
    v_new_active := true;
  END IF;

  UPDATE public.portal_users
  SET role = v_new_role,
      is_active = v_new_active,
      archived_at = v_archived_at,
      archived_by_admin_id = v_archived_by,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (
    actor_admin_id, actor_email, action, entity_table, entity_id, old_state, new_state
  )
  SELECT v_actor, au.email,
         CASE
           WHEN p_archive_action = 'ARCHIVE' THEN 'PORTAL_USER_ARCHIVED'
           WHEN p_archive_action = 'RESTORE' THEN 'PORTAL_USER_RESTORED'
           WHEN p_is_active IS NOT NULL AND p_is_active = false THEN 'PORTAL_USER_DEACTIVATED'
           WHEN p_is_active IS NOT NULL AND p_is_active = true THEN 'PORTAL_USER_ACTIVATED'
           ELSE 'PORTAL_USER_ROLE_UPDATED'
         END,
         'portal_users', p_user_id,
         jsonb_build_object('role', v_current.role, 'is_active', v_current.is_active,
                            'archived_at', v_current.archived_at),
         jsonb_build_object('role', v_new_role, 'is_active', v_new_active,
                            'archived_at', v_archived_at)
  FROM public.admin_users au
  WHERE au.id = v_actor;
END;
$$;

ALTER FUNCTION public.admin_manage_portal_user(uuid, text, boolean, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_manage_portal_user(uuid, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_portal_user(uuid, text, boolean, text) TO authenticated, service_role;

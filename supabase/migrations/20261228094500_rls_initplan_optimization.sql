-- Preserve existing RLS predicates while evaluating auth helpers once per statement.
-- This avoids per-row re-evaluation on large scans without changing access semantics.

ALTER POLICY admin_users_self_read ON public.admin_users
  USING (id = (SELECT auth.uid()) AND (SELECT public.is_admin()));

ALTER POLICY comm_notifications_customer_update ON public.communication_notifications
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY comm_notifications_select ON public.communication_notifications
  USING ((user_id = (SELECT auth.uid())) OR (SELECT public.is_admin()));

ALTER POLICY conversation_messages_customer_insert ON public.conversation_messages
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND sender_type::text = 'CUSTOMER'
    AND is_internal_only = false
    AND message_type::text = 'TEXT'
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_messages.conversation_id
        AND c.user_id = (SELECT auth.uid())
        AND c.channel::text = 'WEBSITE_CHAT'
    )
  );

ALTER POLICY conversation_messages_customer_select ON public.conversation_messages
  USING (
    is_internal_only = false
    AND message_type::text <> 'INTERNAL_NOTE'
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_messages.conversation_id
        AND c.user_id = (SELECT auth.uid())
        AND c.channel::text = 'WEBSITE_CHAT'
    )
  );

ALTER POLICY conversations_customer_insert ON public.conversations
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND channel::text = 'WEBSITE_CHAT'
    AND (
      (SELECT public.is_active_portal_user('CUSTOMER'::text))
      OR (SELECT public.is_active_portal_user('INVESTOR'::text))
    )
  );

ALTER POLICY conversations_customer_select ON public.conversations
  USING (
    user_id = (SELECT auth.uid())
    AND channel::text = 'WEBSITE_CHAT'
    AND (
      (SELECT public.is_active_portal_user('CUSTOMER'::text))
      OR (SELECT public.is_active_portal_user('INVESTOR'::text))
    )
  );

ALTER POLICY enquiries_select ON public.enquiries
  USING (
    ((customer_id = (SELECT auth.uid())) AND (SELECT public.is_active_portal_user('CUSTOMER'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investments_select ON public.investments
  USING (
    ((investor_id = (SELECT auth.uid())) AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investor_alert_preferences_insert ON public.investor_alert_preferences
  WITH CHECK (
    investor_id = (SELECT auth.uid())
    AND (SELECT public.is_active_portal_user('INVESTOR'::text))
  );

ALTER POLICY investor_alert_preferences_select ON public.investor_alert_preferences
  USING (
    ((investor_id = (SELECT auth.uid())) AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investor_alert_preferences_update ON public.investor_alert_preferences
  USING (
    investor_id = (SELECT auth.uid())
    AND (SELECT public.is_active_portal_user('INVESTOR'::text))
  )
  WITH CHECK (
    investor_id = (SELECT auth.uid())
    AND (SELECT public.is_active_portal_user('INVESTOR'::text))
  );

ALTER POLICY investor_comments_insert ON public.investor_comments
  WITH CHECK (
    investor_id = (SELECT auth.uid())
    AND (SELECT public.is_active_portal_user('INVESTOR'::text))
  );

ALTER POLICY investor_comments_select ON public.investor_comments
  USING (
    ((investor_id = (SELECT auth.uid())) AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investor_dividends_select ON public.investor_dividends
  USING (
    ((investor_id = (SELECT auth.uid())) AND is_published = true
      AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investor_expectations_insert ON public.investor_expectations
  WITH CHECK (
    investor_id = (SELECT auth.uid())
    AND (SELECT public.is_active_portal_user('INVESTOR'::text))
  );

ALTER POLICY investor_expectations_select ON public.investor_expectations
  USING (
    ((investor_id = (SELECT auth.uid())) AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investor_kit_documents_select ON public.investor_kit_documents
  USING (
    (((investor_id = (SELECT auth.uid())) OR investor_id IS NULL)
      AND is_published = true
      AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY investor_updates_select ON public.investor_updates
  USING (
    (((investor_id IS NULL) OR investor_id = (SELECT auth.uid()))
      AND (SELECT public.is_active_portal_user('INVESTOR'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY orders_select ON public.orders
  USING (
    ((customer_id = (SELECT auth.uid())) AND (SELECT public.is_active_portal_user('CUSTOMER'::text)))
    OR (SELECT public.is_admin())
  );

ALTER POLICY portal_users_select ON public.portal_users
  USING (
    (((SELECT auth.uid()) = id) AND is_active = true AND archived_at IS NULL)
    OR (SELECT public.is_admin())
  );

ALTER POLICY portal_users_update ON public.portal_users
  USING (
    (((SELECT auth.uid()) = id) AND is_active = true AND archived_at IS NULL)
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    (((SELECT auth.uid()) = id) AND is_active = true AND archived_at IS NULL)
    OR (SELECT public.is_admin())
  );

-- Retire the legacy investor-status RPC from browser roles. Current website RLS
-- policies use is_active_portal_user(); no current website policy references this helper.
DO $$
BEGIN
  IF to_regprocedure('public.is_active_investor()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.is_active_investor() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$$;

-- Phase 1: Unified Communication Centre Schema & RLS

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.portal_users(id) ON DELETE SET NULL,
  subject character varying(255) NOT NULL,
  channel character varying(32) NOT NULL CHECK (channel IN ('WEBSITE_CHAT', 'EMAIL')),
  status character varying(32) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PENDING', 'REPLIED', 'RESOLVED', 'CLOSED')),
  assigned_admin_id uuid REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  resolved_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS ix_conversations_user_id ON public.conversations(user_id);
CREATE INDEX IF NOT EXISTS ix_conversations_status ON public.conversations(status);
CREATE INDEX IF NOT EXISTS ix_conversations_channel ON public.conversations(channel);

CREATE TABLE IF NOT EXISTS public.conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid,
  sender_type character varying(32) NOT NULL CHECK (sender_type IN ('CUSTOMER', 'ADMIN', 'EXTERNAL_EMAIL', 'SYSTEM')),
  message_body text NOT NULL,
  message_type character varying(32) NOT NULL DEFAULT 'TEXT' CHECK (message_type IN ('TEXT', 'EMAIL', 'INTERNAL_NOTE')),
  is_internal_only boolean NOT NULL DEFAULT false,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_conversation_messages_conv_id ON public.conversation_messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS public.communication_email_metadata (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  external_message_id character varying(512) UNIQUE,
  in_reply_to character varying(512),
  references_header text,
  sender_email character varying(320) NOT NULL,
  recipient_email character varying(320) NOT NULL,
  email_subject character varying(255) NOT NULL,
  direction character varying(16) NOT NULL CHECK (direction IN ('INBOUND', 'OUTBOUND')),
  delivery_status character varying(32) NOT NULL DEFAULT 'RECEIVED' CHECK (delivery_status IN ('RECEIVED', 'QUEUED', 'SENT', 'FAILED')),
  received_at timestamp with time zone,
  sent_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS ix_comm_email_recipient ON public.communication_email_metadata(recipient_email);

CREATE TABLE IF NOT EXISTS public.communication_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.conversation_messages(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  original_filename character varying(255) NOT NULL,
  mime_type character varying(128) NOT NULL,
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.communication_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.conversation_messages(id) ON DELETE CASCADE,
  notification_type character varying(32) NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS & revoke default PUBLIC/anon privileges
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_email_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.conversations,
  public.conversation_messages,
  public.communication_email_metadata,
  public.communication_attachments,
  public.communication_notifications
FROM PUBLIC, anon;

-- Conversations RLS
DROP POLICY IF EXISTS conversations_customer_select ON public.conversations;
CREATE POLICY conversations_customer_select ON public.conversations FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND channel = 'WEBSITE_CHAT' AND (public.is_active_portal_user('CUSTOMER') OR public.is_active_portal_user('INVESTOR')));

DROP POLICY IF EXISTS conversations_customer_insert ON public.conversations;
CREATE POLICY conversations_customer_insert ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND channel = 'WEBSITE_CHAT' AND (public.is_active_portal_user('CUSTOMER') OR public.is_active_portal_user('INVESTOR')));

DROP POLICY IF EXISTS conversations_admin_all ON public.conversations;
CREATE POLICY conversations_admin_all ON public.conversations FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Conversation Messages RLS (Internal notes never visible to customers)
DROP POLICY IF EXISTS conversation_messages_customer_select ON public.conversation_messages;
CREATE POLICY conversation_messages_customer_select ON public.conversation_messages FOR SELECT TO authenticated
  USING (
    is_internal_only = false
    AND message_type <> 'INTERNAL_NOTE'
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid() AND c.channel = 'WEBSITE_CHAT'
    )
  );

DROP POLICY IF EXISTS conversation_messages_customer_insert ON public.conversation_messages;
CREATE POLICY conversation_messages_customer_insert ON public.conversation_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND sender_type = 'CUSTOMER'
    AND is_internal_only = false
    AND message_type = 'TEXT'
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid() AND c.channel = 'WEBSITE_CHAT'
    )
  );

DROP POLICY IF EXISTS conversation_messages_admin_all ON public.conversation_messages;
CREATE POLICY conversation_messages_admin_all ON public.conversation_messages FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Email Metadata & Attachments & Notifications (Admin / service_role)
DROP POLICY IF EXISTS comm_email_metadata_admin_all ON public.communication_email_metadata;
CREATE POLICY comm_email_metadata_admin_all ON public.communication_email_metadata FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS comm_attachments_admin_all ON public.communication_attachments;
CREATE POLICY comm_attachments_admin_all ON public.communication_attachments FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS comm_notifications_select ON public.communication_notifications;
CREATE POLICY comm_notifications_select ON public.communication_notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

REVOKE UPDATE ON public.communication_notifications FROM PUBLIC, anon, authenticated;
GRANT UPDATE (is_read) ON public.communication_notifications TO authenticated;

DROP POLICY IF EXISTS comm_notifications_customer_update ON public.communication_notifications;
CREATE POLICY comm_notifications_customer_update ON public.communication_notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS comm_notifications_admin_all ON public.communication_notifications;
CREATE POLICY comm_notifications_admin_all ON public.communication_notifications FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

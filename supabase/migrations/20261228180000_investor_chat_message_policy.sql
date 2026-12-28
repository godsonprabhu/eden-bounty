-- Allow authenticated investors to create their own public chat messages.
-- Keep the existing customer policy and administrator policy unchanged.
DROP POLICY IF EXISTS conversation_messages_investor_insert ON public.conversation_messages;
CREATE POLICY conversation_messages_investor_insert
  ON public.conversation_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND sender_type = 'INVESTOR'
    AND is_internal_only = false
    AND message_type = 'TEXT'
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND c.user_id = (SELECT auth.uid())
        AND c.channel = 'WEBSITE_CHAT'
    )
  );

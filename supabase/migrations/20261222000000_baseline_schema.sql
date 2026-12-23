--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: eb_clear_account_email_registry(); Type: FUNCTION; Schema: public; Owner: eb_db_user
--

CREATE FUNCTION public.eb_clear_account_email_registry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            DELETE FROM account_email_registry WHERE account_table = TG_TABLE_NAME;
            RETURN NULL;
        END;
        $$;


ALTER FUNCTION public.eb_clear_account_email_registry() OWNER TO postgres;

--
-- Name: eb_sync_account_email_registry(); Type: FUNCTION; Schema: public; Owner: eb_db_user
--

CREATE FUNCTION public.eb_sync_account_email_registry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                DELETE FROM account_email_registry
                 WHERE account_table = TG_TABLE_NAME AND account_id = OLD.id;
                RETURN OLD;
            END IF;
            IF TG_OP = 'UPDATE' THEN
                IF lower(btrim(NEW.email)) = lower(btrim(OLD.email)) AND NEW.id = OLD.id THEN
                    RETURN NEW;
                END IF;
                DELETE FROM account_email_registry
                 WHERE account_table = TG_TABLE_NAME AND account_id = OLD.id;
            END IF;
            -- A duplicate raises unique_violation on account_email_registry_pkey, aborting the write.
            INSERT INTO account_email_registry (email_normalized, account_table, account_id)
            VALUES (lower(btrim(NEW.email)), TG_TABLE_NAME, NEW.id);
            RETURN NEW;
        END;
        $$;


ALTER FUNCTION public.eb_sync_account_email_registry() OWNER TO postgres;

--
-- Name: test_fn_validate_legacy_provenance_v22(); Type: FUNCTION; Schema: public; Owner: eb_db_user
--

CREATE FUNCTION public.test_fn_validate_legacy_provenance_v22() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.is_legacy_exception = TRUE THEN
        IF NOT EXISTS (
            SELECT 1 FROM test_legacy_notification_provenance_v22
            WHERE notification_id = NEW.id
        ) THEN
            RAISE EXCEPTION 'Security Policy Violation: is_legacy_exception cannot be TRUE without registered entry in legacy_notification_provenance';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.test_fn_validate_legacy_provenance_v22() OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account_email_registry; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.account_email_registry (
    email_normalized character varying(255) NOT NULL,
    account_table character varying(20) NOT NULL,
    account_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_account_email_registry_normalized CHECK (((email_normalized)::text = lower(btrim((email_normalized)::text)))),
    CONSTRAINT ck_account_email_registry_table CHECK (((account_table)::text = ANY ((ARRAY['admin_users'::character varying, 'portal_users'::character varying])::text[])))
);


ALTER TABLE public.account_email_registry OWNER TO postgres;

--
-- Name: admin_roles; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.admin_roles (
    id character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_roles OWNER TO postgres;

--
-- Name: admin_sessions; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.admin_sessions (
    id character varying(128) NOT NULL,
    admin_user_id uuid NOT NULL,
    ip_address character varying(45),
    user_agent text,
    csrf_token character varying(128) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_activity_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_sessions OWNER TO postgres;

--
-- Name: admin_user_roles; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.admin_user_roles (
    admin_user_id uuid NOT NULL,
    role_id character varying(50) NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    assigned_by uuid
);


ALTER TABLE public.admin_user_roles OWNER TO postgres;

--
-- Name: admin_users; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.admin_users (
    id uuid NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    job_title character varying(100),
    is_active boolean DEFAULT true NOT NULL,
    failed_login_attempts integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    must_change_password boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_admin_users_email_normalized CHECK (((email)::text = lower(btrim((email)::text))))
);


ALTER TABLE public.admin_users OWNER TO postgres;

--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.alembic_version (
    version_num character varying(64) NOT NULL
);


ALTER TABLE public.alembic_version OWNER TO postgres;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.audit_logs (
    id bigint NOT NULL,
    "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
    actor_admin_id uuid,
    actor_email character varying(255),
    ip_address character varying(45),
    action character varying(100) NOT NULL,
    entity_table character varying(50) NOT NULL,
    entity_id uuid NOT NULL,
    old_state jsonb,
    new_state jsonb,
    client_user_agent text
);


ALTER TABLE public.audit_logs OWNER TO postgres;

--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: eb_db_user
--

CREATE SEQUENCE public.audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.audit_logs_id_seq OWNER TO postgres;

--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: eb_db_user
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: company_settings; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.company_settings (
    id integer NOT NULL,
    legal_name character varying(255) DEFAULT 'EDEN BOUNTY Sdn. Bhd.'::character varying NOT NULL,
    registration_number character varying(100) DEFAULT '202501058702 (1660108-D)'::character varying NOT NULL,
    description text,
    about text,
    mission text,
    vision text,
    core_values jsonb DEFAULT '[]'::jsonb NOT NULL,
    registered_address text,
    office_address text,
    corporate_email character varying(255) DEFAULT 'info@edenbounty.org'::character varying,
    telephone character varying(50) DEFAULT '+60 3-5524 1234'::character varying,
    other_contacts jsonb DEFAULT '[]'::jsonb NOT NULL,
    website character varying(255) DEFAULT 'https://edenbounty.org'::character varying,
    enquiry_contact jsonb DEFAULT '{}'::jsonb NOT NULL,
    incorporation_details text,
    media jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.company_settings OWNER TO postgres;

--
-- Name: directors; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.directors (
    id uuid NOT NULL,
    full_name character varying(150) NOT NULL,
    designation character varying(150) NOT NULL,
    category character varying(50) DEFAULT 'Board of Directors'::character varying NOT NULL,
    photo_url character varying(500),
    bio text NOT NULL,
    experience text,
    linkedin_url character varying(255),
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    photo_storage_key character varying(255)
);


ALTER TABLE public.directors OWNER TO postgres;

--
-- Name: divisions; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.divisions (
    id character varying(50) NOT NULL,
    code character varying(20) NOT NULL,
    name character varying(100) NOT NULL,
    sector character varying(100) NOT NULL,
    accent_color character varying(20) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    manufacturer_attribution character varying(255),
    disclaimer text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.divisions OWNER TO postgres;

--
-- Name: enquiries; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.enquiries (
    id uuid NOT NULL,
    reference_number character varying(50) NOT NULL,
    full_name character varying(150) NOT NULL,
    company_name character varying(200) NOT NULL,
    business_email character varying(255) NOT NULL,
    contact_number character varying(50),
    country character varying(100) NOT NULL,
    initial_division_id character varying(50) NOT NULL,
    current_division_id character varying(50) NOT NULL,
    product_focus character varying(255) NOT NULL,
    quantity numeric(14,2),
    unit_of_measurement character varying(50),
    specifications text,
    additional_notes text,
    preferred_incoterm character varying(10),
    target_destination_port character varying(150),
    status character varying(50) DEFAULT 'NEW'::character varying NOT NULL,
    assigned_admin_id uuid,
    source_ip character varying(45),
    client_user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    idempotency_key character varying(128),
    request_payload_hash character varying(64),
    customer_id uuid
);


ALTER TABLE public.enquiries OWNER TO postgres;

--
-- Name: enquiry_assignments; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.enquiry_assignments (
    id uuid NOT NULL,
    enquiry_id uuid NOT NULL,
    previous_division_id character varying(50),
    new_division_id character varying(50) NOT NULL,
    previous_admin_id uuid,
    new_admin_id uuid,
    assignment_rationale text,
    assigned_by_admin_id uuid NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.enquiry_assignments OWNER TO postgres;

--
-- Name: enquiry_notes; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.enquiry_notes (
    id uuid NOT NULL,
    enquiry_id uuid NOT NULL,
    admin_user_id uuid NOT NULL,
    note_text text NOT NULL,
    is_internal_only boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.enquiry_notes OWNER TO postgres;

--
-- Name: enquiry_status_history; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.enquiry_status_history (
    id uuid NOT NULL,
    enquiry_id uuid NOT NULL,
    old_status character varying(50) NOT NULL,
    new_status character varying(50) NOT NULL,
    change_reason text,
    changed_by_admin_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.enquiry_status_history OWNER TO postgres;

--
-- Name: investments; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investments (
    id uuid NOT NULL,
    reference_number character varying(40) NOT NULL,
    investor_id uuid NOT NULL,
    division_id character varying(50) NOT NULL,
    amount numeric(16,2) NOT NULL,
    currency character varying(3) NOT NULL,
    invested_on date NOT NULL,
    status character varying(20) NOT NULL,
    summary text,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_investments_amount_positive CHECK ((amount > (0)::numeric)),
    CONSTRAINT ck_investments_status CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'ACTIVE'::character varying, 'MATURED'::character varying, 'EXITED'::character varying, 'CANCELLED'::character varying])::text[])))
);


ALTER TABLE public.investments OWNER TO postgres;

--
-- Name: investor_alert_preferences; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_alert_preferences (
    id uuid NOT NULL,
    investor_id uuid NOT NULL,
    email character varying(255) NOT NULL,
    disclosure boolean DEFAULT true NOT NULL,
    financial_statement boolean DEFAULT true NOT NULL,
    annual_report boolean DEFAULT false NOT NULL,
    announcements boolean DEFAULT false NOT NULL,
    consent boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.investor_alert_preferences OWNER TO postgres;

--
-- Name: investor_comments; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_comments (
    id uuid NOT NULL,
    investor_id uuid NOT NULL,
    subject character varying(200) NOT NULL,
    comment text NOT NULL,
    status character varying(20) DEFAULT 'NEW'::character varying NOT NULL,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_investor_comments_status CHECK (((status)::text = ANY ((ARRAY['NEW'::character varying, 'REVIEWED'::character varying, 'REPLIED'::character varying])::text[])))
);


ALTER TABLE public.investor_comments OWNER TO postgres;

--
-- Name: investor_content; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_content (
    id uuid NOT NULL,
    section character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    financial_year integer,
    category character varying(100),
    description text,
    metrics jsonb,
    agenda text,
    event_date timestamp with time zone,
    priority character varying(20) DEFAULT 'NORMAL'::character varying,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    is_published boolean DEFAULT false NOT NULL,
    published_at timestamp with time zone,
    document_url character varying(500),
    document_filename character varying(255),
    document_size character varying(50),
    cover_image_url character varying(500),
    display_order integer DEFAULT 0 NOT NULL,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    storage_key character varying(255),
    is_private boolean DEFAULT true NOT NULL,
    migration_status character varying(50) DEFAULT 'NO_ATTACHMENT'::character varying NOT NULL
);


ALTER TABLE public.investor_content OWNER TO postgres;

--
-- Name: investor_dividends; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_dividends (
    id uuid NOT NULL,
    investor_id uuid NOT NULL,
    financial_year integer NOT NULL,
    period character varying(50) DEFAULT 'Interim'::character varying NOT NULL,
    dividend_rate character varying(50),
    gross_amount numeric(12,4),
    net_amount numeric(12,4),
    currency character varying(10) DEFAULT 'MYR'::character varying NOT NULL,
    payout_policy character varying(100) DEFAULT 'Payout: Based on actuals'::character varying NOT NULL,
    status character varying(30) DEFAULT 'Announced'::character varying NOT NULL,
    declaration_date timestamp with time zone,
    record_date timestamp with time zone,
    payment_date timestamp with time zone,
    description text,
    document_url character varying(500),
    document_filename character varying(255),
    document_size character varying(50),
    storage_key character varying(120),
    is_published boolean DEFAULT true NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.investor_dividends OWNER TO postgres;

--
-- Name: investor_documents; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_documents (
    id uuid NOT NULL,
    investor_id uuid NOT NULL,
    title character varying(200) NOT NULL,
    category character varying(30) NOT NULL,
    original_filename character varying(255) NOT NULL,
    storage_key character varying(80) NOT NULL,
    content_type character varying(100) NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 character varying(64) NOT NULL,
    is_published boolean NOT NULL,
    published_at timestamp with time zone,
    uploaded_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_investor_documents_category CHECK (((category)::text = ANY ((ARRAY['FINANCIAL_REPORT'::character varying, 'INVESTMENT_DOCUMENT'::character varying, 'OTHER'::character varying])::text[])))
);


ALTER TABLE public.investor_documents OWNER TO postgres;

--
-- Name: investor_kit_documents; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_kit_documents (
    id uuid NOT NULL,
    investor_id uuid NOT NULL,
    title character varying(255) NOT NULL,
    description text,
    category character varying(100) DEFAULT 'Investor Pack'::character varying NOT NULL,
    financial_year integer,
    document_url character varying(500),
    document_filename character varying(255),
    document_size character varying(50),
    storage_key character varying(120),
    is_published boolean DEFAULT true NOT NULL,
    published_at timestamp with time zone,
    display_order integer DEFAULT 0 NOT NULL,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.investor_kit_documents OWNER TO postgres;

--
-- Name: investor_updates; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.investor_updates (
    id uuid NOT NULL,
    investor_id uuid,
    title character varying(200) NOT NULL,
    body text NOT NULL,
    is_published boolean NOT NULL,
    published_at timestamp with time zone,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.investor_updates OWNER TO postgres;

--
-- Name: notification_logs; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.notification_logs (
    id uuid NOT NULL,
    enquiry_id uuid,
    recipient_email character varying(255) NOT NULL,
    notification_type character varying(50) NOT NULL,
    status character varying(50) DEFAULT 'PENDING'::character varying NOT NULL,
    error_message text,
    retry_count integer DEFAULT 0 NOT NULL,
    last_attempt_at timestamp with time zone,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.notification_logs OWNER TO postgres;

--
-- Name: order_status_history; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.order_status_history (
    id uuid NOT NULL,
    order_id uuid NOT NULL,
    old_status character varying(30),
    new_status character varying(30) NOT NULL,
    note text,
    changed_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.order_status_history OWNER TO postgres;

--
-- Name: orders; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.orders (
    id uuid NOT NULL,
    reference_number character varying(40) NOT NULL,
    customer_id uuid NOT NULL,
    enquiry_id uuid,
    division_id character varying(50) NOT NULL,
    product_description character varying(255) NOT NULL,
    quantity numeric(14,2),
    unit_of_measurement character varying(50),
    total_amount numeric(16,2),
    currency character varying(3),
    status character varying(30) NOT NULL,
    customer_note text,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_orders_status CHECK (((status)::text = ANY ((ARRAY['CONFIRMED'::character varying, 'PROCESSING'::character varying, 'READY_TO_SHIP'::character varying, 'SHIPPED'::character varying, 'IN_TRANSIT'::character varying, 'DELIVERED'::character varying, 'COMPLETED'::character varying, 'CANCELLED'::character varying])::text[])))
);


ALTER TABLE public.orders OWNER TO postgres;

--
-- Name: portal_auth_tokens; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.portal_auth_tokens (
    id uuid NOT NULL,
    portal_user_id uuid NOT NULL,
    purpose character varying(10) NOT NULL,
    token_hash character varying(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_by_admin_id uuid,
    requested_ip character varying(45),
    CONSTRAINT ck_portal_auth_tokens_purpose CHECK (((purpose)::text = ANY ((ARRAY['INVITE'::character varying, 'RESET'::character varying, 'VERIFY'::character varying])::text[])))
);


ALTER TABLE public.portal_auth_tokens OWNER TO postgres;

--
-- Name: portal_password_reset_otps; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.portal_password_reset_otps (
    id uuid NOT NULL,
    portal_user_id uuid NOT NULL,
    otp_hash character varying(64) NOT NULL,
    salt character varying(32) NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    verified_at timestamp with time zone,
    used_at timestamp with time zone,
    reset_token_hash character varying(64),
    requested_ip character varying(45)
);


ALTER TABLE public.portal_password_reset_otps OWNER TO postgres;

--
-- Name: portal_sessions; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.portal_sessions (
    id character varying(128) NOT NULL,
    portal_user_id uuid NOT NULL,
    role character varying(20) NOT NULL,
    ip_address character varying(45),
    user_agent text,
    csrf_token character varying(128) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_activity_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_portal_sessions_role CHECK (((role)::text = ANY ((ARRAY['CUSTOMER'::character varying, 'INVESTOR'::character varying])::text[])))
);


ALTER TABLE public.portal_sessions OWNER TO postgres;

--
-- Name: portal_users; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.portal_users (
    id uuid NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    role character varying(20) NOT NULL,
    full_name character varying(150) NOT NULL,
    company_name character varying(200),
    contact_number character varying(50),
    country character varying(100),
    is_active boolean NOT NULL,
    failed_login_attempts integer NOT NULL,
    locked_until timestamp with time zone,
    last_login_at timestamp with time zone,
    password_changed_at timestamp with time zone,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    email_verified_at timestamp with time zone,
    google_id character varying(255),
    CONSTRAINT ck_portal_users_email_normalized CHECK (((email)::text = lower(btrim((email)::text)))),
    CONSTRAINT ck_portal_users_role CHECK (((role)::text = ANY ((ARRAY['CUSTOMER'::character varying, 'INVESTOR'::character varying])::text[])))
);


ALTER TABLE public.portal_users OWNER TO postgres;

--
-- Name: services; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.services (
    id character varying(50) NOT NULL,
    code character varying(20) NOT NULL,
    name character varying(150) NOT NULL,
    sector character varying(100) DEFAULT 'Commercial Service'::character varying NOT NULL,
    accent_color character varying(20) DEFAULT '#0284C7'::character varying NOT NULL,
    image character varying(500),
    images jsonb DEFAULT '[]'::jsonb NOT NULL,
    description text NOT NULL,
    scope_focus text,
    highlights jsonb DEFAULT '[]'::jsonb NOT NULL,
    capabilities jsonb DEFAULT '[]'::jsonb NOT NULL,
    product_offerings jsonb DEFAULT '[]'::jsonb NOT NULL,
    packaging_options jsonb DEFAULT '[]'::jsonb NOT NULL,
    specifications jsonb DEFAULT '[]'::jsonb NOT NULL,
    target_customers jsonb DEFAULT '[]'::jsonb NOT NULL,
    applications jsonb DEFAULT '[]'::jsonb NOT NULL,
    documents jsonb DEFAULT '[]'::jsonb NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.services OWNER TO postgres;

--
-- Name: shipment_events; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.shipment_events (
    id uuid NOT NULL,
    shipment_id uuid NOT NULL,
    description character varying(500) NOT NULL,
    location character varying(150),
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.shipment_events OWNER TO postgres;

--
-- Name: shipments; Type: TABLE; Schema: public; Owner: eb_db_user
--

CREATE TABLE public.shipments (
    id uuid NOT NULL,
    order_id uuid NOT NULL,
    carrier character varying(150),
    tracking_number character varying(120),
    origin character varying(150),
    destination character varying(150),
    status character varying(30) NOT NULL,
    shipped_at timestamp with time zone,
    estimated_delivery_on date,
    delivered_at timestamp with time zone,
    created_by_admin_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_shipments_status CHECK (((status)::text = ANY ((ARRAY['PREPARING'::character varying, 'SHIPPED'::character varying, 'IN_TRANSIT'::character varying, 'OUT_FOR_DELIVERY'::character varying, 'DELIVERED'::character varying, 'RETURNED'::character varying])::text[])))
);


ALTER TABLE public.shipments OWNER TO postgres;

--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: eb_db_user
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Data for Name: account_email_registry; Type: TABLE DATA; Schema: public; Owner: eb_db_user
--


-- Ensure primary keys exist before 0024-0026 foreign keys
ALTER TABLE public.admin_users ADD PRIMARY KEY (id);
ALTER TABLE public.portal_users ADD PRIMARY KEY (id);

-- Alembic 0024: portal_users archive columns
ALTER TABLE public.portal_users
  ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS archived_by_admin_id uuid REFERENCES public.admin_users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS ix_portal_users_archived_at ON public.portal_users(archived_at);

-- Alembic 0025: oauth_state_nonces
CREATE TABLE IF NOT EXISTS public.oauth_state_nonces (
  state_hash character varying(64) PRIMARY KEY,
  role character varying(20) NOT NULL,
  redirect_uri text,
  expires_at timestamp with time zone NOT NULL,
  consumed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_oauth_state_nonces_expires_at ON public.oauth_state_nonces(expires_at);

-- Alembic 0026: investor_expectations
CREATE TABLE IF NOT EXISTS public.investor_expectations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id uuid NOT NULL REFERENCES public.portal_users(id) ON DELETE CASCADE,
  subject character varying(255) NOT NULL,
  message text NOT NULL,
  review_status character varying(32) NOT NULL DEFAULT 'SUBMITTED',
  admin_response text,
  reviewed_by_admin_id uuid REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ck_investor_expectations_status CHECK (review_status IN ('SUBMITTED', 'UNDER_REVIEW', 'ADDRESSED', 'ARCHIVED'))
);
CREATE INDEX IF NOT EXISTS ix_investor_expectations_investor_id ON public.investor_expectations(investor_id);
CREATE INDEX IF NOT EXISTS ix_investor_expectations_review_status ON public.investor_expectations(review_status);

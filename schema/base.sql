-- Infoserver Basisschema: Kerntabellen und Views (infoserver.is_*), ohne Daten.
-- Erzeugt mit schema/dump_base.sh; nicht von Hand bearbeiten, Änderungen als Migration.
-- Einspielen: psql -U infoserver -d infoserver -f base.sql, danach schema/migrate.sh

CREATE SCHEMA IF NOT EXISTS infoserver;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA infoserver;

--
-- PostgreSQL database dump
--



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

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: is_adminmsg; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_adminmsg (
    id bigint NOT NULL,
    receiver bigint NOT NULL,
    what character varying(50) NOT NULL,
    template character varying(50) DEFAULT NULL::character varying,
    sent timestamp with time zone NOT NULL,
    sender bigint NOT NULL
);


--
-- Name: is_adminmsg_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_adminmsg_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_adminmsg_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_adminmsg_id_seq OWNED BY infoserver.is_adminmsg.id;


--
-- Name: is_peergroups; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_peergroups (
    pgid bigint NOT NULL,
    name character varying(50) DEFAULT NULL::character varying,
    descr character varying(1000) DEFAULT NULL::character varying,
    nickname character varying(100) DEFAULT NULL::character varying,
    admin bigint,
    privileges text[],
    uuid character varying(50) NOT NULL,
    tags text[],
    email character varying(100) DEFAULT NULL::character varying
);


--
-- Name: COLUMN is_peergroups.privileges; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_peergroups.privileges IS 'text[]: symbolic privileges';


--
-- Name: COLUMN is_peergroups.tags; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_peergroups.tags IS 'text[]: tag_ids aus is_tags';


--
-- Name: is_usergroups; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_usergroups (
    ugid bigint NOT NULL,
    name character varying(50) DEFAULT NULL::character varying,
    descr character varying(1000) DEFAULT NULL::character varying,
    nickname character varying(50) DEFAULT NULL::character varying,
    admin bigint,
    isteam boolean,
    privileges text[],
    uuid character varying(50) NOT NULL,
    email character varying(100) DEFAULT NULL::character varying,
    notes character varying(2000) DEFAULT NULL::character varying,
    tags text[]
);


--
-- Name: COLUMN is_usergroups.privileges; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_usergroups.privileges IS 'text[]: symbolic privileges';


--
-- Name: COLUMN is_usergroups.tags; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_usergroups.tags IS 'text[]: tag_ids aus is_tags';


--
-- Name: is_users; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_users (
    pid bigint NOT NULL,
    nickname character varying(50) NOT NULL,
    login character varying(50) DEFAULT NULL::character varying,
    entrydate date,
    exitdate date,
    status bigint,
    salutation character varying(50) DEFAULT NULL::character varying,
    address_line1 character varying(50) DEFAULT NULL::character varying,
    address_line2 character varying(50) DEFAULT NULL::character varying,
    note character varying(50) DEFAULT NULL::character varying,
    pw character varying(140) DEFAULT NULL::character varying,
    privileges text[],
    initpw character varying(50) DEFAULT NULL::character varying,
    temppw character varying(140) DEFAULT NULL::character varying,
    tags text[],
    is_guest boolean DEFAULT false NOT NULL
);


--
-- Name: COLUMN is_users.tags; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_users.tags IS 'text[]: tag_ids aus is_tags';


--
-- Name: is_allnames; Type: VIEW; Schema: infoserver; Owner: -
--

CREATE VIEW infoserver.is_allnames AS
 SELECT is_users.pid AS id,
    is_users.nickname
   FROM infoserver.is_users
UNION
 SELECT is_usergroups.ugid AS id,
    is_usergroups.nickname
   FROM infoserver.is_usergroups
UNION
 SELECT is_peergroups.pgid AS id,
    is_peergroups.nickname
   FROM infoserver.is_peergroups
  ORDER BY 1;


--
-- Name: is_appointments; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_appointments (
    id text NOT NULL,
    chunk_id text,
    owner bigint,
    title text DEFAULT ''::text NOT NULL,
    relation text DEFAULT ''::text NOT NULL,
    appt_dt timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: is_chunk_refs; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_chunk_refs (
    container_type text NOT NULL,
    container_id text NOT NULL,
    chunk_id text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: is_chunks; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_chunks (
    id text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    text text DEFAULT ''::text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    searchterms text[] DEFAULT '{}'::text[] NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: is_comlogs; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_comlogs (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    subject_type character varying(20) NOT NULL,
    subject_id bigint NOT NULL,
    created_by bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT is_comlogs_subject_type_check CHECK (((subject_type)::text = ANY (ARRAY[('person'::character varying)::text, ('ou'::character varying)::text, ('usergroup'::character varying)::text, ('peergroup'::character varying)::text])))
);


--
-- Name: is_config; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_config (
    symbol character varying(50) NOT NULL,
    kind character varying(50) NOT NULL,
    value character varying(1000) NOT NULL,
    comment character varying
);


--
-- Name: is_countries; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_countries (
    id character varying(10) NOT NULL,
    nickname character varying(100) NOT NULL,
    areacode character varying(10) NOT NULL
);


--
-- Name: is_docpaths; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_docpaths (
    p1 character varying(100) NOT NULL,
    p2 character varying(100) DEFAULT NULL::character varying,
    p3 character varying(100) DEFAULT NULL::character varying,
    p4 character varying(100) DEFAULT NULL::character varying,
    p5 character varying(100) DEFAULT NULL::character varying,
    doctype character varying(20) NOT NULL
);


--
-- Name: is_docs; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_docs (
    id bigint NOT NULL,
    path character varying(200) DEFAULT NULL::character varying,
    keywords character varying(1000) DEFAULT NULL::character varying,
    title character varying(200) DEFAULT NULL::character varying,
    contribute bigint,
    upload bigint,
    owner bigint,
    status character varying(50) DEFAULT NULL::character varying,
    doctype character varying(20) DEFAULT 'info'::character varying,
    publisher bigint,
    audience bigint,
    istemplate boolean,
    uuid character varying(50) DEFAULT NULL::character varying,
    observer bigint,
    searchable boolean,
    pagetemplate character varying(100) DEFAULT NULL::character varying,
    skin character varying(100) DEFAULT NULL::character varying,
    subdocs jsonb,
    tags text[]
);


--
-- Name: COLUMN is_docs.subdocs; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_docs.subdocs IS 'JSON formatted list of subdocuments';


--
-- Name: COLUMN is_docs.tags; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_docs.tags IS 'text[]: tag_ids aus is_tags';


--
-- Name: is_docs_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_docs_id_seq
    START WITH 165
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_docs_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_docs_id_seq OWNED BY infoserver.is_docs.id;


--
-- Name: is_doctypes; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_doctypes (
    doctype character varying(50) NOT NULL,
    doctypecmt character varying(50) DEFAULT NULL::character varying,
    owner character varying(50) DEFAULT NULL::character varying,
    publisher character varying(50) DEFAULT NULL::character varying,
    contribute character varying(50) DEFAULT NULL::character varying,
    audience character varying(50) DEFAULT NULL::character varying,
    upload character varying(50) DEFAULT NULL::character varying,
    write character varying(50) DEFAULT NULL::character varying,
    initialstate character varying(50) DEFAULT NULL::character varying,
    observer character varying(50) DEFAULT NULL::character varying,
    active boolean DEFAULT true,
    pathtemplate character varying(100) DEFAULT NULL::character varying,
    skins character varying(1000) DEFAULT NULL::character varying,
    with_template boolean,
    in_menu boolean DEFAULT false NOT NULL
);


--
-- Name: is_grouplist; Type: VIEW; Schema: infoserver; Owner: -
--

CREATE VIEW infoserver.is_grouplist AS
 SELECT '1'::text AS gid,
    'ag'::text AS gtype,
    'public'::text AS name,
    'Öffentlich'::text AS descr
UNION
 SELECT '2'::text AS gid,
    'ag'::text AS gtype,
    'all'::text AS name,
    'Portal-BenutzerInnen'::text AS descr
UNION
 SELECT (is_usergroups.ugid)::text AS gid,
    'ug'::text AS gtype,
    is_usergroups.name,
    is_usergroups.descr
   FROM infoserver.is_usergroups
UNION
 SELECT (is_peergroups.pgid)::text AS gid,
    'pg'::text AS gtype,
    is_peergroups.name,
    is_peergroups.descr
   FROM infoserver.is_peergroups
UNION
 SELECT (is_users.pid)::text AS gid,
    'user'::text AS gtype,
    is_users.nickname AS name,
    is_users.nickname AS descr
   FROM infoserver.is_users;


--
-- Name: is_issues; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_issues (
    id text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    kind text DEFAULT 'issue'::text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    intro text DEFAULT ''::text NOT NULL,
    footer_title text DEFAULT ''::text NOT NULL,
    footer_text text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    locked boolean DEFAULT false NOT NULL
);


--
-- Name: is_journal; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_journal (
    id bigint NOT NULL,
    event_at timestamp with time zone DEFAULT now() NOT NULL,
    reftype character varying(50),
    reference character varying(100),
    eventtype character varying(100),
    eventid character varying(100),
    app_id character varying(50) DEFAULT 'portal'::character varying,
    user_id integer,
    msg text,
    changes text,
    signed boolean DEFAULT false
);


--
-- Name: is_journal_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_journal_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_journal_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_journal_id_seq OWNED BY infoserver.is_journal.id;


--
-- Name: is_linux_checklist; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_linux_checklist (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    email character varying(255) NOT NULL,
    confirm_token character varying(64) NOT NULL,
    confirmed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: is_loan; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_loan (
    id bigint NOT NULL,
    object bigint,
    count numeric(10,0) DEFAULT '1'::numeric NOT NULL,
    who bigint,
    received_from bigint,
    received_date date,
    passed_to bigint,
    passed_date date,
    state bigint,
    comment character varying(50) DEFAULT NULL::character varying
);


--
-- Name: is_logincounts; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_logincounts (
    userid bigint NOT NULL,
    count bigint NOT NULL,
    lastlogin date
);


--
-- Name: is_mailer; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_mailer (
    name character varying(50) NOT NULL,
    cmt character varying(100) DEFAULT NULL::character varying,
    sender character varying(50) DEFAULT NULL::character varying,
    receiver character varying(50) DEFAULT NULL::character varying,
    active boolean
);


--
-- Name: is_manual_tests; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_manual_tests (
    id integer NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    grp text DEFAULT ''::text NOT NULL,
    steps text DEFAULT ''::text NOT NULL,
    expected text DEFAULT ''::text NOT NULL,
    result text DEFAULT 'pending'::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    performed_by text DEFAULT ''::text NOT NULL,
    performed_at timestamp without time zone
);


--
-- Name: TABLE is_manual_tests; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_manual_tests IS 'Manuelle Funktionstests';


--
-- Name: COLUMN is_manual_tests.grp; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.grp IS 'Gruppe / Kategorie';


--
-- Name: COLUMN is_manual_tests.steps; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.steps IS 'Durchführungsschritte (Freitext)';


--
-- Name: COLUMN is_manual_tests.expected; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.expected IS 'Erwartetes Ergebnis';


--
-- Name: COLUMN is_manual_tests.result; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.result IS 'Testergebnis: pending | ok | fail';


--
-- Name: COLUMN is_manual_tests.notes; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.notes IS 'Abweichungen, Bemerkungen';


--
-- Name: COLUMN is_manual_tests.performed_by; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.performed_by IS 'Wer den Test durchgeführt hat';


--
-- Name: COLUMN is_manual_tests.performed_at; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_manual_tests.performed_at IS 'Zeitpunkt der Durchführung (NULL = noch nicht durchgeführt)';


--
-- Name: is_manual_tests_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_manual_tests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_manual_tests_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_manual_tests_id_seq OWNED BY infoserver.is_manual_tests.id;


--
-- Name: is_material_kinds; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_material_kinds (
    id bigint NOT NULL,
    value bigint NOT NULL,
    name character varying(50) NOT NULL,
    comment character varying(50) DEFAULT NULL::character varying
);


--
-- Name: is_minutes; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_minutes (
    id text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    meeting_date date,
    participants jsonb DEFAULT '[]'::jsonb NOT NULL,
    intro text DEFAULT ''::text NOT NULL,
    footer_title text DEFAULT ''::text NOT NULL,
    footer_text text DEFAULT ''::text NOT NULL,
    kind text DEFAULT 'sitzung'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    locked boolean DEFAULT false NOT NULL
);


--
-- Name: is_msg_whitelist; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_msg_whitelist (
    id bigint NOT NULL,
    receiver bigint NOT NULL,
    sender bigint NOT NULL,
    way character varying(50) DEFAULT NULL::character varying,
    what character varying(50) NOT NULL
);


--
-- Name: is_msg_whitelist_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_msg_whitelist_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_msg_whitelist_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_msg_whitelist_id_seq OWNED BY infoserver.is_msg_whitelist.id;


--
-- Name: is_pgmembers; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_pgmembers (
    id bigint NOT NULL,
    ugid bigint,
    pgid bigint,
    roles character varying(50) DEFAULT NULL::character varying,
    privileges bigint
);


--
-- Name: is_my_pgmembers; Type: VIEW; Schema: infoserver; Owner: -
--

CREATE VIEW infoserver.is_my_pgmembers AS
 SELECT pgid,
    ugid,
    roles,
    privileges
   FROM infoserver.is_pgmembers;


--
-- Name: is_ugmembers; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_ugmembers (
    id bigint NOT NULL,
    ugid bigint,
    userid bigint,
    roles character varying(50) DEFAULT NULL::character varying,
    privileges bigint
);


--
-- Name: is_my_ugmembers; Type: VIEW; Schema: infoserver; Owner: -
--

CREATE VIEW infoserver.is_my_ugmembers AS
 SELECT ugid,
    userid,
    roles,
    privileges
   FROM infoserver.is_ugmembers;


--
-- Name: is_ou; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_ou (
    ouid bigint NOT NULL,
    name character varying(80) NOT NULL,
    name2 character varying(40) DEFAULT NULL::character varying,
    nickname character varying(100) NOT NULL,
    symbol character varying(100) NOT NULL,
    descr character varying(1000) DEFAULT NULL::character varying,
    street character varying(50) DEFAULT NULL::character varying,
    zipcode character varying(10) DEFAULT NULL::character varying,
    city character varying(50) DEFAULT NULL::character varying,
    country character varying(20) DEFAULT NULL::character varying,
    oukind character varying(30) DEFAULT NULL::character varying,
    selector character varying(100) DEFAULT NULL::character varying,
    parentunit bigint,
    postbox character varying(30) DEFAULT NULL::character varying,
    contact character varying(100) DEFAULT NULL::character varying,
    phone1 character varying(20) DEFAULT NULL::character varying,
    mobile1 character varying(20) DEFAULT NULL::character varying,
    fax1 character varying(20) DEFAULT NULL::character varying,
    email1 character varying(50) DEFAULT NULL::character varying,
    www character varying(100) DEFAULT NULL::character varying,
    note character varying(2000) DEFAULT NULL::character varying,
    phone2 character varying(30) DEFAULT NULL::character varying,
    mobile2 character varying(50) DEFAULT NULL::character varying,
    email2 character varying(50) DEFAULT NULL::character varying,
    owner character varying(50) DEFAULT NULL::character varying,
    viewer character varying(50) DEFAULT NULL::character varying,
    uuid character varying(100) DEFAULT NULL::character varying,
    bank character varying(100) DEFAULT NULL::character varying,
    iban character varying(100) DEFAULT NULL::character varying,
    bic character varying(100) DEFAULT NULL::character varying,
    ustid character varying(100) DEFAULT NULL::character varying,
    steuernr character varying(100) DEFAULT NULL::character varying,
    creditorid bigint,
    debitorid bigint,
    tags text[] DEFAULT '{}'::text[] NOT NULL
);


--
-- Name: is_ou_ouid_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_ou_ouid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_ou_ouid_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_ou_ouid_seq OWNED BY infoserver.is_ou.ouid;


--
-- Name: is_page_shares; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_page_shares (
    id bigint NOT NULL,
    doc_path character varying(200) NOT NULL,
    token_hash character(64) NOT NULL,
    created_by bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    revoked boolean DEFAULT false NOT NULL,
    last_access timestamp with time zone,
    access_count integer DEFAULT 0 NOT NULL,
    writable boolean DEFAULT false NOT NULL,
    password_hash character varying(200),
    subpath character varying(500),
    label character varying(200),
    token_enc text,
    password_enc text
);


--
-- Name: is_page_shares_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_page_shares_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_page_shares_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_page_shares_id_seq OWNED BY infoserver.is_page_shares.id;


--
-- Name: is_peergroups_pgid_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_peergroups_pgid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_peergroups_pgid_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_peergroups_pgid_seq OWNED BY infoserver.is_peergroups.pgid;


--
-- Name: is_person_ou; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_person_ou (
    id bigint NOT NULL,
    person_id bigint NOT NULL,
    ou_id bigint NOT NULL,
    function character varying(200),
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: is_person_ou_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_person_ou_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_person_ou_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_person_ou_id_seq OWNED BY infoserver.is_person_ou.id;


--
-- Name: is_person_select_presets; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_person_select_presets (
    preset_id bigint NOT NULL,
    name character varying(100) NOT NULL,
    params jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: is_person_select_presets_preset_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_person_select_presets_preset_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_person_select_presets_preset_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_person_select_presets_preset_id_seq OWNED BY infoserver.is_person_select_presets.preset_id;


--
-- Name: is_persons; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_persons (
    pid bigint NOT NULL,
    name character varying(40) NOT NULL,
    firstname character varying(30) DEFAULT NULL::character varying,
    middlename character varying(30) DEFAULT NULL::character varying,
    title character varying(20) DEFAULT NULL::character varying,
    displayname character varying(100) NOT NULL,
    postbox character varying(30) DEFAULT NULL::character varying,
    birthdate date,
    phone1 character varying(20) DEFAULT NULL::character varying,
    mobile1 character varying(20) DEFAULT NULL::character varying,
    fax1 character varying(20) DEFAULT NULL::character varying,
    email1 character varying(50) DEFAULT NULL::character varying,
    www character varying(100) DEFAULT NULL::character varying,
    note character varying(2000) DEFAULT NULL::character varying,
    street character varying(50) DEFAULT NULL::character varying,
    zipcode character varying(10) DEFAULT NULL::character varying,
    city character varying(50) DEFAULT NULL::character varying,
    country character varying(20) DEFAULT NULL::character varying,
    phone2 character varying(30) DEFAULT NULL::character varying,
    mobile2 character varying(50) DEFAULT NULL::character varying,
    email2 character varying(50) DEFAULT NULL::character varying,
    sex character(1) DEFAULT NULL::bpchar,
    uuid character varying(50) DEFAULT NULL::character varying,
    creditorid bigint,
    debitorid bigint,
    iban character varying(30) DEFAULT NULL::character varying,
    ibans character varying(200) DEFAULT NULL::character varying,
    photo bytea,
    tags text[]
);


--
-- Name: COLUMN is_persons.tags; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_persons.tags IS 'text[]: tag_ids aus is_tags';


--
-- Name: is_persons_pid_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_persons_pid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_pgmembers_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_pgmembers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_pgmembers_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_pgmembers_id_seq OWNED BY infoserver.is_pgmembers.id;


--
-- Name: is_poll_votes; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_poll_votes (
    id bigint NOT NULL,
    poll_uuid character varying(100) DEFAULT NULL::character varying,
    email character varying(100) DEFAULT NULL::character varying,
    uid bigint,
    votes character varying(5000) DEFAULT NULL::character varying
);


--
-- Name: TABLE is_poll_votes; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_poll_votes IS 'Poll contributions';


--
-- Name: is_poll_votes_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_poll_votes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_poll_votes_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_poll_votes_id_seq OWNED BY infoserver.is_poll_votes.id;


--
-- Name: is_polls; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_polls (
    uuid character varying(100) NOT NULL,
    title character varying(200) DEFAULT NULL::character varying,
    description character varying(2000) DEFAULT NULL::character varying,
    audience bigint,
    contribute bigint,
    date_start timestamp with time zone,
    date_end timestamp with time zone,
    choices character varying(10000) DEFAULT NULL::character varying
);


--
-- Name: TABLE is_polls; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_polls IS 'Polls configuration';


--
-- Name: is_posts; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_posts (
    id bigint NOT NULL,
    threadid character varying(50) NOT NULL,
    referencepostid character varying(50) DEFAULT NULL::character varying,
    postid character varying(50) NOT NULL,
    emoticon character varying(50) DEFAULT NULL::character varying,
    "timestamp" timestamp with time zone NOT NULL,
    headline character varying(100) DEFAULT NULL::character varying,
    text character varying(11000) DEFAULT NULL::character varying,
    author bigint NOT NULL,
    kind character varying(50) DEFAULT NULL::character varying,
    attachments character varying(1000) DEFAULT NULL::character varying,
    likes character varying(50) DEFAULT NULL::character varying,
    dislikes character varying(500) DEFAULT NULL::character varying,
    agree character varying(500) DEFAULT NULL::character varying,
    disagree character varying(500) DEFAULT NULL::character varying,
    publisher_editable boolean,
    contributor_editable boolean,
    status character varying(50) DEFAULT NULL::character varying,
    type character varying(50) DEFAULT NULL::character varying,
    change boolean,
    diff character varying(500) DEFAULT NULL::character varying
);


--
-- Name: is_posts_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_posts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_posts_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_posts_id_seq OWNED BY infoserver.is_posts.id;


--
-- Name: is_privileges; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_privileges (
    name character varying(50) DEFAULT NULL::character varying NOT NULL,
    descr character varying(1000) DEFAULT NULL::character varying
);


--
-- Name: is_processors; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_processors (
    processor character varying(100) NOT NULL,
    needpriv character varying(30) DEFAULT ''::character varying NOT NULL,
    description character varying(2000)
);


--
-- Name: is_queries; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_queries (
    id bigint NOT NULL,
    name character varying(50) NOT NULL,
    query character varying(2000) NOT NULL,
    cmt character varying(1000) DEFAULT NULL::character varying,
    read bigint,
    admin bigint
);


--
-- Name: is_schema_migrations; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_schema_migrations (
    id integer NOT NULL,
    name text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: is_schema_migrations_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_schema_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_schema_migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_schema_migrations_id_seq OWNED BY infoserver.is_schema_migrations.id;


--
-- Name: is_search_dictionary; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_dictionary (
    id bigint NOT NULL,
    word character varying(50) NOT NULL,
    base character varying(50) DEFAULT NULL::character varying,
    alias character varying(100) DEFAULT NULL::character varying,
    ignore boolean DEFAULT false
);


--
-- Name: is_search_dictionary_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_search_dictionary_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_search_dictionary_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_search_dictionary_id_seq OWNED BY infoserver.is_search_dictionary.id;


--
-- Name: is_search_exclude_patterns; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_exclude_patterns (
    id bigint NOT NULL,
    pattern character varying(100) DEFAULT NULL::character varying
);


--
-- Name: is_search_exclude_patterns_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_search_exclude_patterns_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_search_exclude_patterns_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_search_exclude_patterns_id_seq OWNED BY infoserver.is_search_exclude_patterns.id;


--
-- Name: is_search_exclude_words; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_exclude_words (
    id bigint NOT NULL,
    pattern character varying(100) DEFAULT NULL::character varying
);


--
-- Name: is_search_exclude_words_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_search_exclude_words_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_search_exclude_words_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_search_exclude_words_id_seq OWNED BY infoserver.is_search_exclude_words.id;


--
-- Name: is_search_include_words; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_include_words (
    id bigint NOT NULL,
    pattern character varying(100) DEFAULT NULL::character varying
);


--
-- Name: is_search_include_words_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_search_include_words_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_search_include_words_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_search_include_words_id_seq OWNED BY infoserver.is_search_include_words.id;


--
-- Name: is_search_index; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_index (
    id bigint NOT NULL,
    url text NOT NULL,
    doc_path text,
    title text DEFAULT ''::text NOT NULL,
    keywords text DEFAULT ''::text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    tsv tsvector GENERATED ALWAYS AS (((setweight(to_tsvector('german'::regconfig, COALESCE(title, ''::text)), 'A'::"char") || setweight(to_tsvector('german'::regconfig, COALESCE(keywords, ''::text)), 'B'::"char")) || setweight(to_tsvector('german'::regconfig, COALESCE(body, ''::text)), 'C'::"char"))) STORED,
    file_type text,
    indexed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: is_search_index_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_search_index_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_search_index_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_search_index_id_seq OWNED BY infoserver.is_search_index.id;


--
-- Name: is_search_pages; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_pages (
    number bigint,
    read bigint,
    write bigint,
    contribute bigint,
    url character varying(240) DEFAULT NULL::character varying,
    title character varying(240) DEFAULT NULL::character varying,
    "desc" character varying(1000) DEFAULT NULL::character varying
);


--
-- Name: is_search_paths; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_paths (
    pathhash character varying(40) NOT NULL,
    pathid character varying(10) DEFAULT NULL::character varying,
    cachename character varying(20) DEFAULT NULL::character varying,
    pagehash character varying(40) DEFAULT NULL::character varying,
    pageurl character varying(250) DEFAULT NULL::character varying,
    keywords character varying(1000) DEFAULT NULL::character varying,
    description character varying(200) DEFAULT NULL::character varying,
    title character varying(200) DEFAULT NULL::character varying,
    audience character varying(10) DEFAULT NULL::character varying,
    publisher character varying(10) DEFAULT NULL::character varying,
    owner character varying(10) DEFAULT NULL::character varying,
    observer character varying(10) DEFAULT NULL::character varying
);


--
-- Name: is_search_words; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_search_words (
    id bigint NOT NULL,
    path character varying(240) NOT NULL,
    hits character varying(2000) DEFAULT NULL::character varying
);


--
-- Name: is_search_words_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_search_words_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_search_words_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_search_words_id_seq OWNED BY infoserver.is_search_words.id;


--
-- Name: is_sessions; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_sessions (
    sid character varying(64) NOT NULL,
    userid bigint,
    lang character varying(10) DEFAULT 'de'::character varying,
    fullname character varying(200),
    nickname character varying(100),
    email1 character varying(200),
    groups text,
    privileges text,
    expires_at bigint,
    memory jsonb DEFAULT '{}'::jsonb
);


--
-- Name: is_shares; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_shares (
    share_id integer NOT NULL,
    nc_name character varying(200) NOT NULL,
    auth_type character varying(10) DEFAULT 'link'::character varying NOT NULL,
    nc_url character varying(500) NOT NULL,
    token character varying(200) NOT NULL,
    nc_path character varying(500) DEFAULT '/'::character varying NOT NULL,
    password character varying(500),
    localname character varying(200) NOT NULL,
    language character varying(10) DEFAULT 'de'::character varying NOT NULL,
    sync_interval_min integer DEFAULT 60 NOT NULL,
    last_sync timestamp without time zone,
    sync_ok boolean,
    sync_msg text,
    enabled boolean DEFAULT true NOT NULL,
    audience integer,
    owner integer,
    publisher integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    sync_direction character varying(10) DEFAULT 'down'::character varying NOT NULL,
    CONSTRAINT nc_shares_sync_direction_check CHECK (((sync_direction)::text = ANY (ARRAY[('down'::character varying)::text, ('both'::character varying)::text])))
);


--
-- Name: TABLE is_shares; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_shares IS 'Nextcloud-Shares die per lftp in works/content/de/nc.<localname> synchronisiert werden';


--
-- Name: COLUMN is_shares.auth_type; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.auth_type IS 'link = öffentlicher Share-Link, user = NC-Benutzer-Authentifizierung';


--
-- Name: COLUMN is_shares.token; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.token IS 'Share-Token (auth_type=link) oder NC-Benutzername (auth_type=user)';


--
-- Name: COLUMN is_shares.nc_path; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.nc_path IS 'Pfad im NC (nur auth_type=user), z.B. /IBV/Dokumente';


--
-- Name: COLUMN is_shares.password; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.password IS 'base64-kodiertes Passwort';


--
-- Name: COLUMN is_shares.localname; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.localname IS 'Lokales Verzeichnis-Suffix: works/content/de/nc.<localname>';


--
-- Name: COLUMN is_shares.audience; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.audience IS 'is_docs audience: Gruppen-ID mit Lesezugriff';


--
-- Name: COLUMN is_shares.owner; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.owner IS 'is_docs owner (OwnerAccount aus server.ini)';


--
-- Name: COLUMN is_shares.publisher; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_shares.publisher IS 'is_docs publisher (anleger-Gruppe)';


--
-- Name: is_shares_share_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_shares_share_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_shares_share_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_shares_share_id_seq OWNED BY infoserver.is_shares.share_id;


--
-- Name: is_sidekicks; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_sidekicks (
    id bigint NOT NULL,
    uuid character varying(50) DEFAULT NULL::character varying,
    h1 character varying(100) DEFAULT NULL::character varying,
    h2 character varying(100) DEFAULT NULL::character varying,
    text character varying(2000) DEFAULT NULL::character varying,
    insertprocessor character varying(100) DEFAULT NULL::character varying,
    picturefile character varying(200) DEFAULT NULL::character varying,
    bgpicturefile character varying(200) DEFAULT NULL::character varying,
    class character varying(100) DEFAULT NULL::character varying,
    language character varying(10) NOT NULL,
    active boolean NOT NULL,
    "position" bigint,
    publisher bigint,
    viewer bigint,
    selector character varying(50) DEFAULT NULL::character varying
);


--
-- Name: is_sidekicks_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_sidekicks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_sidekicks_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_sidekicks_id_seq OWNED BY infoserver.is_sidekicks.id;


--
-- Name: is_skins; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_skins (
    uuid character varying(50) NOT NULL,
    skin character varying(100) DEFAULT NULL::character varying,
    pagetemplate character varying(100) DEFAULT NULL::character varying,
    cmt_skin character varying(100) DEFAULT NULL::character varying,
    cmt_pagetemplate character varying(100) DEFAULT NULL::character varying,
    id character varying(100) DEFAULT NULL::character varying
);


--
-- Name: TABLE is_skins; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_skins IS 'Definition of skins and page templates';


--
-- Name: is_symbols; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_symbols (
    id bigint NOT NULL,
    realm character varying(50) DEFAULT NULL::character varying,
    symbol character varying(50) DEFAULT NULL::character varying,
    numvalue bigint,
    textvalue character varying(50) DEFAULT NULL::character varying,
    text character varying(1000) DEFAULT NULL::character varying,
    "position" bigint DEFAULT '1'::bigint NOT NULL,
    cmt character varying(1000) DEFAULT NULL::character varying,
    help character varying(1000) DEFAULT NULL::character varying
);


--
-- Name: is_symbols_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_symbols_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_symbols_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_symbols_id_seq OWNED BY infoserver.is_symbols.id;


--
-- Name: is_tag_categories; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_tag_categories (
    category_id character varying(50) NOT NULL,
    label character varying(200) NOT NULL,
    descr character varying(500) DEFAULT NULL::character varying,
    color character varying(7) DEFAULT '#6b7280'::character varying,
    sortkey integer DEFAULT 0
);


--
-- Name: TABLE is_tag_categories; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_tag_categories IS 'Kategorien für den Tag-Katalog';


--
-- Name: COLUMN is_tag_categories.category_id; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_tag_categories.category_id IS 'Eindeutige ID, z.B. skill, interest, org';


--
-- Name: COLUMN is_tag_categories.color; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_tag_categories.color IS 'Hex-Farbe für Chip-Darstellung, z.B. #3b82f6';


--
-- Name: is_tags; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_tags (
    tag_id character varying(100) NOT NULL,
    label character varying(200) NOT NULL,
    category character varying(50) NOT NULL,
    descr character varying(500) DEFAULT NULL::character varying,
    sortkey integer DEFAULT 0
);


--
-- Name: TABLE is_tags; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON TABLE infoserver.is_tags IS 'Tag-Katalog';


--
-- Name: COLUMN is_tags.tag_id; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_tags.tag_id IS 'Eindeutige textuelle ID, z.B. skill.python';


--
-- Name: COLUMN is_tags.category; Type: COMMENT; Schema: infoserver; Owner: -
--

COMMENT ON COLUMN infoserver.is_tags.category IS 'FK auf is_tag_categories.category_id';


--
-- Name: is_task_signups; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_task_signups (
    task_id uuid NOT NULL,
    person_id bigint NOT NULL,
    signed_up_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: is_tasks; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    docdir text NOT NULL,
    title text NOT NULL,
    description text,
    due_date date,
    signal_token text,
    signal_active boolean,
    signal_value text,
    signal_updated_at timestamp with time zone,
    signal_stale_after interval DEFAULT '48:00:00'::interval NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ugid bigint NOT NULL
);


--
-- Name: is_teasers; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_teasers (
    id bigint NOT NULL,
    uuid character varying(50) DEFAULT NULL::character varying,
    h1 character varying(100) DEFAULT NULL::character varying,
    h2 character varying(100) DEFAULT NULL::character varying,
    text character varying(2000) DEFAULT NULL::character varying,
    picturefile character varying(200) DEFAULT NULL::character varying,
    bgpicturefile character varying(200) DEFAULT NULL::character varying,
    class character varying(100) DEFAULT NULL::character varying,
    language character varying(10) NOT NULL,
    active boolean NOT NULL,
    "position" bigint,
    publisher bigint,
    viewer bigint,
    selector character varying(50) DEFAULT NULL::character varying
);


--
-- Name: is_teasers_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_teasers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_teasers_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_teasers_id_seq OWNED BY infoserver.is_teasers.id;


--
-- Name: is_texts; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_texts (
    symbol text NOT NULL,
    language text NOT NULL,
    text text DEFAULT NULL::character varying
);


--
-- Name: is_threads; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_threads (
    threadid character varying(50) NOT NULL,
    created timestamp with time zone,
    deadline timestamp with time zone,
    kind character varying(50) DEFAULT NULL::character varying,
    priority character varying(50) DEFAULT NULL::character varying,
    status character varying(50) DEFAULT NULL::character varying
);


--
-- Name: is_todo; Type: TABLE; Schema: infoserver; Owner: -
--

CREATE TABLE infoserver.is_todo (
    id bigint NOT NULL,
    owner bigint,
    responsible bigint,
    responsible2 bigint,
    text character varying(3000) DEFAULT NULL::character varying,
    date date,
    duedate date,
    donedate date,
    result character varying(2000) DEFAULT NULL::character varying,
    state bigint DEFAULT '0'::bigint NOT NULL,
    observer bigint,
    requester bigint,
    issue bigint,
    priority bigint,
    relorder bigint,
    customer character varying(50) DEFAULT NULL::character varying,
    project character varying(50) DEFAULT NULL::character varying,
    milestone character varying(50) DEFAULT NULL::character varying,
    donetext character varying(2000) DEFAULT NULL::character varying,
    uuid character varying(50) DEFAULT NULL::character varying,
    chunk_id text,
    tags text[] DEFAULT '{}'::text[] NOT NULL
);


--
-- Name: is_todo_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_todo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_todo_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_todo_id_seq OWNED BY infoserver.is_todo.id;


--
-- Name: is_ugmembers_id_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_ugmembers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_ugmembers_id_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_ugmembers_id_seq OWNED BY infoserver.is_ugmembers.id;


--
-- Name: is_usergroups_ugid_seq; Type: SEQUENCE; Schema: infoserver; Owner: -
--

CREATE SEQUENCE infoserver.is_usergroups_ugid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: is_usergroups_ugid_seq; Type: SEQUENCE OWNED BY; Schema: infoserver; Owner: -
--

ALTER SEQUENCE infoserver.is_usergroups_ugid_seq OWNED BY infoserver.is_usergroups.ugid;


--
-- Name: is_adminmsg id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_adminmsg ALTER COLUMN id SET DEFAULT nextval('infoserver.is_adminmsg_id_seq'::regclass);


--
-- Name: is_docs id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_docs ALTER COLUMN id SET DEFAULT nextval('infoserver.is_docs_id_seq'::regclass);


--
-- Name: is_journal id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_journal ALTER COLUMN id SET DEFAULT nextval('infoserver.is_journal_id_seq'::regclass);


--
-- Name: is_manual_tests id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_manual_tests ALTER COLUMN id SET DEFAULT nextval('infoserver.is_manual_tests_id_seq'::regclass);


--
-- Name: is_msg_whitelist id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_msg_whitelist ALTER COLUMN id SET DEFAULT nextval('infoserver.is_msg_whitelist_id_seq'::regclass);


--
-- Name: is_ou ouid; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_ou ALTER COLUMN ouid SET DEFAULT nextval('infoserver.is_ou_ouid_seq'::regclass);


--
-- Name: is_page_shares id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_page_shares ALTER COLUMN id SET DEFAULT nextval('infoserver.is_page_shares_id_seq'::regclass);


--
-- Name: is_peergroups pgid; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_peergroups ALTER COLUMN pgid SET DEFAULT nextval('infoserver.is_peergroups_pgid_seq'::regclass);


--
-- Name: is_person_ou id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_ou ALTER COLUMN id SET DEFAULT nextval('infoserver.is_person_ou_id_seq'::regclass);


--
-- Name: is_person_select_presets preset_id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_select_presets ALTER COLUMN preset_id SET DEFAULT nextval('infoserver.is_person_select_presets_preset_id_seq'::regclass);


--
-- Name: is_pgmembers id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_pgmembers ALTER COLUMN id SET DEFAULT nextval('infoserver.is_pgmembers_id_seq'::regclass);


--
-- Name: is_poll_votes id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_poll_votes ALTER COLUMN id SET DEFAULT nextval('infoserver.is_poll_votes_id_seq'::regclass);


--
-- Name: is_posts id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_posts ALTER COLUMN id SET DEFAULT nextval('infoserver.is_posts_id_seq'::regclass);


--
-- Name: is_schema_migrations id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_schema_migrations ALTER COLUMN id SET DEFAULT nextval('infoserver.is_schema_migrations_id_seq'::regclass);


--
-- Name: is_search_dictionary id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_dictionary ALTER COLUMN id SET DEFAULT nextval('infoserver.is_search_dictionary_id_seq'::regclass);


--
-- Name: is_search_exclude_patterns id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_exclude_patterns ALTER COLUMN id SET DEFAULT nextval('infoserver.is_search_exclude_patterns_id_seq'::regclass);


--
-- Name: is_search_exclude_words id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_exclude_words ALTER COLUMN id SET DEFAULT nextval('infoserver.is_search_exclude_words_id_seq'::regclass);


--
-- Name: is_search_include_words id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_include_words ALTER COLUMN id SET DEFAULT nextval('infoserver.is_search_include_words_id_seq'::regclass);


--
-- Name: is_search_index id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_index ALTER COLUMN id SET DEFAULT nextval('infoserver.is_search_index_id_seq'::regclass);


--
-- Name: is_search_words id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_words ALTER COLUMN id SET DEFAULT nextval('infoserver.is_search_words_id_seq'::regclass);


--
-- Name: is_shares share_id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_shares ALTER COLUMN share_id SET DEFAULT nextval('infoserver.is_shares_share_id_seq'::regclass);


--
-- Name: is_sidekicks id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_sidekicks ALTER COLUMN id SET DEFAULT nextval('infoserver.is_sidekicks_id_seq'::regclass);


--
-- Name: is_symbols id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_symbols ALTER COLUMN id SET DEFAULT nextval('infoserver.is_symbols_id_seq'::regclass);


--
-- Name: is_teasers id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_teasers ALTER COLUMN id SET DEFAULT nextval('infoserver.is_teasers_id_seq'::regclass);


--
-- Name: is_todo id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_todo ALTER COLUMN id SET DEFAULT nextval('infoserver.is_todo_id_seq'::regclass);


--
-- Name: is_ugmembers id; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_ugmembers ALTER COLUMN id SET DEFAULT nextval('infoserver.is_ugmembers_id_seq'::regclass);


--
-- Name: is_usergroups ugid; Type: DEFAULT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_usergroups ALTER COLUMN ugid SET DEFAULT nextval('infoserver.is_usergroups_ugid_seq'::regclass);


--
-- Name: is_adminmsg idx_16636_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_adminmsg
    ADD CONSTRAINT idx_16636_primary PRIMARY KEY (id);


--
-- Name: is_config idx_16641_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_config
    ADD CONSTRAINT idx_16641_primary PRIMARY KEY (symbol);


--
-- Name: is_countries idx_16646_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_countries
    ADD CONSTRAINT idx_16646_primary PRIMARY KEY (id);


--
-- Name: is_docpaths idx_16649_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_docpaths
    ADD CONSTRAINT idx_16649_primary PRIMARY KEY (doctype);


--
-- Name: is_docs idx_16658_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_docs
    ADD CONSTRAINT idx_16658_primary PRIMARY KEY (id);


--
-- Name: is_doctypes idx_16672_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_doctypes
    ADD CONSTRAINT idx_16672_primary PRIMARY KEY (doctype);


--
-- Name: is_loan idx_16695_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_loan
    ADD CONSTRAINT idx_16695_primary PRIMARY KEY (id);


--
-- Name: is_logincounts idx_16700_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_logincounts
    ADD CONSTRAINT idx_16700_primary PRIMARY KEY (userid);


--
-- Name: is_mailer idx_16703_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_mailer
    ADD CONSTRAINT idx_16703_primary PRIMARY KEY (name);


--
-- Name: is_material_kinds idx_16709_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_material_kinds
    ADD CONSTRAINT idx_16709_primary PRIMARY KEY (id);


--
-- Name: is_msg_whitelist idx_16714_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_msg_whitelist
    ADD CONSTRAINT idx_16714_primary PRIMARY KEY (id);


--
-- Name: is_ou idx_16720_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_ou
    ADD CONSTRAINT idx_16720_primary PRIMARY KEY (ouid);


--
-- Name: is_peergroups idx_16758_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_peergroups
    ADD CONSTRAINT idx_16758_primary PRIMARY KEY (pgid);


--
-- Name: is_persons idx_16768_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_persons
    ADD CONSTRAINT idx_16768_primary PRIMARY KEY (pid);


--
-- Name: is_pgmembers idx_16795_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_pgmembers
    ADD CONSTRAINT idx_16795_primary PRIMARY KEY (id);


--
-- Name: is_polls idx_16800_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_polls
    ADD CONSTRAINT idx_16800_primary PRIMARY KEY (uuid);


--
-- Name: is_poll_votes idx_16809_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_poll_votes
    ADD CONSTRAINT idx_16809_primary PRIMARY KEY (id);


--
-- Name: is_posts idx_16819_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_posts
    ADD CONSTRAINT idx_16819_primary PRIMARY KEY (id);


--
-- Name: is_queries idx_16845_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_queries
    ADD CONSTRAINT idx_16845_primary PRIMARY KEY (id);


--
-- Name: is_search_dictionary idx_16852_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_dictionary
    ADD CONSTRAINT idx_16852_primary PRIMARY KEY (id);


--
-- Name: is_search_exclude_patterns idx_16860_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_exclude_patterns
    ADD CONSTRAINT idx_16860_primary PRIMARY KEY (id);


--
-- Name: is_search_exclude_words idx_16866_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_exclude_words
    ADD CONSTRAINT idx_16866_primary PRIMARY KEY (id);


--
-- Name: is_search_include_words idx_16872_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_include_words
    ADD CONSTRAINT idx_16872_primary PRIMARY KEY (id);


--
-- Name: is_search_paths idx_16885_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_paths
    ADD CONSTRAINT idx_16885_primary PRIMARY KEY (pathhash);


--
-- Name: is_search_words idx_16902_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_words
    ADD CONSTRAINT idx_16902_primary PRIMARY KEY (id);


--
-- Name: is_sidekicks idx_16910_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_sidekicks
    ADD CONSTRAINT idx_16910_primary PRIMARY KEY (id);


--
-- Name: is_skins idx_16925_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_skins
    ADD CONSTRAINT idx_16925_primary PRIMARY KEY (uuid);


--
-- Name: is_symbols idx_16935_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_symbols
    ADD CONSTRAINT idx_16935_primary PRIMARY KEY (id);


--
-- Name: is_teasers idx_16948_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_teasers
    ADD CONSTRAINT idx_16948_primary PRIMARY KEY (id);


--
-- Name: is_texts idx_16962_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_texts
    ADD CONSTRAINT idx_16962_primary PRIMARY KEY (symbol, language);


--
-- Name: is_threads idx_16968_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_threads
    ADD CONSTRAINT idx_16968_primary PRIMARY KEY (threadid);


--
-- Name: is_todo idx_16975_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_todo
    ADD CONSTRAINT idx_16975_primary PRIMARY KEY (id);


--
-- Name: is_ugmembers idx_16990_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_ugmembers
    ADD CONSTRAINT idx_16990_primary PRIMARY KEY (id);


--
-- Name: is_usergroups idx_16996_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_usergroups
    ADD CONSTRAINT idx_16996_primary PRIMARY KEY (ugid);


--
-- Name: is_users idx_17009_primary; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_users
    ADD CONSTRAINT idx_17009_primary PRIMARY KEY (pid);


--
-- Name: is_appointments is_appointments_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_appointments
    ADD CONSTRAINT is_appointments_pkey PRIMARY KEY (id);


--
-- Name: is_comlogs is_comlogs_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_comlogs
    ADD CONSTRAINT is_comlogs_pkey PRIMARY KEY (id);


--
-- Name: is_docs is_docs_path_key; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_docs
    ADD CONSTRAINT is_docs_path_key UNIQUE (path);


--
-- Name: is_issues is_issues_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_issues
    ADD CONSTRAINT is_issues_pkey PRIMARY KEY (id);


--
-- Name: is_journal is_journal_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_journal
    ADD CONSTRAINT is_journal_pkey PRIMARY KEY (id);


--
-- Name: is_linux_checklist is_linux_checklist_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_linux_checklist
    ADD CONSTRAINT is_linux_checklist_pkey PRIMARY KEY (id);


--
-- Name: is_manual_tests is_manual_tests_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_manual_tests
    ADD CONSTRAINT is_manual_tests_pkey PRIMARY KEY (id);


--
-- Name: is_page_shares is_page_shares_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_page_shares
    ADD CONSTRAINT is_page_shares_pkey PRIMARY KEY (id);


--
-- Name: is_page_shares is_page_shares_token_hash_key; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_page_shares
    ADD CONSTRAINT is_page_shares_token_hash_key UNIQUE (token_hash);


--
-- Name: is_person_ou is_person_ou_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_ou
    ADD CONSTRAINT is_person_ou_pkey PRIMARY KEY (id);


--
-- Name: is_person_select_presets is_person_select_presets_name_key; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_select_presets
    ADD CONSTRAINT is_person_select_presets_name_key UNIQUE (name);


--
-- Name: is_person_select_presets is_person_select_presets_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_select_presets
    ADD CONSTRAINT is_person_select_presets_pkey PRIMARY KEY (preset_id);


--
-- Name: is_privileges is_privileges_unique; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_privileges
    ADD CONSTRAINT is_privileges_unique UNIQUE (name);


--
-- Name: is_processors is_processors_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_processors
    ADD CONSTRAINT is_processors_pkey PRIMARY KEY (processor);


--
-- Name: is_schema_migrations is_schema_migrations_name_key; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_schema_migrations
    ADD CONSTRAINT is_schema_migrations_name_key UNIQUE (name);


--
-- Name: is_schema_migrations is_schema_migrations_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_schema_migrations
    ADD CONSTRAINT is_schema_migrations_pkey PRIMARY KEY (id);


--
-- Name: is_search_index is_search_index_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_search_index
    ADD CONSTRAINT is_search_index_pkey PRIMARY KEY (id);


--
-- Name: is_sessions is_sessions_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_sessions
    ADD CONSTRAINT is_sessions_pkey PRIMARY KEY (sid);


--
-- Name: is_tag_categories is_tag_categories_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_tag_categories
    ADD CONSTRAINT is_tag_categories_pkey PRIMARY KEY (category_id);


--
-- Name: is_tags is_tags_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_tags
    ADD CONSTRAINT is_tags_pkey PRIMARY KEY (tag_id);


--
-- Name: is_task_signups is_task_signups_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_task_signups
    ADD CONSTRAINT is_task_signups_pkey PRIMARY KEY (task_id, person_id);


--
-- Name: is_tasks is_tasks_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_tasks
    ADD CONSTRAINT is_tasks_pkey PRIMARY KEY (id);


--
-- Name: is_tasks is_tasks_signal_token_key; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_tasks
    ADD CONSTRAINT is_tasks_signal_token_key UNIQUE (signal_token);


--
-- Name: is_shares nc_shares_localname_key; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_shares
    ADD CONSTRAINT nc_shares_localname_key UNIQUE (localname);


--
-- Name: is_shares nc_shares_pkey; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_shares
    ADD CONSTRAINT nc_shares_pkey PRIMARY KEY (share_id);


--
-- Name: is_chunk_refs pk_is_chunk_refs; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_chunk_refs
    ADD CONSTRAINT pk_is_chunk_refs PRIMARY KEY (container_type, container_id, chunk_id);


--
-- Name: is_chunks pk_is_chunks; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_chunks
    ADD CONSTRAINT pk_is_chunks PRIMARY KEY (id);


--
-- Name: is_minutes pk_is_minutes; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_minutes
    ADD CONSTRAINT pk_is_minutes PRIMARY KEY (id);


--
-- Name: is_pgmembers uq_pgmembers_pgid_ugid; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_pgmembers
    ADD CONSTRAINT uq_pgmembers_pgid_ugid UNIQUE (pgid, ugid);


--
-- Name: is_ugmembers uq_ugmembers_ugid_userid; Type: CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_ugmembers
    ADD CONSTRAINT uq_ugmembers_ugid_userid UNIQUE (ugid, userid);


--
-- Name: idx_16646_areacode; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16646_areacode ON infoserver.is_countries USING btree (areacode);


--
-- Name: idx_16646_nickname; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16646_nickname ON infoserver.is_countries USING btree (nickname);


--
-- Name: idx_16658_uuid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16658_uuid ON infoserver.is_docs USING btree (uuid);


--
-- Name: idx_16695_object; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16695_object ON infoserver.is_loan USING btree (object);


--
-- Name: idx_16720_symbol; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16720_symbol ON infoserver.is_ou USING btree (symbol);


--
-- Name: idx_16720_uuid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16720_uuid ON infoserver.is_ou USING btree (uuid);


--
-- Name: idx_16758_name; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16758_name ON infoserver.is_peergroups USING btree (name);


--
-- Name: idx_16758_uuid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16758_uuid ON infoserver.is_peergroups USING btree (uuid);


--
-- Name: idx_16768_guid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16768_guid ON infoserver.is_persons USING btree (uuid);


--
-- Name: idx_16838_name; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16838_name ON infoserver.is_privileges USING btree (name);


--
-- Name: idx_16845_name; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16845_name ON infoserver.is_queries USING btree (name);


--
-- Name: idx_16996_name; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16996_name ON infoserver.is_usergroups USING btree (name);


--
-- Name: idx_16996_uuid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_16996_uuid ON infoserver.is_usergroups USING btree (uuid);


--
-- Name: idx_17009_login; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_17009_login ON infoserver.is_users USING btree (login);


--
-- Name: idx_17009_nickname; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX idx_17009_nickname ON infoserver.is_users USING btree (nickname);


--
-- Name: idx_is_appointments_chunk_id; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_appointments_chunk_id ON infoserver.is_appointments USING btree (chunk_id);


--
-- Name: idx_is_chunk_refs_chunk; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_chunk_refs_chunk ON infoserver.is_chunk_refs USING btree (chunk_id);


--
-- Name: idx_is_chunk_refs_container; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_chunk_refs_container ON infoserver.is_chunk_refs USING btree (container_type, container_id, sort_order);


--
-- Name: idx_is_chunks_searchterms; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_chunks_searchterms ON infoserver.is_chunks USING gin (searchterms);


--
-- Name: idx_is_chunks_tags; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_chunks_tags ON infoserver.is_chunks USING gin (tags);


--
-- Name: idx_is_issues_status; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_issues_status ON infoserver.is_issues USING btree (status);


--
-- Name: idx_is_issues_updated; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_issues_updated ON infoserver.is_issues USING btree (updated_at DESC);


--
-- Name: idx_is_minutes_date; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_minutes_date ON infoserver.is_minutes USING btree (meeting_date DESC NULLS LAST);


--
-- Name: idx_is_tasks_docdir_ugid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_tasks_docdir_ugid ON infoserver.is_tasks USING btree (docdir, ugid);


--
-- Name: idx_is_todo_chunk_id; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_is_todo_chunk_id ON infoserver.is_todo USING btree (chunk_id);


--
-- Name: idx_person_ou_person; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_person_ou_person ON infoserver.is_person_ou USING btree (person_id);


--
-- Name: idx_persons_tags; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX idx_persons_tags ON infoserver.is_persons USING gin (tags);


--
-- Name: is_comlogs_created_by_idx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_comlogs_created_by_idx ON infoserver.is_comlogs USING btree (created_by);


--
-- Name: is_comlogs_subject_type_subject_id_idx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_comlogs_subject_type_subject_id_idx ON infoserver.is_comlogs USING btree (subject_type, subject_id);


--
-- Name: is_docs_path_unique; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX is_docs_path_unique ON infoserver.is_docs USING btree (path);


--
-- Name: is_docs_tags_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_docs_tags_gin ON infoserver.is_docs USING gin (tags);


--
-- Name: is_journal_ref; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_journal_ref ON infoserver.is_journal USING btree (reftype, reference);


--
-- Name: is_journal_time; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_journal_time ON infoserver.is_journal USING btree (event_at);


--
-- Name: is_journal_user; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_journal_user ON infoserver.is_journal USING btree (user_id);


--
-- Name: is_linux_checklist_confirm_token_idx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX is_linux_checklist_confirm_token_idx ON infoserver.is_linux_checklist USING btree (confirm_token);


--
-- Name: is_linux_checklist_email_idx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_linux_checklist_email_idx ON infoserver.is_linux_checklist USING btree (email);


--
-- Name: is_ou_tags_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_ou_tags_gin ON infoserver.is_ou USING gin (tags);


--
-- Name: is_page_shares_doc_path_idx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_page_shares_doc_path_idx ON infoserver.is_page_shares USING btree (doc_path);


--
-- Name: is_peergroups_privileges_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_peergroups_privileges_gin ON infoserver.is_peergroups USING gin (privileges);


--
-- Name: is_peergroups_tags_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_peergroups_tags_gin ON infoserver.is_peergroups USING gin (tags);


--
-- Name: is_persons_tags_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_persons_tags_gin ON infoserver.is_persons USING gin (tags);


--
-- Name: is_search_index_doc_path_idx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_search_index_doc_path_idx ON infoserver.is_search_index USING btree (doc_path);


--
-- Name: is_search_index_tsv_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_search_index_tsv_gin ON infoserver.is_search_index USING gin (tsv);


--
-- Name: is_search_index_url_uidx; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX is_search_index_url_uidx ON infoserver.is_search_index USING btree (url);


--
-- Name: is_sessions_expires; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_sessions_expires ON infoserver.is_sessions USING btree (expires_at);


--
-- Name: is_tags_category; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_tags_category ON infoserver.is_tags USING btree (category);


--
-- Name: is_usergroups_privileges_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_usergroups_privileges_gin ON infoserver.is_usergroups USING gin (privileges);


--
-- Name: is_usergroups_tags_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_usergroups_tags_gin ON infoserver.is_usergroups USING gin (tags);


--
-- Name: is_users_tags_gin; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE INDEX is_users_tags_gin ON infoserver.is_users USING gin (tags);


--
-- Name: uq_is_todo_uuid; Type: INDEX; Schema: infoserver; Owner: -
--

CREATE UNIQUE INDEX uq_is_todo_uuid ON infoserver.is_todo USING btree (uuid) WHERE (uuid IS NOT NULL);


--
-- Name: is_person_ou fk_person_ou_ou; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_ou
    ADD CONSTRAINT fk_person_ou_ou FOREIGN KEY (ou_id) REFERENCES infoserver.is_ou(ouid);


--
-- Name: is_person_ou fk_person_ou_person; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_person_ou
    ADD CONSTRAINT fk_person_ou_person FOREIGN KEY (person_id) REFERENCES infoserver.is_persons(pid) ON DELETE CASCADE;


--
-- Name: is_appointments is_appointments_chunk_id_fkey; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_appointments
    ADD CONSTRAINT is_appointments_chunk_id_fkey FOREIGN KEY (chunk_id) REFERENCES infoserver.is_chunks(id) ON DELETE CASCADE;


--
-- Name: is_journal is_journal_user_id_fkey; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_journal
    ADD CONSTRAINT is_journal_user_id_fkey FOREIGN KEY (user_id) REFERENCES infoserver.is_persons(pid) ON DELETE SET NULL;


--
-- Name: is_tags is_tags_category_fk; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_tags
    ADD CONSTRAINT is_tags_category_fk FOREIGN KEY (category) REFERENCES infoserver.is_tag_categories(category_id);


--
-- Name: is_task_signups is_task_signups_task_id_fkey; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_task_signups
    ADD CONSTRAINT is_task_signups_task_id_fkey FOREIGN KEY (task_id) REFERENCES infoserver.is_tasks(id) ON DELETE CASCADE;


--
-- Name: is_todo is_todo_chunk_id_fkey; Type: FK CONSTRAINT; Schema: infoserver; Owner: -
--

ALTER TABLE ONLY infoserver.is_todo
    ADD CONSTRAINT is_todo_chunk_id_fkey FOREIGN KEY (chunk_id) REFERENCES infoserver.is_chunks(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



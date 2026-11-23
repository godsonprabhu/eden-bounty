"""CMS additions: investor_content, services, company_settings, directors

Revision ID: 0014_cms_investor_services_company
Revises: 0013_password_reset_otp
Create Date: 2026-11-18 17:45:00
"""
from typing import Sequence, Union
import json
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0014_cms_investor_services_company"
down_revision: Union[str, None] = "0013_password_reset_otp"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. investor_content
    op.create_table(
        "investor_content",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("section", sa.String(length=50), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("financial_year", sa.Integer(), nullable=True),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("metrics", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("agenda", sa.Text(), nullable=True),
        sa.Column("event_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("priority", sa.String(length=20), server_default="NORMAL", nullable=True),
        sa.Column("status", sa.String(length=20), server_default="DRAFT", nullable=False),
        sa.Column("is_published", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("document_url", sa.String(length=500), nullable=True),
        sa.Column("document_filename", sa.String(length=255), nullable=True),
        sa.Column("document_size", sa.String(length=50), nullable=True),
        sa.Column("cover_image_url", sa.String(length=500), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by_admin_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_investor_content_section", "investor_content", ["section"], unique=False)
    op.create_index("ix_investor_content_financial_year", "investor_content", ["financial_year"], unique=False)
    op.create_index("ix_investor_content_status", "investor_content", ["status"], unique=False)
    op.create_index("ix_investor_content_is_published", "investor_content", ["is_published"], unique=False)

    # 2. services
    op.create_table(
        "services",
        sa.Column("id", sa.String(length=50), primary_key=True),
        sa.Column("code", sa.String(length=20), unique=True, nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("sector", sa.String(length=100), server_default="Commercial Service", nullable=False),
        sa.Column("accent_color", sa.String(length=20), server_default="#0284C7", nullable=False),
        sa.Column("image", sa.String(length=500), nullable=True),
        sa.Column("images", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("scope_focus", sa.Text(), nullable=True),
        sa.Column("highlights", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("capabilities", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("product_offerings", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("packaging_options", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("specifications", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("target_customers", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("applications", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("documents", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_services_code", "services", ["code"], unique=True)

    # 3. company_settings
    op.create_table(
        "company_settings",
        sa.Column("id", sa.Integer(), primary_key=True, default=1),
        sa.Column("legal_name", sa.String(length=255), server_default="EDEN BOUNTY Sdn. Bhd.", nullable=False),
        sa.Column("registration_number", sa.String(length=100), server_default="202501058702 (1660108-D)", nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("about", sa.Text(), nullable=True),
        sa.Column("mission", sa.Text(), nullable=True),
        sa.Column("vision", sa.Text(), nullable=True),
        sa.Column("core_values", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("registered_address", sa.Text(), nullable=True),
        sa.Column("office_address", sa.Text(), nullable=True),
        sa.Column("corporate_email", sa.String(length=255), server_default="info@edenbounty.org", nullable=True),
        sa.Column("telephone", sa.String(length=50), server_default="+60 3-5524 1234", nullable=True),
        sa.Column("other_contacts", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("website", sa.String(length=255), server_default="https://edenbounty.org", nullable=True),
        sa.Column("enquiry_contact", postgresql.JSONB(astext_type=sa.Text()), server_default="{}", nullable=False),
        sa.Column("incorporation_details", sa.Text(), nullable=True),
        sa.Column("media", postgresql.JSONB(astext_type=sa.Text()), server_default="{}", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )

    # 4. directors
    op.create_table(
        "directors",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("designation", sa.String(length=150), nullable=False),
        sa.Column("category", sa.String(length=50), server_default="Board of Directors", nullable=False),
        sa.Column("photo_url", sa.String(length=500), nullable=True),
        sa.Column("bio", sa.Text(), nullable=False),
        sa.Column("experience", sa.Text(), nullable=True),
        sa.Column("linkedin_url", sa.String(length=255), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )

    # Seed Initial Company Setting Record
    conn = op.get_bind()
    conn.execute(
        sa.text(
            """
            INSERT INTO company_settings (
                id, legal_name, registration_number, description, about, mission, vision,
                core_values, registered_address, office_address, corporate_email, telephone,
                other_contacts, website, enquiry_contact, incorporation_details, media
            ) VALUES (
                1,
                'EDEN BOUNTY Sdn. Bhd.',
                '202501058702 (1660108-D)',
                'Malaysia-based wholesale trading and business solutions corporation specializing in regional commodities, industrial supplies, and advanced agricultural robotics.',
                'EDEN BOUNTY Sdn. Bhd. operates across six key commercial sectors delivering institutional-grade procurement, trade execution, and enterprise logistics across Southeast Asia and global corridors.',
                'To be the premier multi-sector trade conduit and corporate solutions provider in Southeast Asia, setting benchmarks in integrity, speed, and cross-border commercial reliability.',
                'To engineer enduring international trade networks through advanced supply chain intelligence, verified compliance, and direct producer relationships.',
                '[
                    {"title": "Commercial Precision", "description": "Rigorous contractual adherence, audited weighbridge standards, and transparent settlement."},
                    {"title": "Institutional Integrity", "description": "Full compliance with Malaysian corporate governance, statutory licensing, and AML/KYC mandates."},
                    {"title": "Operational Velocity", "description": "Rapid turnaround on bulk procurement, regional cargo dispatch, and customer enquiry triage."}
                ]'::jsonb,
                'MRI-1409, Sri Acappella, Jalan 13/33, Section 13, Shah Alam, 40100, Selangor, Malaysia',
                'MRI-1409, Sri Acappella, Jalan 13/33, Section 13, Shah Alam, 40100, Selangor, Malaysia',
                'info@edenbounty.org',
                '+60 3-5524 1234',
                '[
                    {"label": "Trade Desk", "value": "+60 3-5524 1235"},
                    {"label": "Investor Relations Desk", "value": "+60 3-5524 1236"}
                ]'::jsonb,
                'https://edenbounty.org',
                '{"desk": "Commercial Trade Desk", "email": "trade@edenbounty.org", "hours": "Mon-Fri 08:30-17:30 MYT"}'::jsonb,
                'Incorporated under the Companies Act 2016 in Malaysia as a Private Company Limited by Shares. Registered with the Companies Commission of Malaysia (Suruhanjaya Syarikat Malaysia - SSM).',
                '{"logo_url": "/images/brand/logo.svg", "profile_pdf_url": "/documents/eden-bounty-corporate-profile.pdf"}'::jsonb
            ) ON CONFLICT (id) DO NOTHING;
            """
        )
    )

    # Note: Directors table is initialized empty; directors are managed via Admin Company Management.

    # Seed the 6 approved commercial services
    conn.execute(
        sa.text(
            """
            INSERT INTO services (
                id, code, name, sector, accent_color, image, images, description, scope_focus,
                highlights, capabilities, product_offerings, packaging_options, specifications,
                target_customers, applications, documents, display_order, is_active
            ) VALUES
            (
                'mineral-water',
                'EB-DIV-01',
                'Mineral Water',
                'Commercial Service',
                '#0284C7',
                '/images/divisions/mineral-water.jpg',
                '["/images/services/mineral-water/refreshing-mineral-water-trio.png", "/images/services/mineral-water/refreshing-mineral-water-duo.png", "/images/services/mineral-water/mineral-water-refill-gallon.png"]'::jsonb,
                'Clean, safe drinking water from a protected source, bottled to national standards.',
                'Natural mineral water and purified drinking water distribution in consumer bottles, bulk jugs, refill gallons, and catering cups.',
                '["Clean, safe drinking water from a protected source", "Bottled strictly to national standards", "Multiple packaging sizes from 200 ml cups to 19 L gallons", "Consistent mineral content and balanced pH range"]'::jsonb,
                '["Palletized wholesale handling and scheduled regional dispatch", "Multiple packaging formats: 200 ml, 330 ml, 500 ml, 600 ml, 1.5 L, 5 L, and 19 L", "Clean and protected natural water source bottling", "Wholesale supply contracts for corporate, retail, and hospitality buyers"]'::jsonb,
                '["Natural mineral water", "Purified drinking water", "Alkaline water", "Sparkling water"]'::jsonb,
                '["330 ml bottles", "500 ml bottles", "600 ml bottles", "1.5 L bottles", "5 L jugs", "19 L refill gallons", "200 ml cups"]'::jsonb,
                '[{"label": "Typical pH Range", "value": "pH 6.5 to 8.5"}, {"label": "Mineral Content", "value": "Calcium, magnesium, sodium stated on label"}, {"label": "Source Standard", "value": "Clean, safe drinking water from protected source"}, {"label": "Production Standard", "value": "Bottled to national standards"}]'::jsonb,
                '["Retailers & supermarkets", "Restaurants & cafes", "Hotels & hospitality venues", "Offices & corporate facilities", "Event organisers", "Commercial beverage distributors"]'::jsonb,
                '["Commercial hospitality, hotel chains, and resort procurement", "Corporate offices, executive centers, and regional facilities", "Institutional dining facilities and large-scale event catering", "Wholesale FMCG retail distribution and export consolidators"]'::jsonb,
                '[]'::jsonb,
                1,
                true
            ),
            (
                'scrap-trading',
                'EB-DIV-02',
                'Scrap Trading',
                'Commercial Service',
                '#64748B',
                '/images/divisions/scrap-trading.jpg',
                '["/images/services/scrap-trading/industrial-steel-recycling-yard.png", "/images/services/scrap-trading/industrial-recycling-yard-sunset.png", "/images/services/scrap-trading/non-ferrous-metals-recycling-yard.png"]'::jsonb,
                'Purchase, sorting and supply of recyclable metals to mills, smelters and recyclers.',
                'Graded ferrous and non-ferrous recyclable metals supplied by the tonne or container load with official weighbridge documentation.',
                '["Purchase, sorting, and supply of recyclable metals", "Comprehensive ferrous and non-ferrous metal portfolios", "Graded strictly to recognised scrap specifications (e.g. ISRI)", "Supplied by the tonne or container load with weighbridge certificates"]'::jsonb,
                '["Industrial yard sorting, sizing, and grading infrastructure", "Standardised grading under recognised scrap specifications (e.g. ISRI)", "Container load and bulk vessel logistics coordination", "Certified industrial weighbridge verification and documentation"]'::jsonb,
                '["Heavy Melting Steel (HMS 1&2)", "Shredded Steel Scrap (ISRI 211)", "Plate & Structural Scrap", "Cast Iron Scrap", "Clean Copper Chops (Berry/Birch)", "Industrial Brass & Bronze", "Clean Aluminium Extrusions & Tense", "Stainless Steel 304/316 Scrap"]'::jsonb,
                '["20ft / 40ft containerized freight", "Loose bulk dump trailer dispatch", "Baled & bundled strapped units"]'::jsonb,
                '[{"label": "Grading Compliance", "value": "ISRI Specifications / National Standards"}, {"label": "Ferrous Grades", "value": "HMS 1, HMS 2, Shredded 211, P&S"}, {"label": "Non-Ferrous Grades", "value": "Mill-ready Copper, Brass, Aluminium, SS"}, {"label": "Weight Verification", "value": "Certified Electronic Weighbridge"}]'::jsonb,
                '["Steel melting mills & electric arc furnace operators", "Non-ferrous foundries and smelters", "Secondary metal refiners", "Export consolidators & overseas recycling plants"]'::jsonb,
                '["Electric Arc Furnace (EAF) charge material for regional steel mills", "Secondary foundry smelting for specialized copper and brass alloy production", "Circular economy industrial recycling pipelines and ESG metal repurposing", "Bulk maritime container export to certified destination recyclers"]'::jsonb,
                '[]'::jsonb,
                2,
                true
            ),
            (
                'construction',
                'EB-DIV-03',
                'Construction / Building Promotion',
                'Commercial Service',
                '#EAB308',
                '/images/divisions/construction.jpg',
                '["/images/services/construction/modern-villa-development-sunset.png", "/images/services/construction/modern-villa-blueprint-sunset.png", "/images/services/construction/sunset-construction-site-engineers.png"]'::jsonb,
                'Turnkey construction solutions and strategic building promotion partnerships across Malaysia.',
                'Civil contracting, structural erection, architectural finishing, and strategic joint-venture building promotions for commercial developments.',
                '["Turnkey construction contracting and site management", "Comprehensive structural, civil, and architectural execution", "Commercial building promotion and institutional tenant sourcing", "Full CIDB, MS ISO, and Malaysian Uniform Building By-Laws compliance"]'::jsonb,
                '["Site preparation, substructure, and piling supervision", "Reinforced concrete, structural steel framing, and building envelope delivery", "Full mechanical, electrical, and plumbing (MEP) systems integration", "Strategic marketing, investor joint ventures, and building promotion campaigns"]'::jsonb,
                '["Commercial office and retail complexes", "Industrial warehouses and multi-tier logistics hubs", "Mixed-use urban commercial developments", "Building promotion packages and commercial tenant acquisitions"]'::jsonb,
                '["Turnkey lump-sum EPC contracts", "Joint-venture development agreements", "Scheduled milestone phased delivery"]'::jsonb,
                '[{"label": "Regulatory Standards", "value": "Malaysian Uniform Building By-Laws (UBBL)"}, {"label": "Contract Framework", "value": "PAM / CIDB Standard Forms of Contract"}, {"label": "Quality Assurance", "value": "MS ISO 9001:2015 Quality Management"}, {"label": "Site Safety", "value": "DOSH / CIDB Green Card Compliance"}]'::jsonb,
                '["Commercial real estate developers", "Institutional property investment funds", "Industrial park operators", "Corporate headquarters and retail chain owners"]'::jsonb,
                '["New build commercial complexes, logistics parks, and office towers", "Adaptive reuse, building promotion, and commercial asset repositioning", "Industrial distribution hubs and high-bay warehousing facilities", "Joint-venture development structures with private landholders"]'::jsonb,
                '[]'::jsonb,
                3,
                true
            ),
            (
                'petroleum-products',
                'EB-DIV-07',
                'Petroleum Products',
                'Commercial Service',
                '#10B981',
                '/images/divisions/petroleum-products.jpg',
                '["/images/services/petroleum-products/petroleum-products-fuel-bulk-lubricants.png", "/images/services/petroleum-products/petroleum-supply-triptych-1.png", "/images/services/petroleum-products/petroleum-supply-triptych-2.png"]'::jsonb,
                'Wholesale distribution of industrial diesel, base oils, and commercial lubricants.',
                'Bulk petroleum supply, marine bunkering logistics, and refinery-direct transport meeting stringent ASTM and SIRIM standards.',
                '["Wholesale refined petroleum distribution", "Refinery-direct industrial diesel (EN 590 / Euro 5)", "Comprehensive base oil portfolio (Group I, II, III)", "Full ASTM, ISO 8217, and SIRIM quality documentation"]'::jsonb,
                '["Road tanker fleet coordination with calibrated meter delivery", "Bunkering logistics and coastal vessel barging supply", "Bulk fuel depot storage and inventory management contracts", "Quality sampling and independent testing verification (SGS/Intertek)"]'::jsonb,
                '["Industrial Diesel (Euro 5 / B7 / B10 / B20 blends)", "Base Oils (Group I: SN150, SN500; Group II: 150N, 500N)", "Hydraulic Fluids (ISO VG 32, 46, 68)", "Industrial Gear & Transmission Lubricants"]'::jsonb,
                '["Bulk road tanker (10,000 L to 43,000 L)", "200 L steel drums (palletized 4 per pallet)", "1,000 L intermediate bulk containers (IBC tanks)", "Coastal barge bunkering parcels"]'::jsonb,
                '[{"label": "Diesel Specification", "value": "Euro 5 / EN 590 / SIRIM MS 123"}, {"label": "Density @ 15°C", "value": "0.820 - 0.845 kg/L"}, {"label": "Flash Point", "value": "> 55°C (ASTM D93)"}, {"label": "Sulfur Content", "value": "< 10 ppm (Ultra-Low Sulfur Diesel)"}]'::jsonb,
                '["Factory and manufacturing plant operators", "Heavy construction and earthmoving fleets", "Commercial transport and haulage companies", "Marine operators and coastal shipping lines"]'::jsonb,
                '["Primary fuel supply for industrial boilers, generators, and heavy machinery", "Scheduled delivery for logistics and public transport fleet depots", "Marine bunkering for coastal tugs, barges, and offshore supply vessels", "Base stock supply for domestic lubricant blending plants"]'::jsonb,
                '[]'::jsonb,
                4,
                true
            ),
            (
                'furnace-oil',
                'EB-DIV-09',
                'Furnace Oil',
                'Commercial Service',
                '#F97316',
                '/images/divisions/furnace-oil.jpg',
                '["/images/services/furnace-oil/furnace-oil-refinery-sunset.png", "/images/services/furnace-oil/furnace-oil-at-sunset-refinery.png", "/images/services/furnace-oil/industrial-furnace-oil-plant.png"]'::jsonb,
                'Heavy fuel oil supply for thermal boilers, power generation, and industrial plants.',
                'High-viscosity residual fuel oil engineered for optimum calorific output in asphalt plants, glassworks, and thermal boilers.',
                '["Industrial furnace oil and residual fuel oil supply", "High calorific value ensuring maximum thermal efficiency", "Stringent viscosity and moisture content control", "Guaranteed consistent batch chemistry and low sediment levels"]'::jsonb,
                '["Insulated road tanker delivery with pre-heating compliance", "Custom scheduled delivery for continuous-process industrial operations", "On-site tank sampling and independent laboratory certification", "Technical guidance on burner pre-heating and combustion optimization"]'::jsonb,
                '["Furnace Oil Grade 180 cSt", "Furnace Oil Grade 380 cSt", "Low Sulfur Heavy Stock (LSHS)", "Light Fuel Oil (LFO) blends"]'::jsonb,
                '["Heated bulk road tankers (20 to 35 tonnes)", "Industrial ISO tank containers", "Coastal barge bulk deliveries"]'::jsonb,
                '[{"label": "Gross Calorific Value", "value": "> 10,200 kcal/kg"}, {"label": "Kinematic Viscosity @ 50°C", "value": "180 cSt / 380 cSt max"}, {"label": "Flash Point", "value": "> 66°C (ASTM D93)"}, {"label": "Water & Sediment", "value": "< 0.5% vol (ASTM D1796)"}]'::jsonb,
                '["Asphalt mixing and road surfacing plants", "Cement, lime, and brick kiln operators", "Steel re-rolling and metallurgical furnaces", "Thermal power plants and process steam facilities"]'::jsonb,
                '["Heavy combustion burner fuel for asphalt mixing drums", "High-temperature rotary kiln firing in cement manufacturing", "Process steam generation for palm oil mills and chemical plants", "Direct-fired metallurgical furnaces and industrial smelting"]'::jsonb,
                '[]'::jsonb,
                5,
                true
            ),
            (
                'agricultural-drones',
                'EB-DIV-10',
                'Drone Solutions',
                'Commercial Service',
                '#6366F1',
                '/images/divisions/agricultural-drones.jpg',
                '["/images/services/agricultural-drones/agricultural-industrial-drone-operations.png", "/images/services/agricultural-drones/agricultural-security-drone-operations.png", "/images/services/agricultural-drones/agricultural-surveillance-drones.png"]'::jsonb,
                'Precision agricultural and industrial drone systems with autonomous spraying and multispectral mapping.',
                'Enterprise UAV deployment, autonomous agrochemical spraying, LiDAR topography surveying, and flight compliance across Malaysia.',
                '["Precision agricultural and industrial UAV platforms", "Centimeter-accurate RTK positioning and autonomous flight paths", "High-flow crop spraying up to 24 liters/minute", "Garuda Aerospace technology alignment"]'::jsonb,
                '["Autonomous waypoint flight planning and terrain-following radar", "Multispectral NDVI crop health scanning and yield forecasting", "Fleet sales, CAAM compliance licensing, and pilot certification training", "Preventive maintenance, battery life management, and spare parts supply"]'::jsonb,
                '["Agricultural Spraying Drones (16L / 30L / 50L payload)", "Multispectral & RGB Farmland Survey Drones", "Industrial Inspection Drones with Optical Zoom & Thermal Imaging", "Portable RTK Base Stations & Smart Battery Charging Hubs"]'::jsonb,
                '["Complete ready-to-fly enterprise field packages", "Heavy-duty waterproof transport cases", "Modular dual-battery field bundles"]'::jsonb,
                '[{"label": "Payload Capacity", "value": "Up to 50 kg / 50 liters"}, {"label": "Positioning Accuracy", "value": "RTK Horizontal: 1cm + 1ppm"}, {"label": "Spraying Efficiency", "value": "Up to 21 hectares per hour"}, {"label": "Regulatory Standard", "value": "CAAM Flight Authorisation Compliant"}]'::jsonb,
                '["Commercial oil palm and rubber plantation groups", "Paddy, fruit orchard, and cash crop farm operators", "Agronomy consulting and crop management firms", "Infrastructure, forestry, and land survey contractors"]'::jsonb,
                '["Autonomous foliar fertilizer, pesticide, and herbicide application", "Multispectral NDVI imagery for early crop disease and stress detection", "High-resolution topographic survey and digital elevation modeling", "Perimeter security monitoring and forestry boundary inspection"]'::jsonb,
                '[]'::jsonb,
                6,
                true
            )
            ON CONFLICT (id) DO NOTHING;
            """
        )
    )

    # Seed Initial Investor Content for all 10 subsections (published so portal immediately renders)
    conn.execute(
        sa.text(
            """
            INSERT INTO investor_content (
                id, section, title, financial_year, category, description, metrics, agenda,
                event_date, priority, status, is_published, published_at, document_url,
                document_filename, document_size, cover_image_url, display_order
            ) VALUES
            -- 1. Financial Highlights
            (
                gen_random_uuid(),
                'highlights',
                'FY 2026 Consolidated Operating Performance Highlights',
                2026,
                'Consolidated Performance',
                'Audited consolidated financial statements, operating ratios, and capital structure indicators for financial year 2026.',
                '{"revenue": "5,532.79M", "net_profit": "1,355.59M", "total_assets": "31,958.31M", "total_equity": "16,876.81M", "eps": "0.91 MYR", "roa": "8.73%", "roe": "10.62%", "net_profit_margin": "24.50%"}'::jsonb,
                NULL,
                '2026-09-30 00:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/FY2026-Financial-Highlights.pdf',
                'FY2026-Financial-Highlights.pdf',
                '2.4 MB',
                NULL,
                1
            ),
            -- 2. Financial Statements
            (
                gen_random_uuid(),
                'statements',
                'Q3 2026 Interim Consolidated Financial Statements',
                2026,
                'Q3 Interim',
                'Quarterly financial statements for the third quarter ended 30 September 2026, prepared in accordance with MFRS 134.',
                '{"quarter": "Q3", "reporting_currency": "MYR", "audit_status": "Reviewed"}'::jsonb,
                NULL,
                '2026-09-30 00:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/Q3-2026-Financial-Statements.pdf',
                'Q3-2026-Financial-Statements.pdf',
                '1.8 MB',
                NULL,
                1
            ),
            -- 3. Annual Reports
            (
                gen_random_uuid(),
                'reports',
                'Form 56-1 One Report 2025',
                2025,
                'Annual Registration Statement',
                'Comprehensive corporate reporting, sustainability metrics, and audited accounts for the financial year ended 31 December 2025.',
                '{"file_size": "24.8 MB", "highlights": ["Global wholesale volume expansion", "Integrated supply chain milestones", "Carbon & fleet efficiency indicators"]}'::jsonb,
                NULL,
                '2026-03-31 00:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/Annual-Report-2025.pdf',
                'Annual-Report-2025.pdf',
                '24.8 MB',
                '/images/reports/cover-2025.png',
                1
            ),
            -- 4. Investor Kit
            (
                gen_random_uuid(),
                'kit',
                'FY 2026 Institutional Investor Factsheet & Media Kit',
                2026,
                'Factsheet',
                'Comprehensive investor kit containing company profile, five-year financial summary, segment analysis, and executive commentary.',
                '{"has_presentation": true, "has_mda": true, "has_sustainability": true}'::jsonb,
                NULL,
                '2026-10-15 00:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/Investor-Kit-2026.pdf',
                'Investor-Kit-2026.pdf',
                '5.2 MB',
                NULL,
                1
            ),
            -- 5. Announcements
            (
                gen_random_uuid(),
                'announcements',
                'Expansion of Regional Commercial Fleet & Singapore Distribution Corridor',
                2026,
                'Corporate Development',
                'EDEN BOUNTY announces the strategic acquisition of 15 high-capacity road tankers and long-term storage lease in Jurong, Singapore.',
                '{"regulatory_authority": "Bursa Malaysia / SSM", "impact": "Positive revenue guidance"}'::jsonb,
                NULL,
                '2026-11-04 09:00:00+00',
                'HIGH',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/Announcement-Corridor-Expansion.pdf',
                'Announcement-Corridor-Expansion.pdf',
                '420 KB',
                NULL,
                1
            ),
            -- 6. Presentations
            (
                gen_random_uuid(),
                'presentations',
                'Q3 2026 Analyst Briefing & Investor Presentation',
                2026,
                'Analyst Briefing',
                'Executive slide deck presented by Managing Director Godson Prabhu detailing Q3 financial milestones and 2027 strategic roadmap.',
                '{"duration_minutes": 45, "presenter": "Godson Prabhu, Managing Director"}'::jsonb,
                NULL,
                '2026-10-28 14:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/Presentation-Q3-2026.pdf',
                'Presentation-Q3-2026.pdf',
                '8.7 MB',
                NULL,
                1
            ),
            -- 7. Shareholder Meetings
            (
                gen_random_uuid(),
                'meetings',
                '2026 Annual General Meeting of Shareholders (AGM)',
                2026,
                'Annual General Meeting',
                'Notice and agenda for the upcoming 2026 AGM to be conducted in a hybrid format at Sri Acappella Executive Suites, Shah Alam.',
                '{"venue": "Sri Acappella Ballroom, Shah Alam / Virtual Platform", "quorum_confirmed": true}'::jsonb,
                '1. Adoption of Audited Financial Statements for FY2025\\n2. Approval of Final Single-Tier Dividend of 0.25 MYR\\n3. Re-election of Retiring Directors\\n4. Re-appointment of Statutory Auditors and fixing remuneration',
                '2026-12-10 10:00:00+00',
                'HIGH',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/AGM-2026-Notice-and-Agenda.pdf',
                'AGM-2026-Notice-and-Agenda.pdf',
                '1.1 MB',
                NULL,
                1
            ),
            -- 8. Dividend Information
            (
                gen_random_uuid(),
                'dividends',
                'Interim Single-Tier Dividend for Financial Year 2026',
                2026,
                'Cash Dividend',
                'Declaration of an interim dividend of 0.25 MYR per ordinary share in respect of the financial period ended 30 September 2026.',
                '{"amount_per_share": "0.25 MYR", "ex_date": "2026-11-20", "record_date": "2026-11-23", "payment_date": "2026-12-08", "payment_status": "Announced"}'::jsonb,
                NULL,
                '2026-10-30 00:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/Dividend-Notice-FY2026.pdf',
                'Dividend-Notice-FY2026.pdf',
                '350 KB',
                NULL,
                1
            ),
            -- 9. Investor Calendar
            (
                gen_random_uuid(),
                'calendar',
                'Announcement of Q4 2026 Financial Results & Board Meeting',
                2026,
                'Financial Reporting',
                'Scheduled board meeting and subsequent public disclosure of fourth quarter and full-year unaudited consolidated results.',
                '{"event_type": "Results Disclosure", "location": "Shah Alam Executive Boardroom"}'::jsonb,
                NULL,
                '2027-02-25 17:00:00+00',
                'NORMAL',
                'PUBLISHED',
                true,
                now(),
                NULL,
                NULL,
                NULL,
                NULL,
                1
            ),
            -- 10. Investor Alerts
            (
                gen_random_uuid(),
                'alerts',
                'Reminder: Shareholder Registration for Hybrid 2026 AGM Closes December 5',
                2026,
                'Compliance Alert',
                'All registered shareholders wishing to cast electronic proxy votes or attend virtually must complete e-portal verification by 5:00 PM MYT on 5 December 2026.',
                '{"urgent": false, "action_required": true, "deadline": "2026-12-05T17:00:00+08:00"}'::jsonb,
                NULL,
                '2026-11-15 08:00:00+00',
                'URGENT',
                'PUBLISHED',
                true,
                now(),
                '/documents/investors/AGM-Registration-Guide.pdf',
                'AGM-Registration-Guide.pdf',
                '580 KB',
                NULL,
                1
            );
            """
        )
    )


def downgrade() -> None:
    op.drop_table("directors")
    op.drop_table("company_settings")
    op.drop_table("services")
    op.drop_table("investor_content")

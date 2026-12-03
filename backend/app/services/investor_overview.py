"""Financial summary, MYR/INR currency conversion, allocation, and performance series for the Investor Overview."""

import logging
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.portal import (
    INVESTMENT_STATUSES,
    Investment,
    InvestorDividend,
    InvestorDocument,
    InvestorKitDocument,
    InvestorUpdate,
    PortalUser,
)
from app.schemas.portal import (
    AppliedFxRate,
    CurrencyConversionInfo,
    CurrencyTotal,
    DivisionAllocation,
    DivisionAllocationDetail,
    DivisionRef,
    InvestmentOut,
    InvestorActivityItem,
    InvestorFinancialSummary,
    InvestorOverview,
    InvestorPerformancePoint,
    InvestorProfileSummary,
    OriginalCurrencySummary,
)

logger = logging.getLogger(__name__)

SUPPORTED_REPORTING_CURRENCIES = ("MYR", "INR")
FX_RATE_DATE = date(2026, 12, 1)
FX_RATE_SOURCE = "Eden Bounty Static Reference Schedule"

# Explicit investment status classification
DEPLOYED_CAPITAL_STATUSES = frozenset({"ACTIVE", "MATURED"})
HISTORICAL_CAPITAL_STATUSES = frozenset({"ACTIVE", "MATURED", "PENDING", "EXITED"})

# Strict dividend status whitelist
DIVIDEND_RECEIVED_STATUSES = frozenset({"PAID", "DISTRIBUTED", "SETTLED"})
DIVIDEND_PENDING_STATUSES = frozenset({"DECLARED", "PENDING", "PROCESSING"})
DIVIDEND_EXCLUDED_STATUSES = frozenset({"ANNOUNCED", "CANCELLED", "VOID", "REJECTED"})

# Static reference rates expressed against MYR = 1.0000
_MYR_PER_UNIT: dict[str, Decimal] = {
    "MYR": Decimal("1.0000"),
    "INR": Decimal("1") / Decimal("19.2500"),  # 1 MYR = 19.2500 INR
    "USD": Decimal("4.4500"),
    "SGD": Decimal("3.3200"),
}

_DIRECT_RATES: dict[tuple[str, str], Decimal] = {
    ("MYR", "MYR"): Decimal("1.0000"),
    ("INR", "INR"): Decimal("1.0000"),
    ("MYR", "INR"): Decimal("19.2500"),
    ("INR", "MYR"): Decimal("0.0519"),
}


def validate_reporting_currency(currency: str | None) -> str:
    clean = (currency or "MYR").strip().upper()
    if clean not in SUPPORTED_REPORTING_CURRENCIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported reporting currency '{clean}'. Supported currencies: {', '.join(SUPPORTED_REPORTING_CURRENCIES)}.",
        )
    return clean


def get_fx_rate(from_currency: str, to_currency: str) -> Decimal:
    src = (from_currency or "").strip().upper()
    dst = (to_currency or "").strip().upper()
    if not src or src not in _MYR_PER_UNIT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported source currency '{src}'.",
        )
    if not dst or dst not in _MYR_PER_UNIT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported target currency '{dst}'.",
        )
    if src == dst:
        return Decimal("1.0000")
    if (src, dst) in _DIRECT_RATES:
        return _DIRECT_RATES[(src, dst)]
    return (_MYR_PER_UNIT[src] / _MYR_PER_UNIT[dst]).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def convert_exact(amount: Decimal, from_currency: str, to_currency: str) -> Decimal:
    """Converts without premature rounding to avoid per-record rounding drift."""
    return amount * get_fx_rate(from_currency, to_currency)


def convert_amount(amount: Decimal, from_currency: str, to_currency: str) -> Decimal:
    return convert_exact(amount, from_currency, to_currency).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _quantize_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _range_cutoff(range_key: str, today: date) -> date | None:
    key = (range_key or "ALL").strip().upper()
    if key == "1M":
        return today - timedelta(days=30)
    if key == "3M":
        return today - timedelta(days=90)
    if key == "6M":
        return today - timedelta(days=180)
    if key == "1Y":
        return today - timedelta(days=365)
    return None


def _dividend_amount(d: InvestorDividend) -> Decimal:
    if d.net_amount is not None:
        return Decimal(d.net_amount)
    if d.gross_amount is not None:
        return Decimal(d.gross_amount)
    return Decimal("0.00")


def classify_dividend_status(dividend: InvestorDividend) -> str:
    """Strict whitelist classification for dividend statuses."""
    s = (dividend.status or "").strip().upper()
    if s in DIVIDEND_RECEIVED_STATUSES:
        return "RECEIVED"
    if s in DIVIDEND_PENDING_STATUSES:
        return "PENDING"
    if s in DIVIDEND_EXCLUDED_STATUSES:
        return "EXCLUDED"
    logger.warning(
        "Excluded dividend record %s from financial calculations due to unrecognized status %r",
        dividend.id,
        dividend.status,
    )
    return "EXCLUDED"


async def build_investor_overview(
    db: AsyncSession,
    user: PortalUser,
    *,
    currency: str = "MYR",
    range_key: str = "ALL",
) -> InvestorOverview:
    reporting_currency = validate_reporting_currency(currency)

    investments = (
        await db.execute(
            select(Investment)
            .options(selectinload(Investment.division))
            .where(Investment.investor_id == user.id)
            .order_by(Investment.invested_on.desc())
        )
    ).scalars().all()

    dividends = (
        await db.execute(
            select(InvestorDividend)
            .where(InvestorDividend.investor_id == user.id, InvestorDividend.is_published.is_(True))
            .order_by(InvestorDividend.financial_year.desc(), InvestorDividend.payment_date.desc().nullslast())
        )
    ).scalars().all()

    docs = (
        await db.execute(
            select(InvestorDocument)
            .where(InvestorDocument.investor_id == user.id, InvestorDocument.is_published.is_(True))
            .order_by(InvestorDocument.published_at.desc().nullslast(), InvestorDocument.created_at.desc())
            .limit(10)
        )
    ).scalars().all()

    kit_docs = (
        await db.execute(
            select(InvestorKitDocument)
            .where(InvestorKitDocument.investor_id == user.id, InvestorKitDocument.is_published.is_(True))
            .order_by(InvestorKitDocument.published_at.desc().nullslast(), InvestorKitDocument.created_at.desc())
            .limit(10)
        )
    ).scalars().all()

    updates = (
        await db.execute(
            select(InvestorUpdate)
            .where(
                InvestorUpdate.is_published.is_(True),
                or_(InvestorUpdate.investor_id == user.id, InvestorUpdate.investor_id.is_(None)),
            )
            .order_by(InvestorUpdate.published_at.desc().nullslast(), InvestorUpdate.created_at.desc())
            .limit(10)
        )
    ).scalars().all()

    docs_count = (
        await db.execute(
            select(func.count()).select_from(InvestorDocument).where(
                InvestorDocument.investor_id == user.id, InvestorDocument.is_published.is_(True)
            )
        )
    ).scalar_one()

    kit_count = (
        await db.execute(
            select(func.count()).select_from(InvestorKitDocument).where(
                InvestorKitDocument.investor_id == user.id, InvestorKitDocument.is_published.is_(True)
            )
        )
    ).scalar_one()

    announcements_count = (
        await db.execute(
            select(func.count()).select_from(InvestorUpdate).where(
                InvestorUpdate.is_published.is_(True),
                or_(InvestorUpdate.investor_id == user.id, InvestorUpdate.investor_id.is_(None)),
            )
        )
    ).scalar_one()

    historical_investments = [r for r in investments if r.status in HISTORICAL_CAPITAL_STATUSES]
    deployed_investments = [r for r in investments if r.status in DEPLOYED_CAPITAL_STATUSES]

    # Legacy per-currency totals & allocation (for schema compatibility)
    totals: dict[str, Decimal] = defaultdict(Decimal)
    active: dict[str, Decimal] = defaultdict(Decimal)
    by_currency_division: dict[tuple[str, str], list[Investment]] = defaultdict(list)

    orig_inv: dict[str, Decimal] = defaultdict(Decimal)
    orig_received: dict[str, Decimal] = defaultdict(Decimal)
    orig_pending: dict[str, Decimal] = defaultdict(Decimal)

    for r in historical_investments:
        totals[r.currency] += r.amount
        if r.status == "ACTIVE":
            active[r.currency] += r.amount
        by_currency_division[(r.currency, r.division_id)].append(r)
        orig_inv[r.currency] += r.amount

    allocation = [
        DivisionAllocation(
            division=DivisionRef.model_validate(items[0].division),
            currency=cur,
            amount=sum((i.amount for i in items), Decimal(0)),
            share_percent=(sum((i.amount for i in items), Decimal(0)) / totals[cur] * 100).quantize(Decimal("0.1")),
            investments=len(items),
        )
        for (cur, _), items in by_currency_division.items()
    ]
    allocation.sort(key=lambda a: (a.currency, -a.amount))

    # Sum by source currency before converting to avoid per-record rounding drift
    total_capital_invested_rep = _quantize_money(
        sum((convert_exact(amt, cur, reporting_currency) for cur, amt in orig_inv.items()), Decimal("0.00"))
    )

    deployed_by_cur: dict[str, Decimal] = defaultdict(Decimal)
    by_division_deployed: dict[str, list[Investment]] = defaultdict(list)
    for r in deployed_investments:
        deployed_by_cur[r.currency] += r.amount
        by_division_deployed[r.division_id].append(r)

    active_principal_rep = _quantize_money(
        sum((convert_exact(amt, cur, reporting_currency) for cur, amt in deployed_by_cur.items()), Decimal("0.00"))
    )

    allocation_details: list[DivisionAllocationDetail] = []
    for _, items in by_division_deployed.items():
        div = items[0].division
        div_by_cur: dict[str, Decimal] = defaultdict(Decimal)
        for i in items:
            div_by_cur[i.currency] += i.amount
        converted_sum = _quantize_money(
            sum((convert_exact(amt, cur, reporting_currency) for cur, amt in div_by_cur.items()), Decimal("0.00"))
        )
        currencies_used = set(div_by_cur.keys())
        orig_cur = next(iter(currencies_used)) if len(currencies_used) == 1 else "MULTI"
        orig_sum = _quantize_money(sum(div_by_cur.values(), Decimal("0.00")))
        share_pct = (
            (converted_sum / active_principal_rep * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
            if active_principal_rep > 0
            else Decimal("0.0")
        )
        last_upd = max((i.updated_at.date() for i in items if i.updated_at), default=None)
        allocation_details.append(
            DivisionAllocationDetail(
                division=DivisionRef.model_validate(div),
                description=getattr(div, "description", None),
                original_currency=orig_cur,
                original_amount=orig_sum,
                reporting_currency=reporting_currency,
                converted_amount=converted_sum,
                share_percent=share_pct,
                investments=len(items),
                last_updated_at=last_upd,
            )
        )
    allocation_details.sort(key=lambda a: -a.converted_amount)

    # Strict dividend classification & deduplication
    seen_dividend_ids: set = set()
    eligible_dividends: list[tuple[InvestorDividend, str, Decimal]] = []

    for d in dividends:
        if d.id in seen_dividend_ids:
            continue
        seen_dividend_ids.add(d.id)
        cat = classify_dividend_status(d)
        if cat == "EXCLUDED":
            continue
        amt = _dividend_amount(d)
        eligible_dividends.append((d, cat, amt))
        if cat == "RECEIVED":
            orig_received[d.currency] += amt
        else:
            orig_pending[d.currency] += amt

    profit_received_rep = _quantize_money(
        sum((convert_exact(amt, cur, reporting_currency) for cur, amt in orig_received.items()), Decimal("0.00"))
    )
    pending_profit_rep = _quantize_money(
        sum((convert_exact(amt, cur, reporting_currency) for cur, amt in orig_pending.items()), Decimal("0.00"))
    )
    total_recognized_profit_rep = _quantize_money(profit_received_rep + pending_profit_rep)

    # Current Investment Value: Unavailable (None) until verified mark-to-market valuation data exists
    current_value_rep: Decimal | None = None

    realized_roi_percent: Decimal | None = (
        ((profit_received_rep / active_principal_rep) * Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if active_principal_rep > 0
        else None
    )
    total_roi_percent: Decimal | None = (
        ((total_recognized_profit_rep / active_principal_rep) * Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if active_principal_rep > 0
        else None
    )

    all_currencies = sorted(set(orig_inv.keys()) | set(orig_received.keys()) | set(orig_pending.keys()))
    original_breakdown = [
        OriginalCurrencySummary(
            currency=c,
            total_investment=_quantize_money(orig_inv[c]),
            profit_received=_quantize_money(orig_received[c]),
            pending_profit=_quantize_money(orig_pending[c]),
        )
        for c in all_currencies
    ]

    # Actual conversion directions used in the investor's records
    applied_rates: list[AppliedFxRate] = []
    for src_cur in all_currencies:
        applied_rates.append(
            AppliedFxRate(
                from_currency=src_cur,
                to_currency=reporting_currency,
                rate=get_fx_rate(src_cur, reporting_currency),
            )
        )
    if not applied_rates:
        applied_rates.append(
            AppliedFxRate(
                from_currency="MYR",
                to_currency=reporting_currency,
                rate=get_fx_rate("MYR", reporting_currency),
            )
        )

    # Performance time series built from actual dated events (unrounded accumulation for consistency)
    events: list[tuple[date, Decimal, Decimal, Decimal, Decimal]] = []
    for r in historical_investments:
        amt_exact = convert_exact(r.amount, r.currency, reporting_currency)
        dep_exact = amt_exact if r.status in DEPLOYED_CAPITAL_STATUSES else Decimal("0.00")
        events.append((r.invested_on, amt_exact, dep_exact, Decimal("0.00"), Decimal("0.00")))
    for d, cat, amt in eligible_dividends:
        amt_exact = convert_exact(amt, d.currency, reporting_currency)
        ev_date = (
            d.payment_date.date()
            if d.payment_date
            else (d.declaration_date.date() if d.declaration_date else d.created_at.date())
        )
        dist_exact = amt_exact if cat == "RECEIVED" else Decimal("0.00")
        events.append((ev_date, Decimal("0.00"), Decimal("0.00"), amt_exact, dist_exact))

    by_date: dict[date, list[Decimal]] = defaultdict(
        lambda: [Decimal("0.00"), Decimal("0.00"), Decimal("0.00"), Decimal("0.00")]
    )
    for ev_date, inv_delta, dep_delta, profit_delta, dist_delta in events:
        by_date[ev_date][0] += inv_delta
        by_date[ev_date][1] += dep_delta
        by_date[ev_date][2] += profit_delta
        by_date[ev_date][3] += dist_delta

    cutoff = _range_cutoff(range_key, datetime.now(UTC).date())
    inv_cum = Decimal("0.00")
    dep_cum = Decimal("0.00")
    profit_cum = Decimal("0.00")
    performance_series: list[InvestorPerformancePoint] = []
    for d_key in sorted(by_date.keys()):
        inv_delta, dep_delta, profit_delta, dist_delta = by_date[d_key]
        inv_cum += inv_delta
        dep_cum += dep_delta
        profit_cum += profit_delta
        if cutoff is None or d_key >= cutoff:
            performance_series.append(
                InvestorPerformancePoint(
                    date=d_key,
                    label=d_key.strftime("%d %b %Y"),
                    invested_cumulative=_quantize_money(inv_cum),
                    deployed_capital_cumulative=_quantize_money(dep_cum),
                    profit_earned_cumulative=_quantize_money(profit_cum),
                    profit_distributed_period=_quantize_money(dist_delta),
                    currency=reporting_currency,
                )
            )

    # Recent activity timeline
    activities: list[InvestorActivityItem] = []
    for r in investments[:6]:
        dt = datetime(r.invested_on.year, r.invested_on.month, r.invested_on.day, tzinfo=UTC)
        activities.append(
            InvestorActivityItem(
                id=f"inv-{r.id}",
                kind="INVESTMENT",
                title=f"Investment {r.reference_number}",
                description=f"{r.division.name} — {r.summary or 'Capital allocation recorded'}",
                occurred_at=dt,
                status=r.status,
                amount=r.amount,
                currency=r.currency,
                section="overview",
            )
        )
    for d in dividends[:6]:
        dt = d.payment_date or d.declaration_date or d.created_at
        activities.append(
            InvestorActivityItem(
                id=f"div-{d.id}",
                kind="PROFIT_DISTRIBUTED",
                title=f"{d.period} FY {d.financial_year} Distribution",
                description=d.description or d.payout_policy,
                occurred_at=dt,
                status=d.status.upper(),
                amount=_dividend_amount(d),
                currency=d.currency,
                section="dividends",
            )
        )
    for doc in docs[:5]:
        activities.append(
            InvestorActivityItem(
                id=f"doc-{doc.id}",
                kind="DOCUMENT",
                title=doc.title,
                description=f"Issued {doc.category.replace('_', ' ').title()}",
                occurred_at=doc.published_at or doc.created_at,
                status="PUBLISHED",
                section="statements",
            )
        )
    for kd in kit_docs[:5]:
        activities.append(
            InvestorActivityItem(
                id=f"kit-{kd.id}",
                kind="KIT_DOCUMENT",
                title=kd.title,
                description=f"Investor Kit — {kd.category}",
                occurred_at=kd.published_at or kd.created_at,
                status="PUBLISHED",
                section="kit",
            )
        )
    for upd in updates[:5]:
        activities.append(
            InvestorActivityItem(
                id=f"upd-{upd.id}",
                kind="ANNOUNCEMENT",
                title=upd.title,
                description=upd.body[:140] + ("…" if len(upd.body) > 140 else ""),
                occurred_at=upd.published_at or upd.created_at,
                status="PUBLISHED",
                section="announcements",
            )
        )
    activities.sort(key=lambda a: a.occurred_at, reverse=True)

    status_counts = {s: sum(1 for r in investments if r.status == s) for s in INVESTMENT_STATUSES}
    if status_counts.get("ACTIVE", 0) > 0:
        inv_status = "Active"
    elif status_counts.get("MATURED", 0) > 0:
        inv_status = "Matured"
    elif status_counts.get("PENDING", 0) > 0:
        inv_status = "Pending"
    elif status_counts.get("EXITED", 0) > 0:
        inv_status = "Exited"
    else:
        inv_status = "Registered"

    profile = InvestorProfileSummary(
        id=user.id,
        investor_code=f"EB-INV-{str(user.id).split('-')[0].upper()}",
        full_name=user.full_name,
        email=user.email,
        company_name=user.company_name,
        contact_number=user.contact_number,
        country=user.country,
        joined_at=user.created_at,
        investor_category="Institutional / Corporate" if user.company_name else "Individual Stakeholder",
        investment_status=inv_status,
        last_login_at=user.last_login_at,
    )

    primary_rate = applied_rates[0]
    conversion_info = CurrencyConversionInfo(
        base_currency=primary_rate.from_currency,
        quote_currency=primary_rate.to_currency,
        rate=primary_rate.rate,
        rate_date=FX_RATE_DATE,
        rate_source=FX_RATE_SOURCE,
        is_static_reference=True,
        applied_rates=applied_rates,
    )

    financial_summary = InvestorFinancialSummary(
        reporting_currency=reporting_currency,
        total_capital_invested=total_capital_invested_rep,
        active_investment_principal=active_principal_rep,
        current_investment_value=current_value_rep,
        profit_received=profit_received_rep,
        pending_profit=pending_profit_rep,
        total_recognized_profit=total_recognized_profit_rep,
        realized_roi_percent=realized_roi_percent,
        total_roi_percent=total_roi_percent,
        original_breakdown=original_breakdown,
    )

    return InvestorOverview(
        totals=[CurrencyTotal(currency=c, total=t, active_total=active[c]) for c, t in sorted(totals.items())],
        investments_count=len(investments),
        status_counts=status_counts,
        allocation=allocation,
        recent_investments=[InvestmentOut.model_validate(r) for r in investments[:5]],
        reporting_currency=reporting_currency,
        conversion_info=conversion_info,
        profile=profile,
        financial_summary=financial_summary,
        allocation_details=allocation_details,
        performance_series=performance_series,
        recent_activity=activities[:12],
        documents_count=int(docs_count or 0),
        kit_documents_count=int(kit_count or 0),
        dividends_count=len(dividends),
        announcements_count=int(announcements_count or 0),
    )

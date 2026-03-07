"""
Portfolio Insights Engine
=========================
Modular analysis pipeline for a family member's mutual fund portfolio.

Part A — PortfolioInsightsEngine:
  Auto-triggered on CAS upload + manual refresh.
  Sections: Score, Allocation, Overlap, Underperforming, Risk, Sector.

Part B — MacroAnalysisEngine:
  User-triggered only.
  Sections: Geopolitical & Macro, Volatility Risk, Portfolio Risk Summary, Recommendations.

Both engines call Claude AI (claude-sonnet-4-6).
"""

import os
import json
import logging
from typing import List, Dict, Any, Tuple

logger = logging.getLogger("uvicorn.error")


# ── Category → Allocation Bucket Mapping ─────────────────────────────────────

_CATEGORY_TO_BUCKET: Dict[str, str] = {
    "Large Cap":              "large_cap",
    "Index":                  "large_cap",
    "ELSS":                   "large_cap",
    "Multi Cap":              "large_cap",
    "Flexi Cap":              "large_cap",
    "Value/Contra":           "large_cap",
    "Sectoral - Technology":  "large_cap",
    "Sectoral - Banking":     "large_cap",
    "Sectoral - Healthcare":  "large_cap",
    "Equity":                 "large_cap",
    "Large & Mid Cap":        "mid_cap",
    "Mid Cap":                "mid_cap",
    "Small Cap":              "small_cap",
    "Debt":                   "debt",
    "Liquid":                 "debt",
    "Debt - Short Term":      "debt",
    "Hybrid":                 "hybrid",
}

_INTERNATIONAL_KEYWORDS = [
    "international", "global", "us ", "nasdaq", "s&p 500",
    "world", "overseas", "foreign", "emerging market", "developed market",
    "us equity", "usa", "europe", "asia",
]

_AMC_PREFIXES = [
    "ICICI Prudential", "Aditya Birla Sun Life", "Mirae Asset",
    "Nippon India", "Baroda BNP Paribas", "Mahindra Manulife",
    "Canara Robeco", "Parag Parikh", "Motilal Oswal", "WhiteOak",
    "Bandhan", "Edelweiss", "Franklin", "Invesco", "Kotak",
    "Tata", "PGIM India", "Quant", "Sundaram", "UTI",
    "HDFC", "Axis", "SBI", "LIC", "DSP", "L&T", "HSBC",
]


def _extract_amc(fund_name: str) -> str:
    fn_upper = fund_name.upper()
    for amc in _AMC_PREFIXES:
        if amc.upper() in fn_upper:
            return amc
    return fund_name.split()[0] if fund_name else "Unknown"


def _strip_fences(raw: str) -> str:
    """Strip markdown code fences if Claude wrapped the JSON."""
    raw = raw.strip()
    if raw.startswith("```"):
        raw = raw[raw.index("\n") + 1:] if "\n" in raw else raw[3:]
        if raw.rstrip().endswith("```"):
            raw = raw.rstrip()[:-3].rstrip()
    return raw


# ── Union-Find cluster builder ────────────────────────────────────────────────

def _build_clusters_from_pairs(pairs: list, threshold: int = 50) -> list:
    """
    Python fallback: groups overlapping fund pairs (>= threshold%) into clusters
    using Union-Find. Returns a list of overlap_cluster dicts matching the schema
    Claude is asked to produce.
    """
    high = [p for p in pairs if p.get("overlap_percentage", 0) >= threshold]
    if not high:
        return []

    parent: Dict[str, str] = {}

    def find(x: str) -> str:
        if x not in parent:
            parent[x] = x
        while parent[x] != x:
            parent[x] = parent[parent[x]]   # path compression
            x = parent[x]
        return x

    def union(x: str, y: str) -> None:
        px, py = find(x), find(y)
        if px != py:
            parent[px] = py

    for p in high:
        union(p["fund_a"], p["fund_b"])

    from collections import defaultdict
    groups: Dict[str, List[str]] = defaultdict(list)
    all_funds = {f for p in high for f in (p["fund_a"], p["fund_b"])}
    for f in all_funds:
        groups[find(f)].append(f)

    clusters = []
    for fund_list in groups.values():
        if len(fund_list) < 2:
            continue
        fund_set  = set(fund_list)
        c_pairs   = [p for p in high if p["fund_a"] in fund_set and p["fund_b"] in fund_set]
        pcts      = [p["overlap_percentage"] for p in c_pairs]
        # Prefer index/passive funds; otherwise first alphabetically
        suggested = next(
            (f for f in sorted(fund_list)
             if any(kw in f.lower() for kw in ("index", "nifty", "sensex", "etf", "passive"))),
            sorted(fund_list)[0],
        )
        clusters.append({
            "cluster_name": "Overlap Cluster",
            "funds":         sorted(fund_list),
            "overlap_range": {"min": min(pcts), "max": max(pcts)},
            "suggested_fund": suggested,
            "recommendation": (
                "These funds invest in a nearly identical pool of stocks. "
                "Holding multiple funds with this level of overlap adds cost without "
                "improving diversification. Consider retaining only the suggested fund."
            ),
        })

    return clusters


# ═══════════════════════════════════════════════════════════════════════════════
# PART A — Portfolio Insights Engine
# ═══════════════════════════════════════════════════════════════════════════════

class PortfolioInsightsEngine:
    """
    Orchestrates Part A portfolio analysis for a family member's MF holdings.

    Usage:
        engine = PortfolioInsightsEngine(holdings, member_name)
        score, summary, insight_json = engine.run()
    """

    def __init__(self, holdings: list, member_name: str = "Member") -> None:
        self.holdings = [h for h in holdings if h.current_value > 0]
        self.member_name = member_name
        self.total_value = sum(h.current_value for h in self.holdings)

    # ── Module 1: Allocation Analysis ─────────────────────────────────────────

    def analyze_allocation(self) -> Dict[str, Any]:
        """
        Compute percentage breakdown across Large Cap, Mid Cap, Small Cap,
        Debt, Hybrid, and International. Flags categories exceeding 40%.
        """
        buckets: Dict[str, float] = {
            "large_cap": 0.0, "mid_cap": 0.0, "small_cap": 0.0,
            "debt": 0.0, "hybrid": 0.0, "international": 0.0,
        }

        for h in self.holdings:
            name_lower = h.fund_name.lower()
            if any(kw in name_lower for kw in _INTERNATIONAL_KEYWORDS):
                buckets["international"] += h.current_value
            else:
                bucket = _CATEGORY_TO_BUCKET.get(h.category, "large_cap")
                buckets[bucket] += h.current_value

        breakdown: Dict[str, float] = {
            k: round((v / self.total_value * 100), 1) if self.total_value else 0.0
            for k, v in buckets.items()
        }

        observations: List[str] = []
        risk_flags: List[str] = []

        for cat, pct in breakdown.items():
            if pct > 40:
                risk_flags.append(
                    f"{cat.replace('_', ' ').title()} allocation is {pct}%, "
                    f"exceeding the 40% single-category threshold."
                )

        if breakdown["international"] < 5:
            observations.append(
                "Portfolio has minimal international diversification — "
                "consider adding a global or US-focused fund for geographic spread."
            )
        if breakdown["debt"] < 10:
            observations.append(
                "Low debt allocation — portfolio may be vulnerable to equity market drawdowns. "
                "Consider adding a short-duration debt or hybrid fund as a cushion."
            )
        if breakdown["large_cap"] > 60:
            observations.append(
                "Portfolio is predominantly large-cap oriented, offering relative stability "
                "but limiting potential upside from mid/small-cap growth."
            )
        filled = sum(1 for v in breakdown.values() if v > 2)
        if filled <= 2:
            observations.append(
                "Portfolio is concentrated in very few asset classes. "
                "Broader diversification across equity sub-categories and debt is recommended."
            )

        return {
            "breakdown": breakdown,
            "observations": observations,
            "risk_flags": risk_flags,
        }

    # ── Module 2: Concentration Risk ─────────────────────────────────────────

    def analyze_concentration(self) -> Dict[str, Any]:
        """
        Checks top-2 fund, single AMC, and single category concentration.
        Returns a portfolio_risk dict with concentration_risk sub-dict.
        """
        flags: List[str] = []

        sorted_h = sorted(self.holdings, key=lambda h: h.current_value, reverse=True)

        top2_val = sum(h.current_value for h in sorted_h[:2])
        top2_pct = round(top2_val / self.total_value * 100, 1) if self.total_value else 0.0
        if top2_pct > 45:
            top2_names = " & ".join(h.fund_name for h in sorted_h[:2])
            flags.append(
                f"Top 2 funds ({top2_names}) account for {top2_pct}% of the portfolio, "
                f"exceeding the 45% concentration threshold."
            )

        amc_buckets: Dict[str, float] = {}
        for h in self.holdings:
            amc = _extract_amc(h.fund_name)
            amc_buckets[amc] = amc_buckets.get(amc, 0.0) + h.current_value
        top_amc = max(amc_buckets, key=amc_buckets.get) if amc_buckets else "Unknown"
        top_amc_pct = round(amc_buckets.get(top_amc, 0) / self.total_value * 100, 1) if self.total_value else 0.0
        if top_amc_pct > 50:
            flags.append(
                f"AMC '{top_amc}' holds {top_amc_pct}% of the portfolio, "
                f"exceeding the 50% single-AMC concentration limit."
            )

        cat_buckets: Dict[str, float] = {}
        for h in self.holdings:
            cat_buckets[h.category] = cat_buckets.get(h.category, 0.0) + h.current_value
        top_cat = max(cat_buckets, key=cat_buckets.get) if cat_buckets else "Unknown"
        top_cat_pct = round(cat_buckets.get(top_cat, 0) / self.total_value * 100, 1) if self.total_value else 0.0
        if top_cat_pct > 50:
            flags.append(
                f"Category '{top_cat}' dominates at {top_cat_pct}% of the portfolio, "
                f"exceeding the 50% category concentration limit."
            )

        return {
            "portfolio_risk": {
                "concentration_risk": {
                    "top_2_funds_percentage": top2_pct,
                    "top_amc_percentage": top_amc_pct,
                    "top_category_percentage": top_cat_pct,
                    "flags": flags,
                }
            }
        }

    # ── Module 3: AI-Generated Qualitative Insights (Part A) ─────────────────

    def generate_ai_insights(
        self,
        allocation: Dict[str, Any],
        concentration: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Calls Claude (Part A prompt) to produce:
          • overlapping_funds
          • underperforming_funds
          • sector_concentration

        Returns only those three keys — geopolitical/macro analysis belongs to Part B.
        """
        holdings_data = []
        amc_set = set()
        for h in self.holdings:
            gain_pct = (
                round((h.current_value - h.invested_value) / h.invested_value * 100, 1)
                if h.invested_value else 0.0
            )
            holdings_data.append({
                "fund_name":      h.fund_name,
                "category":       h.category,
                "isin":           h.isin or "",
                "invested_value": round(h.invested_value, 2),
                "current_value":  round(h.current_value, 2),
                "gain_pct":       gain_pct,
                "weight_pct":     round(h.current_value / self.total_value * 100, 1) if self.total_value else 0,
            })
            amc_set.add(_extract_amc(h.fund_name))

        fund_list_str = "\n".join(
            f"- {h['fund_name']} ({h['category']}) — ₹{h['current_value']:,.0f} ({h['weight_pct']}%, gain: {h['gain_pct']}%)"
            for h in sorted(holdings_data, key=lambda x: x["weight_pct"], reverse=True)
        )
        amc_list = sorted(amc_set)

        prompt = f"""You are an expert mutual fund portfolio analyst for Indian markets. Analyze the following mutual fund portfolio and return structured insights.

Portfolio Data:
- Fund holdings:
{fund_list_str}
- Category allocation: {json.dumps(allocation['breakdown'])}
- Number of funds: {len(self.holdings)}
- Total AMCs: {len(amc_list)} ({', '.join(amc_list[:6])}{', ...' if len(amc_list) > 6 else ''})

Your output must be valid JSON only. No markdown, no explanation outside the JSON. Use this exact structure:

{{
  "overlapping_funds": [
    {{
      "fund_a": "",
      "fund_b": "",
      "overlap_percentage": 0,
      "common_holdings": [],
      "observation": ""
    }}
  ],
  "overlap_clusters": [
    {{
      "cluster_name": "",
      "funds": [],
      "overlap_range": {{"min": 0, "max": 0}},
      "suggested_fund": "",
      "recommendation": ""
    }}
  ],
  "underperforming_funds": [
    {{
      "fund_name": "",
      "benchmark": "",
      "underperformance_1yr": 0,
      "underperformance_3yr": 0,
      "observation": ""
    }}
  ],
  "sector_concentration": {{
    "breakdown": {{}},
    "top_sectors": [],
    "risk_flags": []
  }}
}}

Rules you MUST follow:
1. overlapping_funds: Identify fund PAIRS from the holdings that share the same category or have likely top-stock overlap. Estimate overlap_percentage (0–100) based on category similarity and fund name keywords. Include only pairs with estimated overlap > 30%. Use EXACT fund names from the holdings. Flag overlap > 40% in observation. If no meaningful overlaps, return [].
2. overlap_clusters: From the overlapping_funds pairs with overlap_percentage >= 50, group fund names into connected clusters using transitivity (if A↔B and B↔C both exceed 50%, then A/B/C form one cluster). Each cluster must have >= 2 funds. cluster_name: a short category label such as "Large & Mid Cap Group" or "Mid Cap Overlap". funds: exact fund names from the holdings list. overlap_range.min/max: min and max overlap_percentage among all pairs within this cluster. suggested_fund: ONE exact fund name from the cluster's funds list — prefer index/passive funds over active funds; otherwise the fund with the highest gain_pct from the holdings. recommendation: 2–3 plain-language sentences explaining why these funds overlap and which single fund to retain. If no pairs have overlap >= 50%, return [].
3. underperforming_funds: For each fund, assign the most appropriate benchmark (Nifty 50 TRI for large-cap, Nifty Midcap 150 for mid-cap, Nifty Smallcap 250 for small-cap, CRISIL Composite Bond for debt). Flag as underperforming if the fund's gain_pct is meaningfully below typical category returns. underperformance_1yr and underperformance_3yr are in percentage points (positive = underperforming by that many %). Use EXACT fund names. If no underperformers, return [].
4. sector_concentration: Estimate sector weights across all funds based on their categories and ISINs. Include 5–8 sectors. breakdown values should sum to approximately 100. Flag sectors exceeding 30% in risk_flags.
5. Write all observations in simple language for retail investors. Maximum 2 sentences per observation.
6. Return ONLY the JSON object. No markdown fences, no extra text."""

        import anthropic as _anthropic
        client = _anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        msg = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=8192,
            messages=[{"role": "user", "content": prompt}],
        )

        raw = msg.content[0].text
        logger.info(
            "Part A AI insights received: stop_reason=%s, length=%d chars",
            msg.stop_reason, len(raw),
        )

        raw = _strip_fences(raw)

        try:
            result = json.loads(raw)
        except json.JSONDecodeError as exc:
            logger.error(
                "Part A JSON parse failure: %s\n--- raw (first 2000 chars) ---\n%s",
                exc, raw[:2000],
            )
            raise

        # Python fallback: build clusters if Claude didn't return them
        if not result.get("overlap_clusters"):
            result["overlap_clusters"] = _build_clusters_from_pairs(
                result.get("overlapping_funds", [])
            )

        return result

    # ── Module 4: Portfolio Health Score ─────────────────────────────────────

    def compute_score(self, insight_json: Dict[str, Any]) -> int:
        """
        Weighted score (0–100):
          • Diversification (allocation spread):  30 pts
          • Low overlap:                          25 pts
          • Performance vs benchmark:             25 pts
          • Low concentration risk:               20 pts
        """
        breakdown = insight_json.get("allocation_analysis", {}).get("breakdown", {})
        filled_buckets = sum(1 for v in breakdown.values() if v > 2)
        diversification_score = min(30, filled_buckets * 5)

        overlapping = insight_json.get("overlapping_funds", [])
        high_overlap = [o for o in overlapping if o.get("overlap_percentage", 0) > 40]
        overlap_score = max(0, 25 - len(high_overlap) * 8)

        underperforming = insight_json.get("underperforming_funds", [])
        perf_score = max(0, 25 - len(underperforming) * 6)

        conc_flags = (
            insight_json
            .get("portfolio_risk", {})
            .get("concentration_risk", {})
            .get("flags", [])
        )
        conc_score = max(0, 20 - len(conc_flags) * 7)

        return min(100, max(0, diversification_score + overlap_score + perf_score + conc_score))

    # ── Module 5: Human-Readable Summary ─────────────────────────────────────

    def generate_summary(self, score: int, insight_json: Dict[str, Any]) -> str:
        score_label = (
            "Excellent" if score >= 80 else
            "Good"      if score >= 60 else
            "Fair"      if score >= 40 else
            "Needs Attention"
        )

        overlaps        = len(insight_json.get("overlapping_funds", []))
        underperforming = len(insight_json.get("underperforming_funds", []))
        risk_flags      = insight_json.get("allocation_analysis", {}).get("risk_flags", [])
        conc_flags      = (
            insight_json.get("portfolio_risk", {})
            .get("concentration_risk", {})
            .get("flags", [])
        )

        summary = (
            f"Portfolio health is {score_label} ({score}/100) across "
            f"{len(self.holdings)} active fund(s) "
            f"with a total value of ₹{self.total_value:,.0f}."
        )

        if risk_flags:
            summary += f" {risk_flags[0]}"
        elif conc_flags:
            summary += f" {conc_flags[0]}"
        elif overlaps > 0:
            summary += (
                f" {overlaps} fund pair(s) show significant overlap — "
                f"consider consolidating to reduce redundancy."
            )
        elif underperforming > 0:
            summary += (
                f" {underperforming} fund(s) are lagging their benchmarks — "
                f"review these positions and consider switching."
            )
        else:
            summary += (
                " Diversification and fund selection appear well-balanced "
                "with no major red flags detected."
            )

        return summary

    # ── Orchestrator ──────────────────────────────────────────────────────────

    def run(self) -> Tuple[int, str, Dict[str, Any]]:
        """
        Execute the full Part A analysis pipeline.

        Returns:
            (portfolio_score: int, summary: str, insight_json: dict)
        """
        if not self.holdings:
            raise ValueError(
                "No portfolio data found for this member. "
                "Please upload a CAS statement first."
            )

        allocation    = self.analyze_allocation()
        concentration = self.analyze_concentration()
        ai_insights   = self.generate_ai_insights(allocation, concentration)

        insight_json: Dict[str, Any] = {
            "allocation_analysis":   allocation,
            "overlapping_funds":     ai_insights.get("overlapping_funds", []),
            "overlap_clusters":      ai_insights.get("overlap_clusters", []),
            "underperforming_funds": ai_insights.get("underperforming_funds", []),
            "portfolio_risk":        concentration["portfolio_risk"],
            "sector_concentration":  ai_insights.get("sector_concentration", {
                "breakdown": {}, "top_sectors": [], "risk_flags": [],
            }),
        }

        score   = self.compute_score(insight_json)
        summary = self.generate_summary(score, insight_json)

        return score, summary, insight_json


# ═══════════════════════════════════════════════════════════════════════════════
# PART B — Macro Analysis Engine (user-triggered only)
# ═══════════════════════════════════════════════════════════════════════════════

class MacroAnalysisEngine:
    """
    Generates geopolitical/macro analysis and recommendations for a portfolio.
    Called only on explicit user action — never auto-triggered.

    Usage:
        engine = MacroAnalysisEngine(holdings, member_name)
        macro_analysis_json, recommendations_json, raw_prompt = engine.run()
    """

    def __init__(self, holdings: list, member_name: str = "Member") -> None:
        self.holdings = [h for h in holdings if h.current_value > 0]
        self.member_name = member_name
        self.total_value = sum(h.current_value for h in self.holdings)

    def _build_allocation(self) -> Dict[str, float]:
        buckets: Dict[str, float] = {
            "large_cap": 0.0, "mid_cap": 0.0, "small_cap": 0.0,
            "debt": 0.0, "hybrid": 0.0, "international": 0.0,
        }
        for h in self.holdings:
            name_lower = h.fund_name.lower()
            if any(kw in name_lower for kw in _INTERNATIONAL_KEYWORDS):
                buckets["international"] += h.current_value
            else:
                bucket = _CATEGORY_TO_BUCKET.get(h.category, "large_cap")
                buckets[bucket] += h.current_value
        return {
            k: round((v / self.total_value * 100), 1) if self.total_value else 0.0
            for k, v in buckets.items()
        }

    def _build_prompt(self) -> str:
        allocation = self._build_allocation()

        fund_list_str = "\n".join(
            f"- {h.fund_name} ({h.category}) — "
            f"{round(h.current_value / self.total_value * 100, 1) if self.total_value else 0}%"
            for h in sorted(self.holdings, key=lambda h: h.current_value, reverse=True)
        )

        amc_set = {_extract_amc(h.fund_name) for h in self.holdings}
        amc_count = len(amc_set)

        # Rough sector exposure hint from categories
        category_counts: Dict[str, int] = {}
        for h in self.holdings:
            category_counts[h.category] = category_counts.get(h.category, 0) + 1
        sector_hint = ", ".join(f"{k}: {v} fund(s)" for k, v in category_counts.items())

        prompt = f"""You are a macro and mutual fund portfolio analyst for Indian markets. Analyze this mutual fund portfolio and identify risks and opportunities based on current macroeconomic and geopolitical conditions.

Consider the following macro factors:
- Interest rate changes in India (RBI policy stance)
- Inflation trends (CPI and WPI)
- Crude oil price movements and impact on Indian economy
- USD/INR exchange rate pressure
- Global equity market trends (US, China, Europe)
- FII and DII flows into Indian markets
- Government policy changes (budget, PLI schemes, infrastructure spending)
- Geopolitical events (Russia-Ukraine, US-China tensions, Middle East)

Portfolio Data:
- Fund holdings:
{fund_list_str}
- Category allocation: {json.dumps(allocation)}
- Sector exposure (by category): {sector_hint}
- Number of funds: {len(self.holdings)}
- Total AMCs: {amc_count}

Your output must be valid JSON only. No markdown, no explanation outside the JSON. Use this exact structure:

{{
  "macro_risks": [
    {{
      "risk_factor": "",
      "description": "",
      "affected_sectors": [],
      "severity": "high | medium | low",
      "portfolio_impact": ""
    }}
  ],
  "macro_tailwinds": [
    {{
      "factor": "",
      "description": "",
      "benefiting_sectors": [],
      "portfolio_impact": ""
    }}
  ],
  "volatility_risk": {{
    "market_cap_risk": "",
    "sector_concentration_risk": "",
    "overall_volatility_rating": "high | medium | low",
    "explanation": ""
  }},
  "portfolio_risk_summary": "",
  "recommendations": [
    {{
      "priority": "high | medium | low",
      "action": "",
      "rationale": "",
      "category": "rebalancing | diversification | risk_reduction | opportunity"
    }}
  ]
}}

Rules:
1. macro_risks: Generate 3–5 risks tailored specifically to this portfolio's category and sector mix. severity must be exactly "high", "medium", or "low".
2. macro_tailwinds: Generate 2–3 tailwinds relevant to this portfolio's holdings. Be specific.
3. volatility_risk: Assess overall portfolio volatility based on market-cap composition and sector concentration. overall_volatility_rating must be "high", "medium", or "low".
4. portfolio_risk_summary: 2–3 sentences summarising the overall macro risk picture for this specific portfolio.
5. recommendations: Generate 3–5 actionable recommendations. priority must be "high", "medium", or "low". category must be one of the four allowed values.
6. Write all descriptions in simple language for retail investors. Maximum 2 sentences per field. No financial jargon.
7. Return ONLY the JSON object. No markdown fences, no extra text."""

        return prompt

    def run(self) -> Tuple[Dict[str, Any], List[Any], str]:
        """
        Generate Part B macro analysis via Claude.

        Returns:
            (macro_analysis_json, recommendations_json, raw_prompt)
        """
        if not self.holdings:
            raise ValueError(
                "No portfolio data found for this member. "
                "Please upload a CAS statement first."
            )

        raw_prompt = self._build_prompt()

        import anthropic as _anthropic
        client = _anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        msg = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=8192,
            messages=[{"role": "user", "content": raw_prompt}],
        )

        raw = msg.content[0].text
        logger.info(
            "Part B macro analysis received: stop_reason=%s, length=%d chars",
            msg.stop_reason, len(raw),
        )

        raw = _strip_fences(raw)

        try:
            result = json.loads(raw)
        except json.JSONDecodeError as exc:
            logger.error(
                "Part B JSON parse failure: %s\n--- raw (first 2000 chars) ---\n%s",
                exc, raw[:2000],
            )
            raise

        recommendations = result.pop("recommendations", [])
        macro_analysis  = result  # macro_risks, macro_tailwinds, volatility_risk, portfolio_risk_summary

        return macro_analysis, recommendations, raw_prompt

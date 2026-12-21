"""Temporal Risk Assessment Engine.

Fuses outputs from Drowsiness, Alcohol-Risk, and Distress detectors using:
- Minimum persistence rules (prevents single-frame false positives)
- Explainable factor breakdowns
- Composite 0-100 risk score and 5-tier severity classification
- Per-category cooldown suppression to avoid alert spam
- Mandatory non-confirmation / non-diagnostic disclaimers
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

from app.detectors import ALCOHOL_DISCLAIMER, CARDIAC_DISTRESS_DISCLAIMER


@dataclass
class RiskConfig:
    # Drowsiness timing thresholds
    eye_closure_medium_s: float = 0.9
    eye_closure_high_s: float = 1.5
    yawn_persistence_s: float = 1.8
    head_nod_persistence_s: float = 2.0
    perclos_high: float = 0.35

    # Alcohol timing rules (multi-indicator requirement)
    alcohol_container_repeat_hits: int = 3

    # Distress rules
    distress_droop_s: float = 3.0
    distress_unresponsive_s: float = 6.0

    # Alert deduplication cooldown (seconds)
    alert_cooldown_s: float = 15.0

    # Sensitivity multiplier: low (0.8), standard (1.0), high (1.2)
    sensitivity_multiplier: float = 1.0


@dataclass
class TriggeredRiskEvent:
    category: str       # drowsiness | alcohol_risk | cardiac_distress
    severity: str       # LOW | MEDIUM | HIGH | CRITICAL
    risk_score: float
    confidence: float
    duration_seconds: float
    summary: str
    explanation: Dict[str, Any] = field(default_factory=dict)
    disclaimer: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class RiskAssessment:
    timestamp: float
    composite_score: float
    severity: str  # NORMAL | LOW | MEDIUM | HIGH | CRITICAL
    drowsiness_score: float
    alcohol_risk_score: float
    distress_score: float
    factors: List[str]
    triggered_events: List[TriggeredRiskEvent]
    active_disclaimers: List[str]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "timestamp": round(self.timestamp, 3),
            "composite_score": round(self.composite_score, 1),
            "severity": self.severity,
            "drowsiness_score": round(self.drowsiness_score, 1),
            "alcohol_risk_score": round(self.alcohol_risk_score, 1),
            "distress_score": round(self.distress_score, 1),
            "factors": list(self.factors),
            "triggered_events": [e.to_dict() for e in self.triggered_events],
            "active_disclaimers": list(self.active_disclaimers),
        }


def _score_to_severity(score: float, has_critical_distress: bool = False) -> str:
    if has_critical_distress or score >= 85.0:
        return "CRITICAL"
    if score >= 65.0:
        return "HIGH"
    if score >= 40.0:
        return "MEDIUM"
    if score >= 18.0:
        return "LOW"
    return "NORMAL"


class RiskEngine:
    """Stateful temporal risk fusion engine with per-session cooldown tracking."""

    def __init__(self, config: Optional[RiskConfig] = None) -> None:
        self.config = config or RiskConfig()
        self._last_alert_ts: Dict[str, Dict[str, float]] = {}

    def reset_session(self, session_key: str) -> None:
        self._last_alert_ts.pop(session_key, None)

    def _can_emit(self, session_key: str, category: str, timestamp: float) -> bool:
        session_map = self._last_alert_ts.setdefault(session_key, {})
        last = session_map.get(category)
        if last is None or (timestamp - last) >= self.config.alert_cooldown_s:
            session_map[category] = timestamp
            return True
        return False

    def evaluate(
        self,
        session_key: str,
        drowsiness: Dict[str, Any],
        alcohol: Dict[str, Any],
        distress: Dict[str, Any],
        timestamp: float,
    ) -> RiskAssessment:
        mult = self.config.sensitivity_multiplier
        factors: List[str] = []
        disclaimers: List[str] = []
        events: List[TriggeredRiskEvent] = []

        # ------------------------------------------------------------------
        # 1. Drowsiness & Sleep Deprivation Score (0-100)
        # ------------------------------------------------------------------
        d_score = 0.0
        d_reasons: Dict[str, Any] = {}
        eye_dur = float(drowsiness.get("eye_closure_duration_s", 0.0) or 0.0)
        yawn_dur = float(drowsiness.get("yawn_duration_s", 0.0) or 0.0)
        nod_dur = float(drowsiness.get("head_nod_duration_s", 0.0) or 0.0)
        perclos = float(drowsiness.get("perclos_60s", 0.0) or 0.0)
        blinks_pm = float(drowsiness.get("blinks_per_minute", 0.0) or 0.0)

        if eye_dur >= self.config.eye_closure_high_s:
            d_score += 65.0
            factors.append("Prolonged eye closure ({0:.1f}s)".format(eye_dur))
            d_reasons["prolonged_eye_closure_s"] = eye_dur
        elif eye_dur >= self.config.eye_closure_medium_s:
            d_score += 40.0
            factors.append("Extended eye closure ({0:.1f}s)".format(eye_dur))
            d_reasons["extended_eye_closure_s"] = eye_dur

        if yawn_dur >= self.config.yawn_persistence_s:
            d_score += 28.0
            factors.append("Sustained yawning ({0:.1f}s)".format(yawn_dur))
            d_reasons["yawn_duration_s"] = yawn_dur

        if nod_dur >= self.config.head_nod_persistence_s:
            d_score += 30.0
            factors.append("Sustained forward head nod ({0:.1f}s)".format(nod_dur))
            d_reasons["head_nod_duration_s"] = nod_dur

        if perclos >= self.config.perclos_high:
            d_score += 25.0
            factors.append("Elevated PERCLOS ({0:.0f}%)".format(perclos * 100.0))
            d_reasons["perclos_60s"] = perclos

        if blinks_pm >= 32.0:
            d_score += 12.0
            factors.append("High blink frequency ({0:.0f}/min)".format(blinks_pm))
            d_reasons["blinks_per_minute"] = blinks_pm

        d_score = min(100.0, d_score * mult)

        if d_score >= 40.0 and self._can_emit(session_key, "drowsiness", timestamp):
            sev = _score_to_severity(d_score)
            events.append(
                TriggeredRiskEvent(
                    category="drowsiness",
                    severity=sev,
                    risk_score=round(d_score, 1),
                    confidence=0.85 if eye_dur >= self.config.eye_closure_high_s else 0.72,
                    duration_seconds=round(max(eye_dur, yawn_dur, nod_dur), 2),
                    summary="Drowsiness risk detected: " + "; ".join(
                        [k.replace("_", " ") for k in d_reasons.keys()]
                    ),
                    explanation=d_reasons,
                    disclaimer="Vision-based fatigue indicator; driver must stop and rest if tired.",
                )
            )

        # ------------------------------------------------------------------
        # 2. Alcohol-Related Impairment Risk Score (0-100)
        # ------------------------------------------------------------------
        a_score = 0.0
        a_reasons: Dict[str, Any] = {}
        container_detected = bool(alcohol.get("container_detected", False))
        container_hits_30s = int(alcohol.get("container_count_30s", 0) or 0)
        sway_score = float(alcohol.get("sway_score", 0.0) or 0.0)
        abnormal_behav = bool(alcohol.get("abnormal_behaviour", False))
        classification = str(alcohol.get("classification", "no_risk_detected"))

        if container_detected or container_hits_30s >= self.config.alcohol_container_repeat_hits:
            a_score += 32.0
            factors.append("Visible container detected ({0} hits/30s)".format(container_hits_30s))
            a_reasons["container_hits_30s"] = container_hits_30s
            disclaimers.append(ALCOHOL_DISCLAIMER)

        if abnormal_behav:
            a_score += 35.0
            factors.append("Abnormal head sway pattern (score {0:.2f})".format(sway_score))
            a_reasons["sway_score"] = sway_score
            a_reasons["yaw_std"] = alcohol.get("yaw_std", 0.0)
            a_reasons["roll_std"] = alcohol.get("roll_std", 0.0)

        if classification == "suspected_impairment":
            a_score += 18.0
            a_reasons["multi_indicator_rule"] = True
            if ALCOHOL_DISCLAIMER not in disclaimers:
                disclaimers.append(ALCOHOL_DISCLAIMER)

        a_score = min(100.0, a_score * mult)

        # Require multi-indicator risk (>= 50 after fusion) to raise alcohol warning
        if (
            classification == "suspected_impairment"
            and a_score >= 45.0
            and self._can_emit(session_key, "alcohol_risk", timestamp)
        ):
            sev = _score_to_severity(a_score)
            events.append(
                TriggeredRiskEvent(
                    category="alcohol_risk",
                    severity=sev,
                    risk_score=round(a_score, 1),
                    confidence=0.68,
                    duration_seconds=15.0 if abnormal_behav else 0.0,
                    summary="Suspected alcohol-related impairment risk (multi-indicator)",
                    explanation=a_reasons,
                    disclaimer=ALCOHOL_DISCLAIMER,
                )
            )

        # ------------------------------------------------------------------
        # 3. Potential Cardiac / Medical Distress Score (0-100)
        # ------------------------------------------------------------------
        m_score = 0.0
        m_reasons: Dict[str, Any] = {}
        unresponsive = bool(distress.get("visual_unresponsiveness", False))
        unresp_dur = float(distress.get("unresponsive_duration_s", 0.0) or 0.0)
        sustained_droop = bool(distress.get("sustained_head_droop", False))
        droop_dur = float(distress.get("head_droop_duration_s", 0.0) or 0.0)
        lateral_collapse = bool(distress.get("lateral_collapse", False))
        sudden_drop = bool(distress.get("sudden_posture_drop", False))

        if unresponsive:
            m_score += 90.0
            factors.append("Visual unresponsiveness ({0:.1f}s)".format(unresp_dur))
            m_reasons["unresponsive_duration_s"] = unresp_dur
            disclaimers.append(CARDIAC_DISTRESS_DISCLAIMER)
        if sustained_droop:
            m_score += 48.0
            factors.append("Sustained head droop ({0:.1f}s)".format(droop_dur))
            m_reasons["head_droop_duration_s"] = droop_dur
            if CARDIAC_DISTRESS_DISCLAIMER not in disclaimers:
                disclaimers.append(CARDIAC_DISTRESS_DISCLAIMER)
        if lateral_collapse:
            m_score += 45.0
            factors.append("Sustained lateral posture collapse")
            m_reasons["lateral_collapse"] = True
            if CARDIAC_DISTRESS_DISCLAIMER not in disclaimers:
                disclaimers.append(CARDIAC_DISTRESS_DISCLAIMER)
        if sudden_drop:
            m_score += 25.0
            factors.append("Sudden downward head drop velocity")
            m_reasons["drop_velocity_norm_per_s"] = distress.get(
                "drop_velocity_norm_per_s", 0.0
            )

        m_score = min(100.0, m_score * mult)
        critical_distress = unresponsive

        if (
            (unresponsive or bool(distress.get("distress_flag", False)))
            and m_score >= 45.0
            and self._can_emit(session_key, "cardiac_distress", timestamp)
        ):
            sev = _score_to_severity(m_score, has_critical_distress=critical_distress)
            events.append(
                TriggeredRiskEvent(
                    category="cardiac_distress",
                    severity=sev,
                    risk_score=round(m_score, 1),
                    confidence=0.78 if unresponsive else 0.65,
                    duration_seconds=round(max(unresp_dur, droop_dur), 2),
                    summary="Possible medical distress / unresponsiveness pattern detected",
                    explanation=m_reasons,
                    disclaimer=CARDIAC_DISTRESS_DISCLAIMER,
                )
            )

        # ------------------------------------------------------------------
        # Composite fusion: dominant risk + synergy bump for multiple risks
        # ------------------------------------------------------------------
        active_risks = sum(1 for val in (d_score, a_score, m_score) if val >= 30.0)
        synergy = 8.0 * max(0, active_risks - 1)
        composite = min(100.0, max(d_score, a_score, m_score) + synergy)
        overall_severity = _score_to_severity(
            composite, has_critical_distress=critical_distress
        )

        return RiskAssessment(
            timestamp=timestamp,
            composite_score=round(composite, 1),
            severity=overall_severity,
            drowsiness_score=round(d_score, 1),
            alcohol_risk_score=round(a_score, 1),
            distress_score=round(m_score, 1),
            factors=factors,
            triggered_events=events,
            active_disclaimers=disclaimers,
        )

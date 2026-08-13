# Phase 7E — Form Applicability & Availability Display Contract

Delivery date: 2026-08-11 (Asia/Shanghai)  
Scope: Availability UI visibility and Feature Applicability boundary  
Final classification: `PHASE7E_AVAILABILITY_DISPLAY_RULE_PASS`

This delivery implements the product rule **“有数据 → 展示；无数据 → 隐藏；数据不确定 → 不推断”** for `PlayerAvailability`. It is a presentation-layer and public-semantics adjustment only. It does not manufacture availability data, redefine an empty result as no injury, or change the current Feature/Completeness contract.

The frozen quality gates remain:

- `dataCompleteness >= 70`
- `confidence >= 60`

No threshold, Provider, Team Availability Scheduler, historical record, Challenge, Combo, odds-locking rule or Phase 6 bootstrap behavior was changed.

## 1. Product decision

The presence of at least one reliable `PlayerAvailability` record is the only condition under which an Availability module may occupy public UI space.

| Data state | Public UI | Backend / Feature meaning |
|---|---|---|
| One or more reliable records | Render the module and only the real records | `AVAILABLE` |
| Zero reliable records | Hide the entire module and reclaim its layout space | `UNKNOWN` / `MISSING` |
| Provider type is `UNKNOWN` | Display as an unknown status without guessing a cause | Preserve `UNKNOWN` |

Zero rows do **not** prove that both teams are healthy. Therefore the UI must not display:

- `暂无伤停`
- `0人伤停`
- `双方阵容完整`
- `暂无人员缺席`
- `伤停未知`

The internal development flag `AVAILABILITY_UNKNOWN` is also not exposed to ordinary users.

## 2. Match detail behavior

The match-detail Availability module now requires both conditions:

1. `playerAvailability.available === true`;
2. `home.length + away.length > 0`.

When either condition is false, the entire `伤停与停赛` article is omitted. No empty card, explanatory placeholder or reserved grid column is generated.

When reliable records exist:

- records are grouped by home and away team;
- a team group is rendered only when that team has at least one record;
- every row displays player name, Provider-derived status and reason;
- only explicit `INJURY` is labelled `伤病`;
- only explicit `SUSPENSION` is labelled `停赛`;
- `UNKNOWN` is labelled `缺席原因未分类`, without inferring injury or suspension;
- absent Provider reason is described only as `来源未提供具体原因`.

Legacy `MatchNews` fallback records are not treated as reliable `PlayerAvailability` and cannot independently make the module visible.

Implementation: `frontend/src/components/match-detail/TeamIntelligence.tsx`.

## 3. AI analysis behavior

The AI analysis page determines public Availability visibility from the real snapshot `features.availability.items` array. Only `items.length > 0` renders the `伤停与停赛` summary.

When rendered, it shows the Provider-derived aggregates:

- `已知伤病` from `knownInjury`;
- `已知停赛` from `knownSuspension`;
- `其它未知状态` from `unknown`.

When no real items exist:

- the complete Availability summary is omitted;
- the unavailable `availability` breakdown chip is omitted from the public completeness detail;
- `AVAILABILITY_UNKNOWN` is filtered from public risk flags.

The stored overall `dataCompleteness` value is still displayed unchanged. Hiding an inapplicable public UI block does not recalculate the score or add points.

Implementation: `frontend/src/components/match-detail/MatchAIAnalysis.tsx` and the response type in `frontend/src/services/phase7a.ts`.

## 4. Today Match Card and Dashboard

The current Today Match Card and Dashboard do not render Availability counts, labels or empty-state indicators. The delivery verified that neither surface contains the prohibited empty/unknown wording.

If a future card introduces an Availability indicator, it must use the same rule: at least one reliable record is required; otherwise the indicator must not occupy UI space.

No `0伤停`, `暂无伤停` or `伤停未知` metric was added.

## 5. Backend semantic boundary

Frontend visibility is not a backend medical conclusion.

The backend continues to preserve the existing states:

- `AVAILABLE`
- `MISSING`
- `UNKNOWN`

Zero `PlayerAvailability` rows remain `UNKNOWN` / `MISSING`. This delivery introduces no `NO_INJURY` state and performs no conversion from an empty query result to a healthy-squad conclusion.

No backend service, Prisma schema, scheduler or stored historical row was modified by this delivery.

## 6. Feature Applicability and Completeness boundary

UI applicability and scoring applicability are separate contracts:

```text
PlayerAvailability rows
        |
        +-- Public UI visibility: rows > 0 => render; rows = 0 => omit
        |
        +-- Feature scoring: continue using the existing Feature Contract
```

This delivery does not:

- grant Availability full points when the UI is hidden;
- remove Availability from the Completeness denominator;
- increase Completeness because a module is not shown;
- change the current Availability weight;
- modify recent-form scoring or Form Feature applicability.

Any future denominator change must be introduced through one unified Feature Applicability contract, with its own audit and regression coverage. It cannot be inferred from presentation visibility.

## 7. Non-fabrication cleanup

The static match-intelligence demo previously contained a hard-coded statement that three rotation players were unavailable. That fabricated Availability event was removed. Availability content must now originate from actual records rather than a presentation fixture.

Implementation: `frontend/src/components/match-detail/MatchIntel.tsx`.

## 8. Regression verification

Automated browser regression: `scripts/verify-phase7e-availability-ui.cjs`.

The script selects one local match with zero records and one match with real records, then validates the rendered UI through a headless browser.

| Scenario | Fixture used | Expected | Result |
|---|---:|---|---|
| A: zero `PlayerAvailability` | Match 3215 | No `伤停与停赛` module and no prohibited placeholder | PASS |
| B: real `PlayerAvailability` exists | Match 2932 | Module and a real player name are visible | PASS |
| Internal state protection | Both matches | No public `AVAILABILITY_UNKNOWN` | PASS |

Observed regression output:

```json
{
  "zeroModuleHidden": true,
  "zeroHasNoPlaceholder": true,
  "positiveModuleVisible": true,
  "positivePlayerVisible": true,
  "internalStatusHidden": true,
  "pass": true
}
```

Additional verification:

- changed-file ESLint: PASS;
- frontend TypeScript `tsc --noEmit`: PASS;
- Next.js production build: PASS;
- Today Match Card / Dashboard prohibited-placeholder scan: PASS.

The repository-wide lint command still reports six pre-existing React effect violations outside this delivery's modified files. They are unrelated to the Availability rule and were not changed opportunistically.

## 9. Protected Phase 7E scope

This adjustment does not interrupt or broaden the remaining Phase 7E work. The following remain protected:

- 70/60 quality gates;
- Team Availability Scheduler cadence and behavior;
- Provider selection and request policy;
- stored current and historical Availability data;
- FeatureSnapshot immutability;
- Completeness weights and denominator;
- Challenge and Combo publication requirements.

## 10. Acceptance conclusion

The Availability presentation contract is implemented and verified:

- reliable data exists → show real records;
- no reliable data → omit the complete UI module;
- Provider state is uncertain → preserve uncertainty and do not infer;
- UI omission → no effect on backend state or Feature score.

Final classification: `PHASE7E_AVAILABILITY_DISPLAY_RULE_PASS`.


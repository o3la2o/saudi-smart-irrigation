# Implemented simulation assumptions

This is a synthetic classroom model of a four-zone date-palm case study in Al-Ahsa. **None of the numerical settings below is a measured Saudi farm value, legal quota, crop-water recommendation, or validated agronomic parameter.** A real installation requires site measurements, crop/soil calibration, a supply agreement and externally verified water quality. Saudi context and source boundaries are in PROJECT_DESIGN.md.

The parameter set below was fixed before running the 20-seed comparison. The initial unit tests used short episodes and checked correctness; no performance tuning was performed on the comparison results.

## Time, storage and constraints

| Parameter | Fixed teaching value |
|---|---|
| Zones / episode / interval | 4 / 30 days / 6 hours (120 decisions) |
| Root-zone bucket | 1,000 L per zone; relative storage is 0–1 |
| Initial relative moisture | 0.60, 0.55, 0.62, 0.58; hidden random perturbation SD 0.015 |
| Tank capacity / initial volume | 1,600 L / 1,000 L |
| Normal scheduled refill | 650 L at 00:00 daily, including day 1; tank overflow is discarded and recorded |
| Normal daily delivery allowance | 700 L, resets at 00:00; this is an illustrative supply setting |
| Pump limit | 400 L per six-hour interval |
| Discrete irrigation choices | 0, 100, 200 L per zone: 81 joint plans |
| Irrigation efficiency | 0.90; 10% of delivered water does not enter the soil bucket |
| Stress / target / excess levels | 0.30 / 0.55 / 0.85 relative storage |
| Shortage period | Days 10–24 inclusive; refill 260 L/day, allowance 350 L/day |

Soil evolution for each interval is `raw = old + 0.90 × deliveredLitres / 1000 − depletion`. New storage is `max(0,min(1,raw))`; positive excess above 1 is recorded as drainage; negative storage is recorded as unmet demand. This is a lumped six-hour balance, with delivery and demand aggregated in the interval. No rain, salinity, yield, growth stage, valve failure or seepage model is included.

## Weather and observation model

Four repeating temperature means are 31, 35, 42 and 37 °C, plus a slow sinusoidal component of amplitude 2 °C and independent normal noise with SD 1.2 °C. These are synthetic test conditions, not an Al-Ahsa weather record or forecast.

Estimated depletion per interval is `max(0.008,0.025 + 0.0012 × (currentTemperature − 28))` multiplied by zone factors `[1.00,0.90,1.10,0.95]`. True depletion has independent 10% relative normal noise, clipped to 70–130% of the estimate. The current temperature is available to the controller. Future random values are not.

Normal sensors report start-of-interval actual moisture plus Gaussian noise SD 0.025, clipped to 0–1. Fault windows span days 6–23 inclusive:

- **Normal:** no injected sensor faults; normal supply.
- **Missing:** each zone reading is missing independently with probability 0.45 inside the fault window.
- **Stuck:** Zone 2 (array index 1) reports 0.86 plus noise SD 0.004, regardless of its soil state.
- **Shortage:** normal sensors, restricted refill and allowance during days 10–24.
- **Combined:** Zone 2 stuck high; other zone readings independently missing with probability 0.45; shortage also applies.

The same pre-generated initial-state, weather, demand-noise, sensor-noise and missingness random draws are used for every controller in a given seed/scenario. All random channels are drawn every step regardless of scenario. Measurements can differ across controllers because their own soil trajectories differ. Seeds 1–20 are used for the benchmark; seed 7 is the illustrative animation case and is also included in that benchmark.

## Bayesian model

Each zone maintains a joint distribution across 11 moisture bins (0.0, 0.1, …, 1.0) and two sensor states (normal/stuck high): 22 probabilities. The initial moisture prior is a discretized Gaussian around each nominal initial value, SD 0.085. Initial fault probability is 0.02.

The prediction step uses the previously delivered water and previous estimated depletion. Each possible state transitions to its predicted moisture with a three-point process spread at `−0.025, 0, +0.025` (weights 0.25, 0.50, 0.25); mass is linearly split between adjacent bins. The normal→fault probability is 0.008 per interval, and fault→normal probability is 0.012. Binning adds approximation error; uncertainty is not a calibrated confidence guarantee.

The observation update uses Gaussian likelihoods: normal reading SD 0.04 around the moisture bin; stuck-high reading SD 0.05 around 0.86. A tiny likelihood floor avoids numerical underflow. A missing observation skips the evidence update while retaining model prediction. The model knows this failure mode can occur; it does not know which zone is faulty or when injection starts. Other fault magnitudes/types are outside the current experiment.

## Common optimization objective and controls

Both the sensor controller and Bayesian controller enumerate the same 81 actions, reject plans that exceed tank, pump or remaining daily allowance, and minimize the same one-interval objective:

`sum_z E[35 × max(0,0.55 − nextMoisture)^2 + 6 × max(0,nextMoisture − 0.85)^2 + 8 × max(0,rawMoisture − 1)^2] + 0.0007 × totalDeliveredLitres`

The Bayesian controller averages across its moisture belief. The sensor controller uses a point belief at the observed moisture; when missing, it predicts its last estimate using watering history and estimated depletion. Ties prefer lower water use, then deterministic enumeration order. This is an exact finite constrained search for the stated immediate loss, not an optimal long-horizon schedule. It does not forecast using future realized weather or soil truth. The public supply schedule is exposed for extensibility; the current score uses only current constraints and the current estimated depletion.

The fixed baseline requests 100 L per zone at 00:00 and 12:00 (800 L/day before limits). Physical enforcement trims infeasible requests in rotating zone order, in 100 L increments. Its requested budget exceedances are separately counted. No controller is allowed to execute an infeasible plan.

## Information boundary and outputs

`decide(controller, observation)` receives only step/day/hour, readings, current temperature, estimated depletion, tank volume, remaining allowance, previously delivered actions, previous estimated depletion, and the known next-refill schedule. It never receives actual moisture, fault labels, seed, future weather, or the evaluator object. Estimation error is calculated after action selection, solely by the evaluator.

Frame `readings`, `estimates`, `faultProb`, and `actualBefore` refer to the **start** of the interval. Frame `actual`, `tankAfter` and cumulative totals refer to its **end**. `tankBefore` is after that interval's scheduled refill. Both actual-moisture fields, `faultActive` and `depletionActual` are evaluator-only fields for the demonstration, never policy inputs.

Metrics:

- `waterLitres`: delivered irrigation volume (includes the modeled 10% delivery inefficiency).
- `stressZoneHours`: 6 hours for each zone whose end-of-interval moisture is below 0.30; a coarse sampling measure, maximum 2,880 for four zones over 30 days.
- `deficit`: sum of end-of-interval relative-moisture deficits below 0.30 × 6 hours; units relative-moisture × zone-hours.
- `violations`: executed infeasible plans. Expected to be zero for all controllers because of explicit enforcement; zero does not establish controller superiority.
- `infeasibleRequests`: fixed plans that required trimming; constrained optimizer requests are feasible by construction.
- `meanError`: mean absolute start-of-interval estimation error across all zones and decisions.

`results/summary.json` includes measured per-controller metric summaries (mean, sample SD, minimum, maximum), paired Bayesian-minus-baseline differences, metadata and every individual run. `results/runs.csv` contains all 300 controller runs. Negative paired stress differences favor Bayesian; negative water differences mean less delivered water, which must be interpreted together with stress. No real farm water-saving claim follows from these synthetic results.

Run `node --test tests/simulation.test.cjs` to check invariants and `node run-experiments.cjs` to regenerate outcomes, the browser data file, and the full seed-7 stuck trace. No network, packages or API keys are required. Tests do not substitute for field validation, alternative-parameter sensitivity analysis, or the team's own interpretation.

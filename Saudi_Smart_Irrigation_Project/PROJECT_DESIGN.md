# Saudi Smart Irrigation — implemented project design

**CS3081 | Presentation: 5 October 2026 | Status: working synthetic simulator, interactive demonstration and measured experiments.**

AI-assisted learning material: the team must understand, adapt and contribute its own work under the course guideline's 25% limit on AI-generated submitted content. The software and presentation do not complete the remaining course deliverables.

## 1. Research question and setting

Can a Bayesian irrigation agent reduce simulated crop water stress under misleading or missing moisture readings, while respecting the same water supply and pump limits as simpler controllers?

The implemented case study represents four date-palm irrigation zones in an illustrative Al-Ahsa setting, a tank, one pump and drip lines. It assumes a network supplies reclaimed water on a schedule. No named farm, supply agreement or water-quality approval has been obtained. FAO documents Saudi smart-irrigation demonstrations involving sensors and controllers, including work with farmers in Al-Ahsa. [FAO/SIO demonstration programme](https://www.fao.org/neareast/news/stories/details/from-scarcity-to-sustainability--a-leap-toward-efficient-irrigation-in-saudi-arabia/en)

The course connection is an intelligent agent acting with incomplete and deliberately misleading observations. Injected false wet readings provide the adversarial condition; missing data adds uncertainty. This is a software experiment, not an operational farm installation.

## 2. Implemented farm model

| Component | Representation |
|---|---|
| Farm | Four abstract root-zone buckets; dates are the case-study crop |
| Episode | 30 simulated days; six-hour intervals; 120 decisions |
| Soil | 1,000 L effective storage per zone; relative moisture 0–1 |
| Tank | 1,600 L capacity; initially 1,000 L |
| Normal supply | 650 L daily refill at 00:00; 700 L daily delivery allowance |
| Pump | Maximum 400 L per interval |
| Irrigation | 0, 100 or 200 L per zone; 90% modeled delivery efficiency |
| Stress | End-of-interval moisture below 0.30 |
| Weather | Synthetic temperatures and water depletion, with paired random variation |
| Faults | Missing readings or Zone 2 stuck near 86% moisture, days 6–23 |
| Shortage | Days 10–24: refill 260 L/day; allowance 350 L/day |

**Every number above is a simulation assumption.** It is not a Saudi quota or a calibrated date-palm watering recommendation. No physical zone area, palm age, rooting depth or crop growth model has been calibrated. Full equations, priors, likelihoods, scoring weights, fault definitions and units are in `MODEL_ASSUMPTIONS.md`; they were fixed before the benchmark run.

The model adds effective delivered irrigation, subtracts water demand, clamps soil storage and records drainage or unmet demand. Tank overflow is also recorded. It is a simplified water balance, not a yield or salinity model.

## 3. Information available to the agent

The controller receives sensor readings, current temperature, estimated depletion, previous watering, current tank volume, the remaining daily allowance and the public next-refill schedule. It never receives actual moisture, fault labels, the seed or future random disturbances.

The engine passes an explicit public observation object to the policy. Only the evaluator uses actual soil state to calculate performance. In the dashboard, **reading**, **estimate** and **actual moisture for evaluation** are distinct values. Actual truth shown in the interface is not an input to the agent.

Frame readings, estimates and `actualBefore` describe the start of the interval. `actual`, tank remaining and accumulated performance metrics describe the end. This distinction prevents comparing a new reading with the wrong soil state.

## 4. Classical AI methods

**Bayesian reasoning is implemented.** Each zone has a joint probability distribution over 11 moisture bins and two sensor states, normal or stuck high: 22 states. The agent predicts using previous watering and estimated depletion, then updates using the latest observation. Missing data skips the observation update. Suspicion of a fault follows the probability calculation; the injected fault label is hidden.

The agent is designed for the known stuck-high fault family near 0.86. It does not discover arbitrary attacks or diagnose all sensor failures. Its probabilities are model beliefs, not calibrated confidence guarantees.

**Constraint-based search is implemented.** Three doses for four zones yield 3 × 3 × 3 × 3 = **81 joint plans**. Plans exceeding tank water, pump capacity or remaining daily allowance are rejected. Feasible plans are scored for expected moisture deficit, excess moisture, drainage and delivered water. Bayesian scoring averages over the distribution. Sensor-only scoring uses a point estimate and the exact same objective and constraints.

This optimizer considers one interval. It does not plan the optimal whole month or predict future realized weather. Increased uncertainty can produce extra watering; the implementation is a baseline for further study, not an established best scheduling method.

## 5. Saudi context and implementation boundaries

| Topic | What is implemented and what remains external |
|---|---|
| Network allocation | Implemented: a configurable numeric daily allowance and refill schedule. No actual farm allocation or supply contract is encoded. |
| Groundwater extraction | Not implemented. A real well-supplied extension would need appropriate licence and abstraction information; this case study assumes a network supply. [MEWA groundwater licensing](https://www.mewa.gov.sa/ar/MediaCenter/News/Pages/News10162020.aspx) |
| Reclaimed-water eligibility | Assumed externally; no water-quality input, compliance checker or approval record exists in the software. Moisture readings cannot establish eligibility. [MEWA treated-water standards](https://www.mewa.gov.sa/ar/InformationCenter/DocsCenter/RulesLibrary/Documents/StandardsForTreatedWastewater.pdf) |
| Efficient irrigation | A motivation for the model. The updated regulation published 14 August 2026 addresses efficient equipment and crop water allocations in Article 5. Article 15 sets its effective date as **21 March 2027**. On 5 October 2026 it is forthcoming, not in force. [Umm Al-Qura regulation](https://www.uqn.gov.sa/decisions-and-regulations/4001591) |

The model enforces physical and numeric supply constraints. It does not certify Saudi legal compliance or establish that an irrigation volume is appropriate for a real crop.

## 6. Completed evaluation and findings

The experiment compares a fixed schedule, a sensor-trusting controller and a Bayesian controller across five scenarios. Each uses 20 fixed seeds and 30-day episodes: **300 controller runs**. Initial state, weather, demand perturbations, refill schedule, fault timing and sensor-noise draws are paired across controllers. Their soil trajectories differ because their actions differ.

The fixed schedule requests 100 L per zone at 00:00 and 12:00. Requests exceeding physical or daily limits are trimmed, with a rotating priority order. Requested infeasible plans are counted separately from executed violations. All controllers execute within the same limits.

Measured means below are **delivered litres / stress zone-hours**. Stress zone-hours add six hours for each zone below the threshold at an interval's end.

| Scenario | Fixed schedule | Sensor-only | Bayesian |
|---|---:|---:|---:|
| Normal | 20,400 / 0 | 18,615 / 0 | 18,710 / 0 |
| Missing readings | 20,400 / 0 | 18,615 / 0 | 18,710 / 0 |
| Stuck-high sensor | 20,400 / 0 | 16,575 / 401.7 | 18,895 / 0 |
| Supply shortage | 14,600 / 1,462.8 | 14,190 / 1,688.4 | 14,280 / 1,656.9 |
| Combined faults + shortage | 14,600 / 1,462.8 | 13,690 / 1,719.0 | 14,315 / 1,614.3 |

Under the stuck-high scenario, Bayesian control avoided the stress seen with sensor-only control, while delivering an average **2,320 L more water**. The paired Bayesian-minus-sensor stress difference was −401.7 zone-hours, sample SD 8.59; the paired water difference was +2,320 L, sample SD 157.61. Lower water consumption alone would incorrectly favor the controller that left one zone dry.

The fixed schedule achieved lower stress than Bayesian control during shortage and combined conditions. Normal and missing-data scenarios produced zero stress for all three controllers. These outcomes do not show universal superiority. Bayesian uncertainty sometimes leads to high moisture and extra watering, and the result depends on the chosen model and fault family.

Executed constraint violations were zero for all 300 runs, as enforced by the simulator. That is a correctness property shared by all controllers, not evidence that Bayesian control is better. Mean estimation error, cumulative moisture deficit and infeasible requests are also recorded. Decision-time benchmarking is not implemented.

`results/summary.json` contains per-scenario means, sample standard deviations, ranges, paired differences, assumptions and individual runs. `results/runs.csv` contains the 300 run records. `results/demo-seed7-stuck.json` is the full trajectory behind the animated example. Ten automated tests pass, including conservation, missing readings, normalized beliefs, common objectives and policy isolation from evaluator-only information.

## 7. Team work and remaining deliverables

Suggested ownership below is a plan for student understanding, further work and attribution; it is not a claim that students already authored the generated implementation.

| Responsibility | Three students | Four students |
|---|---|---|
| Understand and extend simulator/scenarios | Student 1 | Student 1 |
| Understand and extend Bayesian agent/search | Student 2 | Student 2 |
| Reproduce experiments and interpret failures | Student 3 | Student 3 |
| Review and improve dashboard/integration | Students 1 + 3 | Student 4 |
| Sources, report, poster and presentation | Shared with contribution records | Shared with contribution records |

Available now: working code, synthetic experiments, animated PowerPoint and offline interactive presentation. Still pending: team contribution records, a published GitHub repository, ACL-format report of at most 10 pages, A1/A0 poster and portfolio website. The short presentation does not satisfy the full course's 12–15-minute final presentation requirement by itself. Check the supplied course PDF before final submission.

## 8. Next work

1. Rehearse the short demonstration and confirm instructor acceptance of the scope and classical AI methods.
2. Have every team member explain the information boundary, Bayesian update and 81-plan search in their own words.
3. Reproduce the experiments; add parameter sensitivity analysis and fault types beyond the known stuck-high mode.
4. Investigate shortage failures, uncertainty-driven overwatering and longer-horizon planning; evaluate changes on separate seeds.
5. Add calibrated farm data and deployment requirements only if available; then complete the report, poster, portfolio and contribution record.

Live valves, hardware, live weather, legal/compliance checking, water-quality verification, salinity and crop-yield prediction remain outside the delivered prototype.

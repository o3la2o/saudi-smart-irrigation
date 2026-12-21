# Saudi Smart Irrigation

A dependency-free simulator and interactive presentation for a Bayesian irrigation agent. Four date-palm root zones share one tank and pump, and the agent must keep them watered when moisture sensors give missing or misleading readings.

Built for CS3081 Artificial Intelligence (Effat University, Fall 2026). Everything is synthetic: results are simulation outcomes, not farm water-saving claims.

- **GitHub Repository:** https://github.com/o3la2o/saudi-smart-irrigation
- **Portfolio:** https://alaaalqurashi.com

## What it does

- **Simulator** (`src/sim-core.js`): 30-day episodes, six-hour decisions, four zones, one tank and one pump with hard limits. Runs in Node or a browser.
- **Three controllers**: fixed schedule, sensor-trusting, and a Bayesian agent. A joint filter estimates moisture and the probability that a sensor is stuck high; a constrained optimizer scores 81 watering combinations.
- **Five scenarios**: normal sensors, missing readings, false wet reading, water shortage, fault plus shortage.
- **Experiments**: 20 seeds x 5 scenarios x 3 controllers = 300 runs, with outputs in `results/`.
- **Interactive demo**: a single offline HTML file with a live farm view.

The agent sees only readings, weather and watering history. Soil truth and injected fault labels are used by the evaluator alone.

## Quick start

Requires Node.js 18+ (Python 3 only for rebuilding the demo). No packages to install.

```
npm test                  # 10 automated tests
npm run experiments       # regenerate results/
npm run build-demo        # rebuild demo/Saudi_Irrigation_Live.html
```

To try the demo, open `demo/Saudi_Irrigation_Live.html` in a browser. It needs no server or internet.

## Headline result (stuck-high sensor, 20-seed means)

| Controller | Water delivered | Stress zone-hours |
|---|---:|---:|
| Fixed schedule | 20,400 L | 0 |
| Sensor-only | 16,575 L | 401.7 |
| Bayesian | 18,895 L | 0 |

The Bayesian agent avoided the stress that sensor-only control suffered, while using more water. Under shortage and combined conditions the fixed schedule had less stress than the Bayesian agent. The live demo defaults to seed 7, whose numbers differ from these means.

## Repository layout

```
src/            simulation model and controllers (sim-core.js)
web/            editable sources of the browser presentation
scripts/        experiment runner and demo bundler
tests/          reproducibility and correctness tests
results/        measured synthetic experiment outputs
docs/           PROJECT_DESIGN.md and MODEL_ASSUMPTIONS.md
demo/           self-contained offline demo (generated)
presentations/  PowerPoint decks (idea pitch, animated prototype)
```

After changing the engine or `web/`, run `npm run build-demo` so the standalone demo matches.

## Limits

Only the daily water allowance and physical tank and pump limits are enforced. There is no water-quality approval check, well-licence validation or legal-compliance certification. The updated water-efficiency regulation cited in the docs takes effect on 21 March 2027.


## Docs

- [Project design](docs/PROJECT_DESIGN.md)
- [Model assumptions](docs/MODEL_ASSUMPTIONS.md)

# Saudi Smart Irrigation

**CS3081 demonstration for 5 October 2026.** Working offline simulator, animated presentation and measured synthetic experiments. The report, poster, portfolio, repository publication and team contribution record are still pending.

## Present the idea tomorrow

Tomorrow is an **idea presentation**, not a progress or final presentation. Open `output/Saudi_Irrigation_Idea_Pitch_Effat.pptx` and press **F5**. The six-slide pitch takes about 3–4 minutes. `output/Saudi_Irrigation_Live.html` can be used for an optional 30-second concept demonstration. Keep detailed experiment results for later discussion.

## Longer prototype demonstration

1. Open `output/Saudi_Irrigation_Animated.pptx` in desktop PowerPoint. Start Slide Show with **F5**. On slide 4, click through the three decision stages; slide 5 contains the animated simulation.
2. Keep `output/Saudi_Irrigation_Live.html` open in a browser. Double-clicking this one file is enough: it contains the interface and engine and works offline. Click **Full screen** and use the visible arrow buttons to navigate.
3. Present PowerPoint slides 1–8 in approximately 5–6 minutes. Slide 9 holds references; slide 10 is the all-scenario results backup. The live browser presentation has nine screens and a different sequence.
4. Add your actual team names if required and rehearse once on the presentation computer.

The browser demonstration needs **no installation, account, internet or server**. Its external source links need internet only when opened. Keep the PowerPoint and live HTML together so the live-demo link remains useful.

## Live controls

- **Live demo** at the top opens the interactive farm.
- **Scenario:** Normal sensors, Missing readings, False wet reading, Water shortage, or Fault + shortage.
- **Controller:** Fixed schedule, Trust the sensor, or Bayesian agent. Switching keeps the same interval for a direct comparison.
- **Seed:** reproducible conditions. The default demonstration uses 7.
- **Play / Pause**, **Step**, **Reset**, **Speed** and the timeline control playback. **Jump to challenge** selects the first fault interval; in the shortage case it becomes **Jump to shortage**.
- Arrow buttons move between slides. When a form control is not focused: arrow keys or Space navigate; **F** toggles full screen; **P** toggles live playback; **Esc** pauses; Home/End go to first/last screen. Leaving the farm screen pauses playback.
- The comparison screen reports the **selected seed's full 30-day episode**. Download run data exports that run.

## What is implemented

Four zones share one tank and pump. A joint Bayesian filter estimates moisture and stuck-high sensor probability. A constrained optimizer evaluates 81 watering combinations. Fixed and sensor-trusting controls provide comparisons across five scenarios. The agent sees readings, weather and watering history; soil truth and injected fault labels are evaluator-only.

Ten automated tests check deterministic pairing, soil/tank conservation, missing observations, normalized beliefs, budgets, common optimization objectives, hidden-state isolation and browser execution. The benchmark includes **20 seeds × 5 scenarios × 3 controllers = 300 runs**.

For stuck-high sensors, measured 20-seed means were:

| Controller | Water delivered | Stress zone-hours |
|---|---:|---:|
| Fixed schedule | 20,400 L | 0 |
| Sensor-only | 16,575 L | 401.7 |
| Bayesian | 18,895 L | 0 |

Bayesian control avoided the stress observed with sensor-only control, while using more water. Under shortage and combined conditions the fixed schedule had less stress than Bayesian control. All controllers respected executed limits. These are synthetic outcomes, not farm water-saving claims.

The default live run is **seed 7**, so its numbers differ from the table of 20-seed means: sensor-only 16,500 L / 408 stress zone-hours; Bayesian 18,700 L / 0. Do not call the single-seed screen a repeated-experiment average.

## Reproduce the research results

Only this section needs Node.js. No packages or package installation are required. From the project folder:

```
node --test tests/simulation.test.cjs
node run-experiments.cjs
```

The experiment command regenerates `results/summary.json`, `results/runs.csv`, `results/demo-seed7-stuck.json` and `results/summary-browser.js`. The portable presentation contains an embedded copy of the engine; after changing source code, rebuild that HTML (`python presentation-build/bundle-demo.py`) before distributing a revised presentation.

## Files and boundaries

- `sim-core.js`: dependency-free model and controllers, available in a browser or Node.
- `tests/simulation.test.cjs`: reproducibility and correctness tests.
- `run-experiments.cjs`: benchmark generator.
- `MODEL_ASSUMPTIONS.md`: exact synthetic parameters, equations and scoring rules.
- `PROJECT_DESIGN.md`: implemented design, Saudi context, measured findings and remaining work.
- `results/`: actual synthetic experiment outputs; retain these with the source.
- `presentation.html`, `presentation.css`, `presentation.js`: editable browser-presentation sources.
- `presentation-build/bundle-demo.py`: builds the self-contained `output/Saudi_Irrigation_Live.html` from the browser-presentation sources.

Only numeric daily allowance and physical water/pump limits are enforced. The software has no water-quality approval checker, well-licence validator or legal compliance certification. The updated water-efficiency regulation published in August 2026 takes effect **21 March 2027**, according to Article 15; it is forthcoming on the presentation date.

These materials, including code and visuals, are AI-assisted learning drafts. The supplied course guide permits AI assistance for learning and caps AI-generated submitted content at **25%**. Changing wording alone does not establish compliance: the team must contribute its own work, understand the methods and follow the instructor's interpretation. The course's final presentation is 12–15 minutes; this shorter demonstration is for the requested quick presentation.

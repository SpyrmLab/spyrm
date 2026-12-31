# Guided writing and arithmetic in Echo Studio

Open [Echo Studio](http://127.0.0.1:4937/compose.html) on the computer running the [private lab](field-lab.md). Choose **Echo · Qwen3.5 4B**. Both options require the local instructor and are disabled by default. The six training schedules and their saved model weights stay unchanged. The public Model Arena has a separate browser classifier.

## Build a longer piece

1. In **Free writing**, describe your audience, viewpoint and desired ending. Choose the output language explicitly for short or mixed-language requests.
2. In the output checks, set 3 paragraphs, a minimum of 220 words and a maximum of 300. Enable **Write one paragraph at a time**.
3. Watch each paragraph appear. **Stop** cancels the current call and prevents the next one. Read the complete draft, paying attention to repeated ideas, missing details and any change of viewpoint. Compare it with a single pass by saving the draft and disabling the option before another run.

Choose two to six paragraphs. Leaving that field empty requests four, or up to six to accommodate a minimum length or phrase position. The engine adjusts the word target after each paragraph. It passes the brief, recent prose, remaining phrases and the current paragraph's job to the same model. It checks the combined text once. If context is shortened, the output marks this. A single long prompt may leave too little room for earlier paragraphs.

This can take longer than one generation. Each paragraph uses at most 384 new tokens or the chosen limit, whichever is smaller. A cutoff stops the sequence. **Continue** uses ordinary single-pass continuation. Turn off automatic editing, JSON, bullet, heading and postscript checks for this mode.

## Check arithmetic

Select **Word problems** and **Solve with a calculator**. Leave the other output checks and automatic editing off. Try “8 teams share 144 seedlings equally and each team plants 5. How many seedlings does each team have left?”

The model gets up to 96 tokens to choose a single expression. A local parser evaluates addition, subtraction, multiplication, division and parentheses as exact fractions. The expression and its result stay visible. No generated code runs. The parser only accepts numbers found in the question, with 100 also allowed for percentages. It rejects unsupported syntax, zero divisors, ambiguous thousands separators and oversized inputs. Use digits without separators, with a period for decimals. A rejected or clipped proposal yields no numeric answer.

**Check the expression and units yourself.** A calculation can be exact even when the question lacks enough information or the model picked the wrong operations. Use the ordinary Word problems mode for explanations or a different answer format.

## Local check on 31 December 2026

The [study script](../scripts/guided-study.mjs) uses new English and Indonesian prompts written for this engineering check. Both modes use the same frozen Qwen3.5 4B GGUF, seed 42, llama.cpp build 12110 and a fresh temporary workspace on one Apple silicon Mac. No adapter was trained or selected. These are paired checks of two product modes with different token limits, separate from the three-engine benchmark.

| Task | Ordinary | Guided | What counts |
| --- | ---: | ---: | --- |
| Arithmetic | 11/12 | 12/12 | Whole number on the last line |
| New writing briefs | 0/4 | 3/4 | Every requested mechanical check, no token cutoff and no detected language mismatch |
| Missing information | Not run | 3/4 | Calculator withheld a result |

On one Indonesian calculation the ordinary answer was 1054. The model in calculator mode chose the expression 815 + 23 × 7 − 67, giving 909. On a separate control, the calculator divided the number of notebooks by the number of pencil cases even though the question asked how many pencils each case contained. The arithmetic was valid but answered a different question.

The four new writing prompts included two stories and two practical guides. All four single-pass drafts fell outside the requested word range. One also missed the specified opening. The guided drafts ranged from 225 to 415 words. All four met their length and paragraph targets. One Indonesian draft missed the requested position for “orang tua”. These checks measure form. They cannot judge story quality, factual accuracy, helpfulness or reasoning in general.

Six earlier writing prompts informed development. An initial prototype repeated the full length request at each step and failed all six checks, including cutoffs. The revised prompt gives each call its own word budget. Development scores were 5/6 with guidance and 3/6 in a single pass. Keep these separate from the four new prompts. None of these small authored sets estimates real-world performance.

### Reproduce

Install the [local instructor](field-lab.md#install-the-language-lab) and choose the same model file as in the [saved measurements](guided.json). Run from source with Node 22 or newer.

~~~sh
node scripts/guided-study.mjs single > single.json
node scripts/guided-study.mjs guided > guided.json
node scripts/guided-study.mjs single confirm > confirm-single.json
node scripts/guided-study.mjs guided confirm > confirm-guided.json
node scripts/guided-study.mjs guided controls > controls.json
~~~

The regular run uses 256 tokens for arithmetic and 1,024 for writing. Guided mode applies the per-call limits described above. Scoring uses each final line after the last equals sign, accepting the expected language's thousands separator. This credits arithmetic answers even if an earlier step is wrong. The language heuristic may abstain. Timings varied with concurrent local workloads and are unsuitable for comparing speed. Inspect output hashes and per-case failures in the record.

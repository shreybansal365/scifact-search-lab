# A short tour of SciFact Search Lab

[Watch the narrated demo · 50 seconds](https://shreybansal365.github.io/scifact-search-lab/walkthrough.mp4) · [Read the transcript](#transcript) · [Timed captions](walkthrough.vtt)

Open the [live application](https://shreybansal365.github.io/scifact-search-lab/). All four methods search the same 5,183 scientific abstracts. You can try the examples below without signing in.

## 1. Read a contradiction

Open [claim 51](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=51) and select **Read evidence**. Compare the direction of the claim with the highlighted rationale. The relevant abstract contradicts the claim. SciFact supplied that annotation. No classifier in the app decided whether the claim was true.

![An abstract with the exact claim and its annotated evidence](screenshots/evidence.png)

## 2. See a ranking change

On [claim 1088](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1088), select **Compare live**. The browser loads precomputed MiniLM vectors and ranks the abstracts on your device. Tap **#57** in the dark strip to open the first relevant BM25 paper, then compare its title with MiniLM’s first result.

| Claim | BM25 | TF-IDF | MiniLM | Hybrid RRF |
| --- | ---: | ---: | ---: | ---: |
| [1088](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1088) | 57 | 35 | 1 | 6 |
| [1024](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1024) | 1 | 1 | 39 | 6 |

Each row gives the position of the first relevant abstract in the recorded run. Lower ranks are better. Fusion helps the first example relative to BM25 and hurts the second. Use **Hybrid higher**, **BM25 higher** or **Tied** to see the rest. Those filters use nDCG@10 across all judged documents, so the first relevant position alone does not determine the filter.

![Ranked titles from the four search methods](screenshots/compare.png)

## 3. Keep an evidence trail

Choose **Save paper**. Open **Saved** and add a note. **Export notes** downloads Markdown with the paper title, original search if available, saved context, note and a link back to the abstract. A copied paper link excludes your note. The local list can hold 250 papers and each note can contain 2,400 characters.

![Saved abstracts and an editable reading note](screenshots/saved.png)

## 4. Try your own words

Press `/` on Search, then type a question. Switch from BM25 to MiniLM or Hybrid RRF. Open **Method** for scoring details and **Benchmark** for the recorded evaluation. Changing the text of an annotated claim can remove its evidence badge. The app displays a badge only for an exact annotated pair after case and whitespace normalization.

## If something fails

- If the first MiniLM download is taking too long or fails, select **Use keyword search**. You keep your question and get BM25 results. You can also compare any of the 300 built-in claims without downloading the model.
- If storage is unavailable, export before closing or reloading the tab. The list only lives in memory in that session.
- If a shared paper has no annotated evidence, check that the link includes the original claim. A missing annotation says nothing about a study’s conclusion.

## Transcript

**00:00 · One paper, four rankings**<br>
How can the same paper rank 57th in one search, and first in another?

**00:05 · Search**<br>
SciFact Search Lab lets you explore over 5,000 abstracts right in your browser. Let’s start with this claim about tumor progression.

**00:14 · Compare**<br>
Now click **Compare all**, and watch the green bar. With keyword search, the first relevant paper comes in at number 57. MiniLM searches by meaning, and puts that same paper first. Combine the two rankings, and it lands in sixth place.

**00:30 · Evidence**<br>
But does that paper actually support the claim? See the sentence highlighted here? SciFact’s reviewers say it contradicts the claim.

**00:38 · Reading list**<br>
I’ll save this paper, so I can come back to it. Here I can add a note and export my reading list. Each link takes me straight back to the evidence.

[Open the paper from the demo](https://shreybansal365.github.io/scifact-search-lab/#paper=37549932&q=Silencing+of+Bcl2+is+important+for+the+maintenance+and+progression+of+tumors.) · [Compare claim 1088](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1088)

[Benchmark files](../artifacts/) · [Data and licenses](../THIRD_PARTY_NOTICES.md) · [Project overview](../README.md)

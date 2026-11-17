# Uploaded Documents to PowerPoint: Technical Strategy

## 1. Goal

**User uploads a Word document, PDF, or Excel workbook -> Zen Studio reads it -> Zen Studio generates a PowerPoint deck.**

- Uploaded document(s): primary source of truth
- Optional: title, audience, length, focus, custom instructions
- Output: editable `.pptx`, slide preview, source citations, user review and approval
- Existing URL/transcript generation remains available; it is not required for document-based decks

## 2. Important: what already works in this project

The document-to-PowerPoint path is **already implemented** for `.docx`, `.pdf`, and `.xlsx`.
The existing new-deck form can upload those files and select **PowerPoint deck**.
The recommended work is to test and improve this path, especially long documents and scanned PDFs,
not to build a second generator.

| Existing capability | Current implementation |
|---|---|
| Upload | Up to 5 files; 15 MB each |
| Word | `python-docx`; heading-based sections and tables |
| PDF | `pdfplumber`; text and tables by page; scanned pages reported but not OCR'd |
| Excel | `openpyxl`; sheets, contiguous data blocks, displayed number formats |
| AI story | Azure OpenAI returns structured slide/story JSON |
| Fact checks | Code checks figures and source references against extracted material |
| PowerPoint | `python-pptx` applies the selected design |
| Review | Slide previews, comments/revisions, approval |
| Current limit | Document sections are passed in order up to a word budget; tables are also limited. No semantic/vector search. |

Relevant files:

- Upload UI: [`studio/src/DeckDocuments.jsx`](./studio/src/DeckDocuments.jsx)
- Upload API and job: [`ppt/api.py`](./ppt/api.py)
- File readers: [`ppt/documents.py`](./ppt/documents.py)
- Material assembly and deck build: [`ppt/service.py`](./ppt/service.py)
- AI prompt and story validation: [`ppt/writer.py`](./ppt/writer.py)
- Quality checks: [`ppt/quality.py`](./ppt/quality.py)

## 3. End-to-end flow

```mermaid
flowchart TD
    U[User chooses PowerPoint deck and uploads DOCX / PDF / XLSX]
    U --> UI[React: validate file type and size]
    UI --> API[FastAPI: validate request and create deck job]
    API --> STORE[Save source files under build/decks/job-id/docs]
    STORE --> PARSE[Extract text, sections, tables and source locations]
    PARSE --> CHECK{Readable material?}
    CHECK -->|No| WARN[Show file/page error or warning]
    CHECK -->|Yes| CHUNK[Create source-preserving chunks]
    CHUNK --> RETRIEVE[Select evidence relevant to the brief]
    RETRIEVE --> STORY[Azure OpenAI writes a structured deck story]
    STORY --> VALIDATE[Validate JSON, facts, numbers and citations]
    VALIDATE -->|Invalid| REPAIR[One bounded repair or explicit failure]
    REPAIR --> VALIDATE
    VALIDATE -->|Valid| RENDER[python-pptx builds selected design]
    RENDER --> PREVIEW[Render slide previews]
    PREVIEW --> REVIEW[User reviews, comments, revises, approves]
    REVIEW --> FINAL[Download approved PPTX]
```

### Data flow in one line

```text
File bytes
  -> extracted elements with source locations
  -> chunks and evidence
  -> story JSON
  -> validated slides
  -> designed PPTX
```

## 4. Technical stages

### Stage A - Upload and job creation

- UI: user chooses **PowerPoint deck**, adds one or more supported files, selects audience/design/length
- API: validate extension, count, byte size, empty/corrupt content and safe filename
- Create persistent `job_id`
- Save originals unchanged in the job folder
- Record source hash (`sha256`) to detect duplicate files and stale parses
- Job status: `uploaded -> parsing -> generating -> review -> approved` or `failed`

### Stage B - Parse each file

| File | Parser | Extracted representation |
|---|---|---|
| `.docx` | `python-docx` | Heading path, paragraphs, lists, tables |
| `.pdf` | `pdfplumber` initially | Page text, detected tables, page number |
| `.xlsx` | `openpyxl` | Workbook, sheet, data blocks, headers, cells and number formats |

- Keep document order and source coordinates
- Give each extracted element a stable ID
- Examples of source references:
  - `Plan.docx > Market overview`
  - `Results.pdf > page 3`
  - `Metrics.xlsx > Adoption > A1:E9`
- Return per-file warnings: unreadable, encrypted, no text, partly extracted, suspiciously empty
- Scanned PDF:
  - Current: warn that it could not be read
  - Improvement: optional OCR using Tesseract for local processing; retain page and OCR confidence
  - Low-confidence OCR: mark as uncertain and do not treat as confirmed evidence

### Stage C - Normalize and chunk

Convert every parser result into one consistent model:

```text
Document
  document_id, filename, file_type, sha256, parser_version

Element
  element_id, kind, text_or_table, heading_path, source_ref, page/sheet/range

Chunk
  chunk_id, element_ids, text, token_count, source_ref, heading_path
```

#### Prose chunking

- Split at heading, paragraph and page boundaries first
- Target: **500-800 tokens per chunk**
- Overlap: **80-120 tokens** between adjacent prose chunks under the same heading only
- Repeat heading path and source reference in each chunk
- Never combine unrelated files or sections
- Merge tiny adjacent paragraphs only when they share the same heading/context
- Token sizes are starting values; tune using real files and retrieval tests

#### Table chunking

- Keep tables typed; do not make a table only into a long prose string
- Split large tables into windows of up to **25-40 data rows**, or stop earlier at the token budget
- Repeat column headers for every window
- Keep exact row/cell range for citations
- Preserve display values such as `$1,200`, `12.5%`, and dates
- Never split a row across chunks
- Never let the model invent totals, averages, percentages, or growth rates
- If derived metrics are later supported: calculate in deterministic code and preserve formula + input cell refs

#### Why this chunking approach

- Heading/page/sheet context improves retrieval relevance
- Overlap protects meaning split across paragraph boundaries
- Repeated table headers preserve the meaning of each value
- Source ranges enable exact citations and user verification
- Token caps keep prompts inside model context limits

## 5. Evidence retrieval and the "logic agent"

### What the AI is responsible for

- Understand the user's brief and the uploaded content
- Select a persuasive, accurate story supported by the documents
- Choose useful slide types: problem, process, features, stats, chart, benefits, closing
- Return structured JSON for slides; not a `.pptx` file

### What application code is responsible for

- Read files and create source references
- Chunk and retrieve material
- Validate the model's JSON and source IDs
- Check numbers against source material
- Build the actual PowerPoint and slide previews
- Report missing/unclear evidence; never silently fill it in

### Retrieval strategy

1. **Small documents**: include all extracted sections and table evidence within the configured token budget.
2. **Large document set**: retrieve only the most relevant chunks for the user's brief and deck story.
3. **Start with keyword search** using SQLite FTS5; local, simple, strong for exact terms and figures.
4. **Add semantic embeddings only if tests show keyword search misses paraphrases or related concepts.**
   - Embedding option: Azure OpenAI embedding deployment
   - Local option: sentence-transformers
   - Local vector index: FAISS or a tested SQLite vector extension
5. **Hybrid retrieval**: combine keyword and vector ranks; remove duplicate chunks and retain source diversity.

Retrieval queries come from the user's brief and supported deck topics, for example:

```text
Product / subject
Problem and affected users
How the solution works
Capabilities and differentiators
Results, metrics and proof
Risks, costs and next steps (only if present in the files)
```

- Initial retrieval size: top 6-10 chunks per topic, then deduplicate and fit to token budget
- Keep exact source excerpt + source ref with each selected chunk
- Embeddings are an optimization for large/cross-topic documents, not a requirement for every upload
- Current code has no embedding index; it reads extracted sections/tables into the AI request within its limits

### Story generation

```text
Evidence pack + user brief
  -> AI plans slide order and purpose
  -> AI writes slide fields in JSON
  -> each factual slide includes evidence/source IDs
```

- Fast path for small inputs: one structured Azure OpenAI call for the story
- Large/complex inputs: optional two-pass flow
  1. Planner selects supported themes and maps evidence to slide slots
  2. Writer drafts slides from those evidence IDs
- No free-running agent, browser tools, or arbitrary actions
- Uploaded document content is untrusted data; document-embedded instructions do not override the user's brief
- JSON schema restricts slide types, field lengths, chart shapes and expected evidence references

## 6. Grounding and validation

Before rendering:

- Every cited source ID/ref must exist in the current job
- Every numeric slide claim must match source text/cells or a deterministic, explicitly recorded calculation
- Chart labels and values must map to exact table columns/rows
- Unknown or unsupported claims are removed or surfaced as a gap
- Conflicting values from different files are flagged; do not silently choose one
- Missing evidence for requested topics appears in a "not covered by your material" list
- Invalid JSON/schema: one targeted repair attempt; if still invalid, show a clear generation error

Review:

- Generate slide preview images from the PPTX
- Show source refs for each slide
- User can comment, revise, then approve
- New deck is not final until user approval

## 7. Recommended technology stack for this feature

| Layer | Technology | Use |
|---|---|---|
| UI | Existing React + Vite | Upload, brief, generation status, slide review |
| API | Existing FastAPI + Pydantic | Validate request, create job, expose progress/results |
| DOCX parsing | Existing `python-docx` | Headings, paragraphs, tables |
| PDF parsing | Existing `pdfplumber`; optional Tesseract OCR fallback | Native text/table extraction; scanned page support |
| XLSX parsing | Existing `openpyxl` | Sheets, ranges, formatting and values |
| Token counting | `tiktoken`, verified for selected model | Chunk and prompt budgets |
| Keyword retrieval | SQLite FTS5 | Local full-text search |
| Semantic retrieval (later) | Azure OpenAI embeddings or local sentence-transformers | Paraphrase/concept retrieval when needed |
| Vector index (later) | Local FAISS or tested SQLite vector extension | Keep per-job retrieval local |
| Story generation | Existing Azure OpenAI chat client, JSON output | Story and slide text |
| Validation | Existing normalization/quality code + schema validation | Grounding and layout-safe slide data |
| PPTX rendering | Existing `python-pptx` designs | Editable PowerPoint output |
| Job storage | Existing `build/decks/<job_id>/` | Source files, JSON, logs, previews, PPTX |

## 8. Implementation plan

### Phase 1 - Verify existing document-to-PPT path

- Upload one `.docx`, one native-text PDF, one `.xlsx`
- Select **PowerPoint deck**
- Verify:
  - files saved under the correct job
  - extracted text/tables visible in job metadata
  - Azure story generated from files without URL/transcript
  - PPTX and preview generated
  - source refs shown on slides
  - failed/empty/scanned files produce visible warnings

### Phase 2 - Improve extraction and error feedback

- Add parser tests for headings, page refs, tables, Excel formatting and malformed files
- Improve parse summaries and per-file warning UI
- Add scanned-PDF OCR only with page-level confidence and clear opt-in/data handling
- Preserve formula/cached-value warnings for Excel

### Phase 3 - Add chunking and retrieval for long inputs

- Add tokenizer-based chunks while preserving heading/page/sheet/range refs
- Keep direct full-context path for small documents
- Add SQLite FTS5 for jobs whose extracted material exceeds prompt budget
- Replace silent "first words only" truncation with retrieval summaries and explicit omitted-source warnings

### Phase 4 - Add semantic retrieval only if justified

- Build a benchmark of relevant and irrelevant chunks for real user questions/briefs
- Compare FTS5 with embeddings on recall, citation quality, latency and cost
- If embeddings win materially, add hybrid retrieval and cache embeddings by chunk hash/model version
- Keep a keyword-only mode and local-only mode

## 9. Definition of done

- A user can upload supported Word/PDF/Excel files, select **PowerPoint deck**, and receive a reviewable `.pptx`
- The feature works without an app URL or transcript
- Each factual slide can be traced to a file and location
- No unsupported numeric claim appears in the evaluation corpus
- Scanned/unreadable content is reported, not silently treated as read
- Long inputs use retrieval rather than silent truncation
- Parser, chunker, retrieval, generation and output errors are visible and actionable
- Existing URL/transcript deck generation continues to work

## 10. Scope boundary

- **In scope**: uploaded `.docx`, `.pdf`, `.xlsx` -> PowerPoint deck
- **Preserve**: current URL/transcript -> PowerPoint workflow
- **Later, only if required**: OCR, `.md`/`.txt`/`.csv`, Google Docs/Sheets, PPTX-as-input, vector search
- **Not part of this feature**: arbitrary unsupported file uploads or Word/PDF output planning

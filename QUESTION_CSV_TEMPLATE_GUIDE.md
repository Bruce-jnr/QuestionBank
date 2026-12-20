# Question CSV Template Guide

This guide explains how to populate the CSV template downloaded from **Admin Dashboard → Questions → CSV Template** and import it into the CBRUCENCLEX question bank.

## Template columns

Keep the header row exactly as generated:

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier,unit,decimalPlaces
```

Existing CSV files without the final two columns still work for choice-based questions.

## Column reference

| Column | Required | Description | Example |
|---|---:|---|---|
| `externalId` | No | Your unique reference for the question. Maximum 100 characters. Using one is strongly recommended because it improves duplicate detection. | `moc-001` |
| `stem` | Yes | Clinical scenario or background information shown before the question. | `A nurse is caring for a client with hyperkalemia.` |
| `prompt` | Yes | The actual question the student must answer. | `Which ECG finding should the nurse expect?` |
| `options` | Except numeric | At least two answer options for choice-based items. Use `id:text` pairs separated with `\|` or use a JSON array for grouped questions. Leave blank for `NUMERIC_FILL_IN`. | `a:Peaked T waves\|b:U waves` |
| `correctAnswers` | Yes | One numeric answer for `NUMERIC_FILL_IN`. For choice-based items, list correct option IDs separated with `\|`. Order matters for `DRAG_DROP`. | `2.50` or `a\|c\|d` |
| `rationale` | Yes | Explanation shown after answering in Practice mode and during review. | `Hyperkalemia commonly produces tall peaked T waves.` |
| `clientNeed` | Yes | One supported NCLEX Client Needs value from the list below. | `PHYSIOLOGICAL_ADAPTATION` |
| `questionType` | No | Supported question type. Blank defaults to `MULTIPLE_CHOICE`. | `MULTIPLE_RESPONSE` |
| `scoringMethod` | No | `ZERO_ONE`, `PLUS_MINUS`, or `RATIONALE`. Blank defaults to `ZERO_ONE`. | `PLUS_MINUS` |
| `difficulty` | No | Number from `0` to `1`. Blank defaults to `0.5`. | `0.65` |
| `status` | No | `DRAFT`, `PUBLISHED`, or `ARCHIVED`. Blank defaults to `DRAFT`. | `PUBLISHED` |
| `accessTier` | No | `FREE` or `PREMIUM`. Blank defaults to `FREE`. | `PREMIUM` |
| `unit` | No | Unit shown next to the numeric answer box. Leave blank for a unitless answer. | `mL` |
| `decimalPlaces` | Numeric only | Use `0`, `1`, or `2`. The answer key must have exactly that many decimal places. | `2` |

## Basic formatting rules

1. Use one question per row.
2. Save the file as a UTF-8 `.csv` file.
3. Put double quotes around fields containing commas, line breaks, or JSON.
4. Escape a double quote inside a quoted field by writing it twice: `""`.
5. Separate ordinary options with a vertical bar: `|`.
6. Separate each option ID from its text with the first colon: `:`.
7. Use unique option IDs within each question.
8. Use only the exact uppercase enum values documented below.
9. Import no more than 500 questions in one file.

Example option field:

```text
a:Assess the client|b:Call the provider|c:Document the finding|d:Administer medication
```

The parser treats the text before the first colon as the option ID. Additional colons in the option text are allowed.

## Complete multiple-choice example

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
phys-001,"A client has a serum potassium level of 6.4 mEq/L.","Which electrocardiogram finding should the nurse expect?","a:Peaked T waves|b:Prominent U waves|c:Prolonged QT interval|d:Narrowed QRS complex",a,"Hyperkalemia commonly causes tall peaked T waves and may progress to QRS widening.",PHYSIOLOGICAL_ADAPTATION,MULTIPLE_CHOICE,ZERO_ONE,0.55,PUBLISHED,FREE
```

## Numeric fill-in-the-blank example

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier,unit,decimalPlaces
calc-001,"A practice syringe holds 5 mL and is half full.","How much liquid is in the syringe?",,2.50,"Half of 5 mL is 2.50 mL.",PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES,NUMERIC_FILL_IN,ZERO_ONE,0.5,DRAFT,FREE,mL,2
```

Keep the CSV answer column formatted as text in spreadsheets to preserve trailing zeros. In JSON use `"options": []`, `"correctAnswers": ["2.50"]`, `"content": {"numeric": {"unit": "mL", "decimalPlaces": 2}}`, and `"scoringMethod": "ZERO_ONE"` with the same question type and usual question fields.

## Multiple-response example

Use more than one ID in `correctAnswers`.

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
safety-001,"A nurse is caring for a client with Clostridioides difficile infection.","Which actions should the nurse take? Select all that apply.","a:Wear gloves on room entry|b:Use alcohol hand rub only|c:Wash hands with soap and water|d:Use dedicated equipment|e:Place the client in airborne isolation","a|c|d","Contact precautions, soap-and-water hand hygiene, and dedicated equipment reduce transmission.",SAFETY_AND_INFECTION_CONTROL,MULTIPLE_RESPONSE,PLUS_MINUS,0.6,PUBLISHED,FREE
```

`PLUS_MINUS` awards credit for correct selections and subtracts for incorrect selections, without allowing a score below zero.

## Extended multiple-response example

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
emr-001,"A client is admitted with acute heart failure.","Select all findings that require immediate follow-up.","a:Oxygen saturation 86%|b:Crackles in both lung bases|c:Urine output 45 mL/hr|d:Pink frothy sputum|e:Heart rate 82/min","a|b|d","Hypoxemia, bilateral crackles, and pink frothy sputum indicate pulmonary edema and require immediate intervention.",PHYSIOLOGICAL_ADAPTATION,EXTENDED_MULTIPLE_RESPONSE,PLUS_MINUS,0.75,PUBLISHED,PREMIUM
```

## Drag-and-drop example

For `DRAG_DROP`, the order of IDs in `correctAnswers` is the required student sequence.

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
drag-001,"A nurse is preparing to administer medication.","Arrange the actions in the correct order.","a:Verify the medication order|b:Identify the client using two identifiers|c:Administer the medication|d:Document administration","a|b|c|d","The nurse verifies the order, identifies the client, administers the medication, and then documents it.",MANAGEMENT_OF_CARE,DRAG_DROP,ZERO_ONE,0.5,PUBLISHED,PREMIUM
```

The option order controls the initial display order. The correct-answer order controls scoring.

## Cloze drop-down example

Cloze questions require grouped options. Use a JSON array in the `options` cell and quote the entire CSV field. Double every JSON quote so it remains valid CSV.

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
cloze-001,"A client has manifestations of fluid volume deficit.","Complete the findings using the drop-down menus.","[{""id"":""bp-low"",""text"":""decreased"",""group"":""Blood pressure""},{""id"":""bp-high"",""text"":""increased"",""group"":""Blood pressure""},{""id"":""hr-low"",""text"":""decreased"",""group"":""Heart rate""},{""id"":""hr-high"",""text"":""increased"",""group"":""Heart rate""}]","bp-low|hr-high","Fluid volume deficit commonly decreases blood pressure and increases heart rate.",REDUCTION_OF_RISK_POTENTIAL,CLOZE_DROP_DOWN,RATIONALE,0.65,PUBLISHED,PREMIUM
```

Use one correct option ID for each group.

## Matrix-grid example

Matrix CSV imports use the legacy grouped-option representation. Each `group` becomes a row, and each repeated option text becomes a column.

```csv
externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier
matrix-001,"A nurse reviews findings for a client receiving digoxin.","For each finding, indicate whether it is expected or requires follow-up.","[{""id"":""nausea-expected"",""text"":""Expected"",""group"":""Nausea""},{""id"":""nausea-follow"",""text"":""Requires follow-up"",""group"":""Nausea""},{""id"":""pulse-expected"",""text"":""Expected"",""group"":""Apical pulse 54/min""},{""id"":""pulse-follow"",""text"":""Requires follow-up"",""group"":""Apical pulse 54/min""}]","nausea-follow|pulse-follow","Nausea and bradycardia can indicate digoxin toxicity and require follow-up.",PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES,MATRIX_GRID,RATIONALE,0.7,PUBLISHED,PREMIUM
```

CSV matrix questions support one correct response per row through the legacy representation. For a matrix that permits multiple selections in each row, create it in the admin editor or import it with JSON so the structured `content.matrix.mode` can be set to `MULTIPLE_RESPONSE`.

## Other question types

These values are accepted by the importer:

- `HOT_SPOT`
- `CASE_STUDY`
- `RATIONALE_PAIRED`
- `BOW_TIE`

The CSV template does not contain a `content` column. Therefore:

- Question images cannot be uploaded through CSV. Import the question and then use **Edit Question → Upload question image**.
- Case-study exhibits cannot be defined in this CSV template. Use JSON import or add structured content through the editor when supported.
- Enhanced image hot-spot coordinates are not represented by this CSV template.
- Structured bow-tie sections are better created with JSON or the admin editor.

For these types, CSV can create the base question, choices, answer key, rationale, and metadata, but richer structured content needs a later editing step.

## Supported Client Needs values

Use exactly one of these values:

```text
MANAGEMENT_OF_CARE
SAFETY_AND_INFECTION_CONTROL
HEALTH_PROMOTION_AND_MAINTENANCE
PSYCHOSOCIAL_INTEGRITY
BASIC_CARE_AND_COMFORT
PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES
REDUCTION_OF_RISK_POTENTIAL
PHYSIOLOGICAL_ADAPTATION
```

## Supported question types

```text
MULTIPLE_CHOICE
NUMERIC_FILL_IN
MULTIPLE_RESPONSE
EXTENDED_MULTIPLE_RESPONSE
DRAG_DROP
HOT_SPOT
MATRIX_GRID
CLOZE_DROP_DOWN
CASE_STUDY
RATIONALE_PAIRED
BOW_TIE
```

## Scoring methods

### `ZERO_ONE`

The student receives one point only for an exact answer. Any missing or extra selection receives zero. Drag-and-drop answers must also be in the exact order.

### `PLUS_MINUS`

Correct selections add points and incorrect selections subtract points. The score cannot fall below zero or exceed the number of correct answers.

### `RATIONALE`

Each correct answer selected earns a point. This method does not subtract for an incorrect selection, although the question is marked fully correct only when the selected answer set exactly matches the answer key.

## Difficulty values

Difficulty must be between `0` and `1`:

| Suggested value | Interpretation |
|---:|---|
| `0.20` | Easy |
| `0.40` | Easy to moderate |
| `0.50` | Moderate/default |
| `0.70` | Difficult |
| `0.90` | Very difficult |

These are editorial values used to describe item difficulty; they are not automatically calculated from student performance.

## Status and access

### Status

- `DRAFT`: visible in administration but unavailable in student sessions.
- `PUBLISHED`: eligible for student and guest sessions according to access rules.
- `ARCHIVED`: retained in the database but not available for normal practice.

### Access tier

- `FREE`: can be included in guest/free access where the application permits it.
- `PREMIUM`: requires an active Premium student account.

Students in the authenticated student area are normally Premium users, but backend access checks still enforce the stored tier.

## Duplicate handling

The importer skips duplicates instead of inserting them. A row is treated as a duplicate when:

1. Its non-empty `externalId` already exists; or
2. Its normalized `stem` and `prompt` combination already exists.

Duplicate checking also applies between rows inside the same upload. The import result reports how many questions were imported and how many duplicates were skipped.

Use stable external IDs such as:

```text
moc-001
safety-001
pharm-001
ngn-matrix-001
```

Do not reuse an external ID for a revised question. Edit the existing question in the admin portal instead.

## Spreadsheet workflow

### Microsoft Excel

1. Open the downloaded template.
2. Keep the header row unchanged.
3. Enter one question per row.
4. Use **Save As → CSV UTF-8 (Comma delimited)**.
5. If Excel warns that CSV cannot preserve workbook features, choose to continue.

### Google Sheets

1. Import the template into a sheet.
2. Keep the header row unchanged.
3. Enter one question per row.
4. Select **File → Download → Comma-separated values (.csv)**.

Do not insert spreadsheet formulas into question fields. Export their resulting text instead.

## Import procedure

1. Sign in to the admin dashboard.
2. Open **Questions**.
3. To attach the batch to a Clinical Topic, use **Study Topics → Add Clinical Topic**. Then select it under **Import questions into**. Each row still needs its own `clientNeed`, which determines its practice group within that topic.
4. Select **Upload JSON or CSV** and choose the completed file.
5. Wait for the import notification.
6. Review the imported questions using search and filters. To assign an existing question to a topic, open it in the editor and select the **Clinical topic**.
7. Open several questions and confirm options, answers, and rationales.
8. Add images or structured content where required.
9. Publish Draft questions only after reviewing them.

## Common errors

### `CSV options must use id:text pairs separated by |`

At least one ordinary option is missing its ID, colon, or separator.

Incorrect:

```text
Assess the client|Call the provider
```

Correct:

```text
a:Assess the client|b:Call the provider
```

### Invalid enum value

A Client Need, question type, scoring method, status, or access tier does not exactly match an allowed uppercase value.

### Invalid question

Check that:

- `stem`, `prompt`, and `rationale` are not empty.
- There are at least two options.
- There is at least one correct answer.
- `difficulty` is from `0` through `1`.
- Every correct-answer ID exists in `options`.

### Columns shift into the wrong fields

A field containing a comma was not enclosed in double quotes. Quote every prose field as a safe default.

### JSON option field fails

The JSON cell must be enclosed in CSV quotes, and every internal JSON quote must be doubled. Compare it with the Cloze or Matrix examples above.

## Recommended quality checks

Before uploading a large question bank:

1. Import a test file containing two or three questions.
2. Confirm each question renders correctly in the student practice area.
3. Verify the correct-answer IDs and rationale.
4. Test multiple-response scoring.
5. Physically reorder a drag-and-drop question.
6. Test every row of a matrix or cloze question.
7. Confirm Free and Premium access behavior.
8. Then import the remaining questions in batches of no more than 500.

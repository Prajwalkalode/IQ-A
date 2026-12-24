export const MAX_QUESTION_CSV_BYTES = 1_000_000
export const MAX_QUESTION_CSV_ROWS = 100
export const MAX_QUESTION_ROW_BYTES = 350_000

const HEADERS = [
  'Question Number',
  'Question',
  'Option A',
  'Option B',
  'Option C',
  'Option D',
  'Correct Option',
  'Tags',
]

function csvCell(value) {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function createQuestionCsvTemplate(rowCount = 10) {
  const rows = [
    HEADERS,
    ...Array.from({ length: rowCount }, (_, index) => [
      index + 1,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]),
  ]
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

function parseCsvRecords(content) {
  const records = []
  let record = []
  let field = ''
  let inQuotes = false
  let afterQuote = false
  let recordHasContent = false
  let line = 1
  let recordLine = 1

  const finishField = () => {
    record.push(field)
    field = ''
    afterQuote = false
  }
  const finishRecord = () => {
    finishField()
    records.push({ cells: record, line: recordLine })
    record = []
    recordHasContent = false
    recordLine = line + 1
  }

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index]
    const isNewline = character === '\n' || character === '\r'

    if (inQuotes) {
      if (character === '"' && content[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        inQuotes = false
        afterQuote = true
      } else if (isNewline) {
        field += '\n'
        if (character === '\r' && content[index + 1] === '\n') index += 1
        line += 1
      } else {
        field += character
      }
      continue
    }

    if (afterQuote) {
      if (character === ',') {
        finishField()
        recordHasContent = true
      } else if (isNewline) {
        finishRecord()
        if (character === '\r' && content[index + 1] === '\n') index += 1
        line += 1
        recordLine = line
      } else if (!/\s/.test(character)) {
        return {
          records: [],
          error: { row: record.length + 1, field: 'CSV', message: 'Unexpected text after a quoted field.' },
        }
      }
      continue
    }

    if (character === '"') {
      if (field.trim()) {
        return {
          records: [],
          error: { row: record.length + 1, field: 'CSV', message: 'A quote must start at the beginning of a field.' },
        }
      }
      field = ''
      inQuotes = true
      recordHasContent = true
    } else if (character === ',') {
      finishField()
      recordHasContent = true
    } else if (isNewline) {
      if (recordHasContent || record.length || field) finishRecord()
      if (character === '\r' && content[index + 1] === '\n') index += 1
      line += 1
      recordLine = line
    } else {
      field += character
      if (!/\s/.test(character)) recordHasContent = true
    }
  }

  if (inQuotes) {
    return {
      records: [],
      error: { row: record.length + 1, field: 'CSV', message: 'A quoted field is not closed.' },
    }
  }
  if (recordHasContent || record.length || field || afterQuote) {
    finishRecord()
  }
  return { records }
}

function normalizeTag(tag) {
  return tag.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function parseQuestionCsv(content) {
  if (typeof content !== 'string' || !content.trim()) {
    return { questions: [], errors: [{ row: 1, field: 'CSV', message: 'The file is empty.' }] }
  }

  const parsed = parseCsvRecords(content.replace(/^\uFEFF/, ''))
  if (parsed.error) {
    return { questions: [], errors: [parsed.error] }
  }

  const errors = []
  const records = parsed.records.filter(
    ({ cells }) => cells.some((cell) => cell.trim() !== ''),
  )
  if (!records.length) {
    return { questions: [], errors: [{ row: 1, field: 'Header', message: 'The CSV file has no header row.' }] }
  }

  const normalizedHeaders = records[0].cells.map((header) => header.trim().toLowerCase())
  const expectedHeaders = HEADERS.map((header) => header.toLowerCase())
  const headerIndexes = new Map()
  normalizedHeaders.forEach((header, index) => {
    if (!expectedHeaders.includes(header)) {
      errors.push({ row: 1, field: 'Header', message: `Unexpected column "${records[0].cells[index].trim()}".` })
    } else if (headerIndexes.has(header)) {
      errors.push({ row: 1, field: 'Header', message: `Column "${records[0].cells[index].trim()}" appears more than once.` })
    } else {
      headerIndexes.set(header, index)
    }
  })
  expectedHeaders.forEach((header) => {
    if (!headerIndexes.has(header)) {
      errors.push({ row: 1, field: 'Header', message: `Required column "${HEADERS[expectedHeaders.indexOf(header)]}" is missing.` })
    }
  })
  if (errors.length) return { questions: [], errors }

  const questionRecords = records.slice(1)
  const filledRecords = questionRecords.filter(
    ({ cells }) => cells.some((cell) => cell.trim() !== ''),
  )
  if (!filledRecords.length) {
    errors.push({ row: 2, field: 'Question', message: 'Enter at least one question.' })
  }
  if (filledRecords.length > MAX_QUESTION_CSV_ROWS) {
    errors.push({
      row: MAX_QUESTION_CSV_ROWS + 2,
      field: 'Question Number',
      message: `A CSV file can contain at most ${MAX_QUESTION_CSV_ROWS} questions.`,
    })
  }

  const questions = []
  const seenQuestionText = new Set()
  filledRecords.forEach(({ cells }, index) => {
    const row = index + 2
    const value = (header) => (cells[headerIndexes.get(header)] || '').trim()
    const expectedNumber = index + 1
    const questionNumber = value('question number')
    if (!/^[1-9]\d*$/.test(questionNumber) || Number(questionNumber) !== expectedNumber) {
      errors.push({
        row,
        field: 'Question Number',
        message: `Use the next question number, ${expectedNumber}.`,
      })
    }
    if (cells.length !== HEADERS.length) {
      errors.push({
        row,
        field: 'CSV',
        message: `Expected ${HEADERS.length} columns but found ${cells.length}.`,
      })
    }

    const text = value('question')
    if (!text) {
      errors.push({ row, field: 'Question', message: 'Enter a question.' })
    } else {
      const normalizedText = text.trim().toLowerCase().replace(/\s+/g, ' ')
      if (seenQuestionText.has(normalizedText)) {
        errors.push({ row, field: 'Question', message: 'This question is duplicated in the CSV.' })
      }
      seenQuestionText.add(normalizedText)
    }

    const options = ['option a', 'option b', 'option c', 'option d'].map((header) => {
      const option = value(header)
      if (!option) {
        errors.push({
          row,
          field: HEADERS[expectedHeaders.indexOf(header)],
          message: 'Enter an answer option.',
        })
      }
      return option
    })

    const correctOption = value('correct option').toLowerCase()
    if (!/^[a-d]$/.test(correctOption)) {
      errors.push({
        row,
        field: 'Correct Option',
        message: 'Use A, B, C, or D.',
      })
    }

    const rawTags = value('tags')
    const tags = rawTags ? rawTags.split(',').map(normalizeTag) : []
    if (tags.length > 10) {
      errors.push({ row, field: 'Tags', message: 'Use no more than 10 tags.' })
    }
    if (tags.some((tag) => tag.length < 1 || tag.length > 40 || !/^[a-z0-9][a-z0-9 _.+#-]*$/.test(tag))) {
      errors.push({
        row,
        field: 'Tags',
        message: 'Tags must be 1–40 characters and use letters, numbers, spaces, _, ., +, #, or -.',
      })
    }
    if (new Set(tags).size !== tags.length) {
      errors.push({ row, field: 'Tags', message: 'Tags must be unique.' })
    }

    const question = {
      text,
      options,
      correctIndex: 'abcd'.indexOf(correctOption),
      tags,
    }
    if (
      new TextEncoder().encode(JSON.stringify(question)).byteLength + 1024 >
      MAX_QUESTION_ROW_BYTES
    ) {
      errors.push({
        row,
        field: 'Question',
        message: 'A question must be smaller than 350 KB.',
      })
    }
    questions.push(question)
  })

  return {
    questions: errors.length ? [] : questions,
    errors,
  }
}

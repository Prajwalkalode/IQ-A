import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createQuestionCsvTemplate,
  parseQuestionCsv,
} from '../src/utils/questionCsv.js'

const headers =
  'Question Number,Question,Option A,Option B,Option C,Option D,Correct Option,Tags'

describe('question CSV import', () => {
  it('creates a numbered template and parses quoted commas, tags, and answer case', () => {
    const template = createQuestionCsvTemplate(2)
    assert.match(template, /1,,,,,,,\r\n2,,,,,,,\r\n$/)

    const result = parseQuestionCsv(
      `${headers}\r\n1,"Which color, if any?","Red, dark",Blue,Green,Yellow,b,"Core Skills, color"\r\n`,
    )
    assert.deepEqual(result.errors, [])
    assert.deepEqual(result.questions, [{
      text: 'Which color, if any?',
      options: ['Red, dark', 'Blue', 'Green', 'Yellow'],
      correctIndex: 1,
      tags: ['core skills', 'color'],
    }])
  })

  it('reports all invalid row fields and rejects duplicate question text', () => {
    const result = parseQuestionCsv(
      `${headers}\n1,Repeated question,A,,C,D,E,"bad/tag"\n2,repeated   question,A,B,C,D,a,`,
    )
    assert.deepEqual(result.questions, [])
    assert.ok(result.errors.some(({ row, field }) => row === 2 && field === 'Option B'))
    assert.ok(result.errors.some(({ row, field }) => row === 2 && field === 'Correct Option'))
    assert.ok(result.errors.some(({ row, field }) => row === 2 && field === 'Tags'))
    assert.ok(result.errors.some(({ row, field }) => row === 3 && field === 'Question'))
  })

  it('rejects malformed structure, row numbers, and empty templates', () => {
    const missingHeader = parseQuestionCsv('Question,Option A')
    assert.ok(missingHeader.errors.some(({ field, message }) =>
      field === 'Header' && message.includes('Question Number'),
    ))
    const badQuestionNumber = parseQuestionCsv(
      `${headers}\n2,Question,A,B,C,D,A,`,
    )
    assert.ok(badQuestionNumber.errors.some(({ field, message }) =>
      field === 'Question Number' && message.includes('1'),
    ))
    assert.ok(parseQuestionCsv(createQuestionCsvTemplate(2)).errors.length > 0)
    assert.match(parseQuestionCsv(`${headers}\n1,"unclosed,A,B,C,D,A,`).errors[0].message, /not closed/)
  })

  it('accepts 100 sequential questions and rejects a 101st', () => {
    const makeRows = (count) =>
      Array.from({ length: count }, (_, index) =>
        `${index + 1},Question ${index + 1},A,B,C,D,a,`,
      )
    const valid = parseQuestionCsv([headers, ...makeRows(100)].join('\n'))
    assert.equal(valid.errors.length, 0)
    assert.equal(valid.questions.length, 100)

    const tooMany = parseQuestionCsv([headers, ...makeRows(101)].join('\n'))
    assert.ok(tooMany.errors.some(({ message }) => message.includes('at most 100')))
    assert.deepEqual(tooMany.questions, [])
  })

  it('rejects a question row that would exceed the DynamoDB item-size safety limit', () => {
    const result = parseQuestionCsv(
      `${headers}\n1,${'x'.repeat(350_000)},A,B,C,D,A,`,
    )
    assert.ok(result.errors.some(({ field, message }) =>
      field === 'Question' && message.includes('350 KB'),
    ))
    assert.deepEqual(result.questions, [])
  })
})

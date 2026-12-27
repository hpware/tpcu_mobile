/// <reference types="node" />
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

import { parseEvaluationForm, parseTutorSurvey } from './parsers';
import { UnsupportedFormError } from './unsupported-form';

function form(action: string, control: string) {
  return `<form action="${action}.jsp"><table><tr><td>1</td><td>${control}</td></tr></table></form>`;
}

const evaluation = (control: string) => form('bg052_ins', control);
const survey = (control: string) => form('bk054_ins', control);

test('confirmed unfamiliar controls keep the web fallback message', () => {
  for (const control of ['<input type=radio name=rating>', '<textarea id=comment></textarea>']) {
    assert.throws(() => parseEvaluationForm(evaluation(control)), {
      constructor: UnsupportedFormError, message: 'unsupported evaluation question 1',
    });
  }
  for (const control of ['<input type=checkbox name=choice>', '<select name=rating></select>']) {
    assert.throws(() => parseTutorSurvey(survey(control)), {
      constructor: UnsupportedFormError, message: 'unsupported survey question 1',
    });
  }
});

test('missing, ambiguous and truncated fields remain ordinary retryable errors', () => {
  const retryable = (error: unknown) => error instanceof Error && !(error instanceof UnsupportedFormError);
  assert.throws(() => parseEvaluationForm('<body>unavailable</body>'), retryable);
  for (const control of [
    '', '<input type=radio>', '<input type=radio name=" ">', '<textarea></textarea>',
    '<input type=radio name="yrad>', '<input type=radio name=other><input type=radio name=yradio1>',
  ]) {
    assert.throws(() => parseEvaluationForm(evaluation(control)), retryable);
  }
  for (const control of [
    '', '<input type=radio name=rdo_1>', '<textarea></textarea>',
    '<input type=radio name=rdo_1><input type=checkbox name=extra>',
  ]) {
    assert.throws(() => parseTutorSurvey(survey(control)), retryable);
  }
  const partial = survey('<input type=checkbox name=choice>').split('</table>')[0];
  assert.throws(() => parseTutorSurvey(partial), retryable);
});

test('supported forms and closed surveys still parse', () => {
  assert.equal(parseEvaluationForm(evaluation('<input type=radio name=yradio1>')).parts[0].questions[0].kind, 'choice');
  assert.equal(parseEvaluationForm(evaluation('<textarea id=questionn1></textarea>')).parts[0].questions[0].kind, 'text');
  assert.equal(parseTutorSurvey(survey('<textarea name=question1></textarea>')).open, true);
  assert.equal(parseTutorSurvey('<body>closed</body>').open, false);
});

test('only positive core competency counts require the website', async () => {
  let count = 0;
  const path = require.resolve('./client');
  const stub = new Module(path);
  stub.exports = {
    legacyPost: async (url: string) => url.includes('bg052_2_01')
      ? `<input type=hidden name=ques_no_n value="${count}">`
      : evaluation('<input type=radio name=yradio1>'),
  };
  stub.loaded = true;
  require.cache[path] = stub;
  const { getEvaluationForm } = await import('./api');
  assert.equal((await getEvaluationForm('course')).parts.length, 1);
  count = 1;
  await assert.rejects(getEvaluationForm('course'), {
    constructor: UnsupportedFormError, message: 'unsupported evaluation: core competencies',
  });
});

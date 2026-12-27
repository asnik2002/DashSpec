import test from "node:test";import assert from "node:assert/strict";import {quiz,scoreQuiz,tableHelpPages} from "./help-training.mjs";
test("quiz scores correct answers and empty submissions",()=>{assert.equal(scoreQuiz(quiz.map(q=>q.answer)),quiz.length);assert.equal(scoreQuiz([]),0)});
test("table topics have bilingual coverage",()=>{assert.equal(tableHelpPages("ru").length,9);assert.equal(tableHelpPages("en").length,9)});

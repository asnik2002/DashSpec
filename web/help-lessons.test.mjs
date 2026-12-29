import test from "node:test";import assert from "node:assert/strict";import {contextHelpIndex,helpLessons} from "./help-lessons.mjs";
test("context help maps analytics and catalog in both languages",()=>{assert.equal(contextHelpIndex("analytics",[["Главная"],["Аналитика — теория"]],"ru"),1);assert.equal(contextHelpIndex("catalog",[["Home"],["Chart catalog"]],"en"),1);assert.equal(contextHelpIndex("unknown",[["Home"]],"en"),0)});
test("lessons are bilingual",()=>assert.equal(helpLessons.ru.length,helpLessons.en.length));

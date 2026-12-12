import React, { lazy, memo, Suspense } from "react";

export const prepareAnswer = () => import("./Answer.jsx");
const Answer = lazy(prepareAnswer);

export default memo(function AnswerView(props) {
  return (
    <Suspense fallback={<div className="answer-loading" role="status" aria-label="排版中" />}>
      <Answer {...props} />
    </Suspense>
  );
});

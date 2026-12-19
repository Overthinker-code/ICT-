// The server checks ownership and whether the source message permits learning.
// A cached recommendation can outlive those settings or the original chat.
export function practiceSuggestion(item, state, useMemory) {
  const prompt = item?.practicePrompt;
  if (useMemory !== true || ![true, 1].includes(state?.user?.auto) ||
      item?.source !== "exercise" || typeof item.id !== "string" || !item.id || item.recycled ||
      typeof prompt !== "string" || prompt.length > 160 || /[\u0000-\u001f\u007f]/.test(prompt)) return "";
  // attempts is a 40-item recent list that omits manually recorded mistakes.
  const chat = state.chats?.find(c => c.id === item.chat);
  if (!(chat?.mistakes > 0) || chat.deleted || chat.archived || (chat.project ?? null) !== (item.project ?? null)) return "";
  if (chat.project && !state.projects?.some(p => p.id === chat.project && !p.deleted && !p.archived)) return "";
  return prompt.trim();
}

// Only remove the inserted phrase. Keep any words the learner added around it.
export function withoutSuggestion(text, prompt) {
  if (typeof prompt !== "string" || !prompt) return text;
  return text.includes(" " + prompt) ? text.replace(" " + prompt, "") : text.replace(prompt, "");
}

// A pending request might already have committed. Never change and resubmit
// its content under the same ID. Keep only what is needed to check or edit it.
export function protectReviewRetry(item, state, useMemory) {
  const origin = item.draft?.reviewOrigin;
  if (item.lookupOnly || !origin?.practicePrompt ||
      practiceSuggestion(origin, state, useMemory && item.request.useMemory)) return item;
  const { requestId, chat, studyMode } = item.request;
  return {
    lookupOnly:true,
    draftKey:item.draftKey,
    request:{ requestId, chat, studyMode, useMemory:false },
    draft:{
      ...item.draft,
      text:withoutSuggestion(item.draft.text, origin.practicePrompt),
      reviewOrigin:null,
    },
  };
}

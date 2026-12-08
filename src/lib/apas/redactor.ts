export interface RedactionResult {
  redactedText: string;
  redactionCount: number;
}

/**
 * Strips personal identifiers (name, student ID, advisor names, uAchieve queue URLs)
 * before sending extracted APAS text to an external AI model or storing summaries.
 */
export function redactApasText(text: string): RedactionResult {
  let count = 0;
  let out = text;

  // Redact Student Name on "Last, First" header line right above degree name
  out = out.replace(
    /^([A-Z][a-zA-Z'\-]+,\s+[A-Z][a-zA-Z'\-]+(?:\s+[A-Z][a-zA-Z'\-]+)?)\s*$/gm,
    () => {
      count++;
      return "[REDACTED_NAME]";
    },
  );

  // Redact Student ID numbers on metadata row or labeled Student ID
  out = out.replace(/(Student ID[:\s]+)([0-9]{5,12})/gi, (_m, p1) => {
    count++;
    return `${p1}[REDACTED_ID]`;
  });

  // Redact 7-digit standalone IDs appearing between catalog year and expected grad term
  out = out.replace(
    /((?:Fall|Spring|Summer)\s+\d{4}\s+)(\d{6,10})(\s+(?:Spr|Fall|Sum|Spring)\s+\d{4})/gi,
    (_m, pre, _id, post) => {
      count++;
      return `${pre}[REDACTED_ID]${post}`;
    },
  );

  // Redact Advisor lines
  out = out.replace(/(ADVISOR:\s*)(.+)$/gim, (_m, p1) => {
    count++;
    return `${p1}[REDACTED_ADVISOR]`;
  });

  // Redact uAchieve JobQueueRun URL query IDs
  out = out.replace(/(id=JobQueueRun[^\s&]+)/gi, () => {
    count++;
    return "id=[REDACTED_SESSION]";
  });

  return { redactedText: out, redactionCount: count };
}

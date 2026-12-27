const NO = /\b(no|nope|not|don'?t|do not|wait|stop|cancel|nahi|nahin|nai|mat|ruko)\b|नहीं|मत|रुको/i;
const STARTS_YES = /^\W*(yes|yeah|yep|yup|haan|han|haa|ji|हाँ|हां|जी)(?![a-z])/i;
const YES = /\b(yes|yeah|yep|yup|ya|ok|okay|sure|confirm(ed)?|go ahead|proceed|do it|order it|place (it|the order|my order|order)|please order|looks good|perfect|done|haan|haa|han|ji|theek hai|thik hai|kar do|kardo|karo|mangwa do|manga do)\b|हाँ|हां|जी|ठीक|कर दो|👍|✅/i;

/** Is this message a clear yes to a preview? When unsure we return false, so the worst case is asking once more. */
export const saidYes = (text: string) => text.length <= 200 && (STARTS_YES.test(text) || (YES.test(text) && !NO.test(text)));
